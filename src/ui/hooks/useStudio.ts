import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildPatientFolders, searchReports, type PatientFolder } from '@/core/archive';
import { createBackupArchive, readBackupArchive } from '@/core/backup';
import { createEmptyReport, parseReport, withFilterFindings, type EchoReport } from '@/core/report';
import { normaliseSettings, settingsToRecord, type AppSettings } from '@/core/settings';
import type { ReferenceAlgorithm } from '@/core/types';
import { packFixedPage } from '@/core/docx/fixedPage';
import { ReportRepository, SettingsRepository } from '@/services/database';
import { blobToUint8, renderReportImage } from '@/services/exportImage';
import { backupFileName, exportFileName } from '@/platform/fileName';
import type { PlatformAdapter } from '@/platform/types';

export const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? '1.0.0';

const DOCX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface StudioReadyState {
  readonly status: 'ready';
  readonly reports: readonly EchoReport[];
  readonly folders: readonly PatientFolder[];
  readonly settings: AppSettings;
  readonly activeReport: EchoReport | null;
  readonly dirty: boolean;
  readonly query: string;
  readonly selectedPatientKey: string | null;
  readonly toast: ToastMessage | null;
  readonly busy: boolean;
}

export interface ToastMessage {
  readonly id: number;
  readonly tone: 'success' | 'error' | 'info';
  readonly text: string;
}

export interface StudioActions {
  createReport(): void;
  openReport(id: string): void;
  closeReport(): void;
  patchReport(updater: (report: EchoReport) => EchoReport): void;
  saveReport(): Promise<void>;
  deleteReport(id: string): Promise<void>;
  duplicateReport(id: string): void;
  setQuery(query: string): void;
  selectPatient(key: string | null): void;
  setFilter(filterId: ReferenceAlgorithm): void;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;
  exportWord(report?: EchoReport): Promise<void>;
  exportImage(report?: EchoReport): Promise<void>;
  /** Saves the report and its file to the archive, then reports print-readiness. */
  printReport(report?: EchoReport): Promise<boolean>;
  createBackup(): Promise<void>;
  restoreBackup(): Promise<void>;
  exportAllWord(): Promise<void>;
  dismissToast(): void;
}

export interface Studio {
  readonly state: StudioReadyState;
  readonly actions: StudioActions;
}

export interface UseStudioOptions {
  readonly platform: PlatformAdapter;
  readonly reportRepository?: ReportRepository;
  readonly settingsRepository?: SettingsRepository;
  readonly createDocx?: (report: EchoReport, settings: AppSettings) => Promise<Uint8Array>;
  readonly createImage?: (
    report: EchoReport,
    settings: AppSettings,
  ) => Promise<{ bytes: Uint8Array; extension: 'png' | 'jpg' }>;
  readonly now?: () => Date;
}

/**
 * Central application state.
 *
 * The hook owns three concerns and nothing else: the persisted report list, the
 * report currently being edited, and settings. Persistence and binary generation
 * are injected so the whole flow is testable without Electron, Android or a real
 * canvas.
 */
export function useStudio(options: UseStudioOptions): Studio {
  const { platform } = options;
  const reportRepository = useMemo(
    () => options.reportRepository ?? new ReportRepository(),
    [options.reportRepository],
  );
  const settingsRepository = useMemo(
    () => options.settingsRepository ?? new SettingsRepository(),
    [options.settingsRepository],
  );
  const now = useMemo(() => options.now ?? (() => new Date()), [options.now]);

  const createDocx = useMemo(
    () =>
      options.createDocx ??
      (async (report: EchoReport, settings: AppSettings) => defaultDocx(report, settings)),
    [options.createDocx],
  );
  const createImage = useMemo(
    () =>
      options.createImage ??
      (async (report: EchoReport, settings: AppSettings) => defaultImage(report, settings)),
    [options.createImage],
  );

  const [reports, setReports] = useState<readonly EchoReport[]>([]);
  const [settings, setSettings] = useState<AppSettings>(normaliseSettings(null));
  const [{ report: activeReport, dirty }, setDraft] = useState<{ report: EchoReport | null; dirty: boolean }>(
    { report: null, dirty: false },
  );
  const [query, setQuery] = useState('');
  const [selectedPatientKey, setSelectedPatientKey] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const toastCounter = useRef(0);
  const notify = useCallback((tone: ToastMessage['tone'], text: string) => {
    toastCounter.current += 1;
    setToast({ id: toastCounter.current, tone, text });
  }, []);

  // ------------------------------------------------------------------ bootstrap
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [storedReports, storedSettings] = await Promise.all([
          reportRepository.listReports(),
          settingsRepository.getAll(),
        ]);
        if (cancelled) return;
        setReports(storedReports);
        setSettings(normaliseSettings(storedSettings));
      } catch (error) {
        if (!cancelled) notify('error', `load-failed: ${message(error)}`);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notify, reportRepository, settingsRepository]);

  const refresh = useCallback(async () => {
    const stored = await reportRepository.listReports();
    setReports(stored);
    return stored;
  }, [reportRepository]);

  const filtered = useMemo(
    () => (query.trim() === '' ? reports : searchReports(reports, query)),
    [query, reports],
  );
  const folders = useMemo(() => {
    const scoped = selectedPatientKey
      ? filtered.filter((report) => buildPatientFolders([report])[0]?.key === selectedPatientKey)
      : filtered;
    return buildPatientFolders(scoped);
  }, [filtered, selectedPatientKey]);

  // -------------------------------------------------------------------- actions
  const createReport = useCallback(() => {
    // The referring physician stays empty: it is the clinician's decision who
    // referred this patient, never a pre-filled default.
    const base = createEmptyReport(now());
    const filterId =
      settings.rememberLastFilter && settings.lastFilterId ? settings.lastFilterId : base.filterId;
    const seeded = withFilterFindings(base, filterId as ReferenceAlgorithm);
    setDraft({ report: seeded, dirty: true });
  }, [now, settings.lastFilterId, settings.rememberLastFilter]);

  const openReport = useCallback(
    (id: string) => {
      const found = reports.find((report) => report.id === id);
      if (!found) return;
      // A stale record loaded from disk is normalised through the same parser the
      // repository uses, so the editor always receives a complete report.
      setDraft({
        report: parseReport(found) ?? withFilterFindings(createEmptyReport(now()), found.filterId),
        dirty: false,
      });
    },
    [now, reports],
  );

  const closeReport = useCallback(() => {
    setDraft({ report: null, dirty: false });
  }, []);

  const patchReport = useCallback((updater: (report: EchoReport) => EchoReport) => {
    setDraft((current) => (current.report ? { report: updater(current.report), dirty: true } : current));
  }, []);

  const persist = useCallback(
    async (report: EchoReport): Promise<EchoReport> => {
      const saved = await reportRepository.saveReport(report);
      setReports((current) => {
        const exists = current.some((item) => item.id === saved.id);
        const next = exists
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved];
        return next;
      });
      return saved;
    },
    [reportRepository],
  );

  const saveReport = useCallback(async () => {
    if (!activeReport) return;
    setBusy(true);
    try {
      const saved = await persist(activeReport);
      // A save only acknowledges the exact immutable draft it started with.
      setDraft((current) => (current.report === activeReport ? { report: saved, dirty: false } : current));
      notify('success', 'saved');
    } catch (error) {
      notify('error', `save-failed: ${message(error)}`);
    } finally {
      setBusy(false);
    }
  }, [activeReport, notify, persist]);

  const deleteReport = useCallback(
    async (id: string) => {
      try {
        await reportRepository.deleteReport(id);
        setReports((current) => current.filter((report) => report.id !== id));
        setDraft((current) => (current.report?.id === id ? { report: null, dirty: false } : current));
        notify('success', 'deleted');
      } catch (error) {
        notify('error', `delete-failed: ${message(error)}`);
      }
    },
    [notify, reportRepository],
  );

  const duplicateReport = useCallback(
    (id: string) => {
      const source = reports.find((report) => report.id === id);
      if (!source) return;
      const timestamp = now().toISOString();
      const copy: EchoReport = {
        ...source,
        id: createEmptyReport(now()).id,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      setDraft({ report: copy, dirty: true });
    },
    [now, reports],
  );

  const setFilter = useCallback(
    (filterId: ReferenceAlgorithm) => {
      patchReport((current) => withFilterFindings(current, filterId));
    },
    [patchReport],
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = normaliseSettings({ ...settings, ...patch });
      setSettings(next);
      try {
        // One row per setting keeps partial writes atomic; the clinic profile is
        // a nested document, so it is stored under its own key.
        const { clinic, ...flat } = settingsToRecord(next);
        await settingsRepository.setMany({ ...flat, clinic });
      } catch (error) {
        notify('error', `settings-failed: ${message(error)}`);
      }
    },
    [notify, settings, settingsRepository],
  );

  // -------------------------------------------------------------------- exports
  const ensureSaved = useCallback(
    async (report: EchoReport): Promise<EchoReport> => {
      if (activeReport === report && dirty) {
        return persist(report);
      }
      return report;
    },
    [activeReport, dirty, persist],
  );

  const exportWord = useCallback(
    async (target?: EchoReport) => {
      const report = target ?? activeReport;
      if (!report) return;
      setBusy(true);
      try {
        const saved = await ensureSaved(report);
        const bytes = await createDocx(saved, settings);
        const fileName = exportFileName(
          saved,
          'docx',
          platform.kind === 'android' ? { ...settings, includePatientNameInFileName: true } : settings,
          platform.kind === 'android',
        );
        const result = await platform.saveExport(fileName, bytes, DOCX_MIME_TYPE, settings.clinic.doctorName);
        if (settings.autoSaveOnExport && saved !== report)
          setDraft((current) => (current.report === report ? { report: saved, dirty: false } : current));
        notify('success', `exportSuccess ${result.location}/${fileName}`);
      } catch (error) {
        notify('error', `exportFailed: ${message(error)}`);
      } finally {
        setBusy(false);
      }
    },
    [activeReport, createDocx, ensureSaved, notify, platform, settings],
  );

  const exportImage = useCallback(
    async (target?: EchoReport) => {
      const report = target ?? activeReport;
      if (!report) return;
      setBusy(true);
      try {
        const saved = await ensureSaved(report);
        const { bytes, extension } = await createImage(saved, settings);
        const fileName = exportFileName(
          saved,
          extension,
          platform.kind === 'android' ? { ...settings, includePatientNameInFileName: true } : settings,
          platform.kind === 'android',
        );
        const result = await platform.saveExport(
          fileName,
          bytes,
          extension === 'png' ? 'image/png' : 'image/jpeg',
          settings.clinic.doctorName,
        );
        notify('success', `exportSuccess ${result.location}/${fileName}`);
      } catch (error) {
        notify('error', `exportFailed: ${message(error)}`);
      } finally {
        setBusy(false);
      }
    },
    [activeReport, createImage, ensureSaved, notify, platform, settings],
  );

  /**
   * "Print": everything is archived automatically, then the page is ready to print.
   *
   * The report record is saved into the archive and the generated file is
   * written to the platform's archive folder without any dialog — exactly the
   * "press print, the file is saved automatically" contract. Resolves `true`
   * when the caller may open the print dialog.
   */
  const printReport = useCallback(
    async (target?: EchoReport): Promise<boolean> => {
      const report = target ?? activeReport;
      if (!report) return false;
      setBusy(true);
      try {
        const saved = await ensureSaved(report);
        const bytes = await createDocx(saved, settings);
        const fileName = exportFileName(
          saved,
          'docx',
          platform.kind === 'android' ? { ...settings, includePatientNameInFileName: true } : settings,
          platform.kind === 'android',
        );
        const result = await platform.saveToArchive(fileName, bytes, DOCX_MIME_TYPE);
        // Printing always archives: the draft is clean whether or not the
        // clinician configured auto-save for the explicit export flow.
        if (saved !== report)
          setDraft((current) => (current.report === report ? { report: saved, dirty: false } : current));
        notify('success', `printArchived ${result.location}/${fileName}`);
        return true;
      } catch (error) {
        notify('error', `exportFailed: ${message(error)}`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [activeReport, createDocx, ensureSaved, notify, platform, settings],
  );

  const exportAllWord = useCallback(async () => {
    if (!platform.saveBatch) {
      notify('error', 'exportFailed: batch unsupported on this platform');
      return;
    }
    setBusy(true);
    try {
      const files: { path: string; bytes: Uint8Array }[] = [];
      for (const report of reports) {
        const bytes = await createDocx(report, settings);
        files.push({ path: exportFileName(report, 'docx', settings), bytes });
      }
      const written = await platform.saveBatch(files);
      if (written === null) {
        notify('info', 'cancelled');
      } else {
        notify('success', `exportSuccess (${written} files)`);
      }
    } catch (error) {
      notify('error', `exportFailed: ${message(error)}`);
    } finally {
      setBusy(false);
    }
  }, [createDocx, notify, platform, reports, settings]);

  // --------------------------------------------------------------------- backup
  const createBackup = useCallback(async () => {
    setBusy(true);
    try {
      const { bytes } = createBackupArchive({
        reports,
        // Flattened through the settings serialiser so the nested clinic profile
        // is stored by value, exactly as it is persisted on the device.
        settings: settingsToRecord(settings),
        appVersion: APP_VERSION,
        createdAt: now(),
      });
      const fileName = backupFileName(now());
      const result = await platform.saveBackup(fileName, bytes);
      notify('success', `backupSuccess ${result.location}/${fileName}`);
    } catch (error) {
      notify('error', `backupFailed: ${message(error)}`);
    } finally {
      setBusy(false);
    }
  }, [notify, now, platform, reports, settings]);

  const restoreBackup = useCallback(async () => {
    setBusy(true);
    try {
      const picked = await platform.pickFile('.zip');
      if (!picked) {
        setBusy(false);
        return;
      }
      const bundle = readBackupArchive(picked.bytes);
      const imported = await reportRepository.saveMany(bundle.reports);
      await settingsRepository.setMany(bundle.manifest.settings.values);
      setSettings(normaliseSettings({ ...settings, ...bundle.manifest.settings.values }));
      await refresh();
      notify('success', `restoreSuccess (${imported})`);
    } catch (error) {
      notify('error', `restoreFailed: ${message(error)}`);
    } finally {
      setBusy(false);
    }
  }, [notify, platform, refresh, reportRepository, settings, settingsRepository]);

  const state: StudioReadyState = {
    status: 'ready',
    reports,
    folders,
    settings,
    activeReport,
    dirty,
    query,
    selectedPatientKey,
    toast,
    busy: busy || !loaded,
  };

  return {
    state,
    actions: {
      createReport,
      openReport,
      closeReport,
      patchReport,
      saveReport,
      deleteReport,
      duplicateReport,
      setQuery,
      selectPatient: setSelectedPatientKey,
      setFilter,
      updateSettings,
      exportWord,
      exportImage,
      printReport,
      createBackup,
      restoreBackup,
      exportAllWord,
      dismissToast: () => setToast(null),
    },
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Default Word generator used by the app; injected in tests. */
async function defaultDocx(report: EchoReport, settings: AppSettings): Promise<Uint8Array> {
  const image = await renderReportImage(report, {
    format: 'png',
    scale: 2,
    boxHeights: report.boxHeights ?? undefined,
    clinic: settings.clinic,
  });
  return packFixedPage(await blobToUint8(image.blob), settings.clinic);
}

/** Default bitmap generator used by the app; injected in tests. */
async function defaultImage(
  report: EchoReport,
  settings: AppSettings,
): Promise<{ bytes: Uint8Array; extension: 'png' | 'jpg' }> {
  const extension = settings.imageFormat === 'jpg' ? 'jpg' : 'png';
  const rendered = await renderReportImage(report, {
    scale: settings.imageScale,
    format: extension,
    boxHeights: report.boxHeights ?? undefined,
    clinic: settings.clinic,
  });
  return { bytes: await blobToUint8(rendered.blob), extension };
}
