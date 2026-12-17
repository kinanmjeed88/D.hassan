import { useArabicSelection } from '@/ui/hooks/useArabicSelection';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { narrativeRichText, setNarrativeRichText, type NarrativeKey } from '@/core/narrative';
import type { RichText } from '@/core/richText';
import { useLexicon } from '@/ui/hooks/useLexicon';
import { RichTextEditor } from '@/ui/components/RichTextEditor';
import { buildPanel } from '@/core/panel';
import { EDITOR_MODES, hasErrors, validatePatient, type EditorMode, type PatientInfo } from '@/core/report';
import { fitNarratives } from '@/core/template/layout';
import { NARRATIVE_BOXES } from '@/core/template/geometry';
import type { ReferenceAlgorithm } from '@/core/types';
import { getPlatform } from '@/platform';
import { useStudio } from '@/ui/hooks/useStudio';
import { useAppUpdate } from '@/ui/hooks/useAppUpdate';
import { useRuntimeVersion } from '@/ui/hooks/useRuntimeVersion';
import { ArchiveView } from '@/ui/components/ArchiveView';
import { EditableSheet, type BoxHeights } from '@/ui/components/EditableSheet';
import { SheetPreview } from '@/ui/components/SheetPreview';
import { FilterPicker } from '@/ui/components/FilterPicker';
import { ParameterGrid } from '@/ui/components/ParameterGrid';
import { PatientForm } from '@/ui/components/PatientForm';
import { SettingsPanel } from '@/ui/components/SettingsPanel';
import { AppMark } from '@/ui/components/AppMark';
import { SearchIcon } from '@/ui/components/SearchIcon';
import { isRtl, t } from '@/ui/i18n';

type View = 'archive' | 'editor' | 'settings';

/** Nav label for each presentation mode of the editor. */
function modeLabel(mode: EditorMode, language: 'en' | 'ar'): string {
  return t(mode === 'sheet' ? 'modeSheet' : 'modeForm', language);
}

const DEFAULT_BOX_HEIGHTS: BoxHeights = {
  report: NARRATIVE_BOXES.report.height,
  conclusion: NARRATIVE_BOXES.conclusion.height,
};

export function App(): JSX.Element {
  const platform = useMemo(() => getPlatform(), []);
  const { state, actions } = useStudio({ platform });
  const language = state.settings.language;
  const rtl = isRtl(language);
  useArabicSelection();
  // One shared, learned vocabulary for both narrative editors.
  const wordAssist = useLexicon();
  const reportTitleRef = useRef<HTMLDivElement | null>(null);
  const conclusionTitleRef = useRef<HTMLDivElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [view, setView] = useState<View>('archive');
  const runtimeVersion = useRuntimeVersion(platform);
  const update = useAppUpdate({
    platformKind: platform.kind,
    currentVersion: runtimeVersion,
    language,
  });

  const report = state.activeReport;
  const reportId = report?.id;
  const mode: EditorMode = report?.mode ?? 'sheet';
  const boxHeights: BoxHeights = report
    ? fitNarratives(report, report.boxHeights ?? DEFAULT_BOX_HEIGHTS)
    : DEFAULT_BOX_HEIGHTS;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [language, rtl]);

  useEffect(() => {
    if (reportId) setView('editor');
  }, [reportId]);

  const dismissToast = actions.dismissToast;
  const toastId = state.toast?.id;
  useEffect(() => {
    if (toastId === undefined) return;
    const timer = setTimeout(dismissToast, 6500);
    return () => clearTimeout(timer);
  }, [dismissToast, toastId]);

  const panel = useMemo(() => {
    if (!report) return [];
    const values = new Map(
      report.findings.map((finding) => [finding.fieldId, { value: finding.value, note: finding.note }]),
    );
    return buildPanel(report.filterId, values);
  }, [report]);

  const patientErrors = report ? validatePatient(report.patient) : {};
  const blockers = !report || hasErrors(validatePatient(report.patient));

  // ------------------------------------------------------------- callbacks
  const patchReport = actions.patchReport;

  const updatePatient = useCallback(
    (patch: Partial<PatientInfo>) => {
      patchReport((current) => ({ ...current, patient: { ...current.patient, ...patch } }));
    },
    [patchReport],
  );

  const updateNarrative = useCallback(
    (key: NarrativeKey, next: RichText) => {
      patchReport((current) => setNarrativeRichText(current, key, next));
    },
    [patchReport],
  );

  const updateFindingValue = useCallback(
    (fieldId: string, value: string) => {
      patchReport((current) => {
        const exists = current.findings.some((finding) => finding.fieldId === fieldId);
        const findings = exists
          ? current.findings.map((finding) => (finding.fieldId === fieldId ? { ...finding, value } : finding))
          : [...current.findings, { fieldId, value, note: '' }];
        return { ...current, findings };
      });
    },
    [patchReport],
  );

  const updateFindingNote = useCallback(
    (fieldId: string, note: string) => {
      patchReport((current) => {
        const exists = current.findings.some((finding) => finding.fieldId === fieldId);
        const findings = exists
          ? current.findings.map((finding) => (finding.fieldId === fieldId ? { ...finding, note } : finding))
          : [...current.findings, { fieldId, value: '', note }];
        return { ...current, findings };
      });
    },
    [patchReport],
  );

  const updateBoxHeights = useCallback(
    (next: BoxHeights) => {
      patchReport((current) => ({ ...current, boxHeights: next }));
    },
    [patchReport],
  );

  const setMode = useCallback(
    (next: EditorMode) => {
      patchReport((current) => ({ ...current, mode: next }));
    },
    [patchReport],
  );

  const handleNew = useCallback(() => {
    actions.createReport();
    setView('editor');
  }, [actions]);

  const handleOpen = useCallback(
    (id: string) => {
      if (id !== reportId) actions.openReport(id);
      setView('editor');
    },
    [actions, reportId],
  );

  const handleBack = useCallback(() => {
    if (
      state.dirty &&
      !window.confirm(
        language === 'ar' ? 'توجد تغييرات غير محفوظة. هل تريد الخروج؟' : 'Unsaved changes. Leave anyway?',
      )
    ) {
      return;
    }
    actions.closeReport();
    setView('archive');
  }, [actions, language, state.dirty]);

  /**
   * Print: the report and its file are archived automatically first
   * ("press print → the file is saved"), then the A4 page goes to the
   * system print dialog.
   */
  const handlePrint = useCallback(async () => {
    const ready = await actions.printReport();
    if (!ready) return;
    try {
      window.print?.();
    } catch {
      // A shell without a print dialog still keeps its archived copy.
    }
  }, [actions]);

  const handleFilterChange = useCallback(
    (filterId: ReferenceAlgorithm) => {
      actions.setFilter(filterId);
      if (state.settings.rememberLastFilter) void actions.updateSettings({ lastFilterId: filterId });
    },
    [actions, state.settings.rememberLastFilter],
  );

  const filled = report ? report.findings.filter((finding) => finding.value.trim() !== '').length : 0;
  const detailsFilled = report
    ? [report.patient.name, report.patient.age, report.patient.studyDate, report.patient.referredBy].filter(
        (value) => value.trim() !== '',
      ).length
    : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <AppMark />
          </span>
          <div className="brand-text">
            <strong>{t('appName', language)}</strong>
            <span>{t('doctorName', language)}</span>
          </div>
        </div>

        <div className="header-tools">
          <button
            type="button"
            className="nav-button icon-button"
            aria-label={t('search', language)}
            aria-expanded={searchOpen && view === 'archive'}
            onClick={() => {
              const open = !searchOpen || view !== 'archive';
              setSearchOpen(open);
              setView('archive');
              if (!open) actions.setQuery('');
            }}
          >
            <SearchIcon />
          </button>
          <button
            type="button"
            className={`nav-button icon-button${view === 'settings' ? ' is-active' : ''}`}
            aria-label={t('settings', language)}
            onClick={() => setView('settings')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="3.3" />
              <path
                strokeLinejoin="round"
                d="M9.5 3.5 10 2h4l.5 1.5.6 1.3 1.7.9 2.8-.3 2 3.4-1.8 2.2v2l1.8 2.2-2 3.4-2.8-.3-1.7.9-.6 1.3L14 22h-4l-1.1-2.8-1.7-.9-2.8.3-2-3.4L4.2 13v-2L2.4 8.8l2-3.4 2.8.3 1.7-.9z"
              />
            </svg>
          </button>
        </div>
        <nav className="topnav" aria-label="primary">
          <button
            type="button"
            className={`nav-button${view === 'archive' ? ' is-active' : ''}`}
            onClick={() => setView('archive')}
          >
            {t('archive', language)}
          </button>
          {report && view !== 'editor' && (
            <button type="button" className="nav-button" onClick={() => setView('editor')}>
              {language === 'ar' ? 'متابعة التقرير' : 'Resume report'}
            </button>
          )}
          <button type="button" className="button primary" onClick={handleNew}>
            {t('newReport', language)}
          </button>
        </nav>
      </header>
      {searchOpen && view === 'archive' && (
        <div className="searchbar">
          <SearchIcon />
          <input
            type="search"
            autoFocus
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setSearchOpen(false);
                actions.setQuery('');
              }
            }}
            dir="auto"
            value={state.query}
            placeholder={t('searchPlaceholder', language)}
            aria-label={t('search', language)}
            onChange={(event) => actions.setQuery(event.target.value)}
          />
        </div>
      )}

      <main className="main">
        {view === 'archive' ? (
          <ArchiveView
            folders={state.folders}
            language={language}
            query={state.query}
            selectedPatientKey={state.selectedPatientKey}
            onSelectPatient={actions.selectPatient}
            onOpen={handleOpen}
            onDelete={(id) => void actions.deleteReport(id)}
            onDuplicate={(id) => {
              actions.duplicateReport(id);
              setView('editor');
            }}
            onNew={handleNew}
          />
        ) : null}

        {view === 'settings' ? (
          <SettingsPanel
            settings={state.settings}
            language={language}
            platformKind={platform.kind}
            appVersion={runtimeVersion}
            reportCount={state.reports.length}
            busy={state.busy}
            onChange={(patch) => void actions.updateSettings(patch)}
            onCreateBackup={() => void actions.createBackup()}
            onRestoreBackup={() => void actions.restoreBackup()}
            onExportAll={() => void actions.exportAllWord()}
            onCheckForUpdates={() => void update.check()}
          />
        ) : null}

        {view === 'editor' && report ? (
          <div className="editor">
            <ActionBar
              language={language}
              mode={mode}
              dirty={state.dirty}
              busy={state.busy}
              blockers={blockers}
              imageScale={state.settings.imageScale}
              onBack={handleBack}
              onMode={setMode}
              onSave={() => void actions.saveReport()}
              onExportImage={() => void actions.exportImage()}
              onPrint={() => void handlePrint()}
            />

            <div className={`editor-grid mode-${mode}`}>
              {mode === 'sheet' ? (
                <div className="editor-page">
                  <EditableSheet
                    report={report}
                    language={language}
                    boxHeights={boxHeights}
                    clinic={state.settings.clinic}
                    chrome
                    onBoxHeightsChange={updateBoxHeights}
                    onPatientChange={updatePatient}
                    onFindingChange={updateFindingValue}
                    onNarrativeChange={updateNarrative}
                    wordAssist={wordAssist}
                  />
                </div>
              ) : null}

              {mode === 'form' ? (
                <>
                  <div className="editor-form">
                    <section className="card">
                      <h2 className="card-title">{t('patient', language)}</h2>
                      <PatientForm
                        patient={report.patient}
                        language={language}
                        errors={patientErrors}
                        onChange={updatePatient}
                      />
                    </section>

                    <section className="card">
                      <h2 className="card-title">{t('filters', language)}</h2>
                      <FilterPicker
                        value={report.filterId}
                        language={language}
                        onChange={handleFilterChange}
                      />
                    </section>

                    <section className="card">
                      <div className="card-title-row">
                        <h2 className="card-title">{t('parameters', language)}</h2>
                        <span className="muted">
                          {filled}/{report.findings.length} {language === 'ar' ? 'مكتمل' : 'filled'}
                          {' · '}
                          {detailsFilled}/4 {language === 'ar' ? 'بيانات' : 'details'}
                        </span>
                      </div>
                      <ParameterGrid
                        report={{
                          ...report,
                          findings: panel.flatMap((section) =>
                            section.rows.map((row) => ({
                              fieldId: row.field.id,
                              value: row.value,
                              note: row.note,
                            })),
                          ),
                        }}
                        fields={panel.flatMap((section) => section.rows.map((row) => row.field))}
                        language={language}
                        onChange={updateFindingValue}
                        onNoteChange={updateFindingNote}
                      />
                    </section>

                    <section className="card">
                      <div className="card-title-row" ref={reportTitleRef}>
                        <h2 className="card-title">{t('narrative', language)}</h2>
                        <span className="muted">
                          {t('boxHeight', language)}: {boxHeights.report}px
                        </span>
                      </div>
                      <RichTextEditor
                        variant="form"
                        className="textarea"
                        value={narrativeRichText(report, 'report')}
                        language={language}
                        titleAnchorRef={reportTitleRef}
                        wordAssist={wordAssist}
                        ariaLabel={t('narrative', language)}
                        placeholder={
                          language === 'ar'
                            ? 'وصف النتائج…\nمثال: البطين الأيسر بحجم طبيعي ووظيفة انقباضية طبيعية.'
                            : 'Findings…\ne.g. Normal LV size and systolic function. No RWMA.'
                        }
                        onChange={(next) => updateNarrative('report', next)}
                      />
                    </section>

                    <section className="card">
                      <div className="card-title-row" ref={conclusionTitleRef}>
                        <h2 className="card-title">{t('conclusion', language)}</h2>
                        <span className="muted">
                          {t('boxHeight', language)}: {boxHeights.conclusion}px
                        </span>
                      </div>
                      <RichTextEditor
                        variant="form"
                        className="textarea"
                        value={narrativeRichText(report, 'conclusion')}
                        language={language}
                        titleAnchorRef={conclusionTitleRef}
                        wordAssist={wordAssist}
                        ariaLabel={t('conclusion', language)}
                        placeholder={language === 'ar' ? 'الاستنتاج النهائي…' : 'Final impression…'}
                        onChange={(next) => updateNarrative('conclusion', next)}
                      />
                    </section>
                  </div>

                  <aside className="editor-preview">
                    <div className="preview-page">
                      <SheetPreview report={report} boxHeights={boxHeights} clinic={state.settings.clinic} />
                    </div>
                  </aside>
                </>
              ) : null}
            </div>

            {/* Repeated at the end so the same buttons are reachable after scrolling. */}
            <ActionBar
              language={language}
              mode={mode}
              dirty={state.dirty}
              busy={state.busy}
              blockers={blockers}
              imageScale={state.settings.imageScale}
              onBack={handleBack}
              onMode={setMode}
              onSave={() => void actions.saveReport()}
              onExportImage={() => void actions.exportImage()}
              onPrint={() => void handlePrint()}
            />

            {/*
              Print layer: the fully painted A4 page, hidden on screen and the
              only thing `window.print()` sends to the printer — identical to
              the exported sheet in every mode.
            */}
            <div className="print-sheet" aria-hidden="true">
              <SheetPreview report={report} boxHeights={boxHeights} clinic={state.settings.clinic} />
            </div>
          </div>
        ) : null}

        {view === 'editor' && !report ? (
          <div className="empty-state">
            <h2>{t('noReports', language)}</h2>
            <button type="button" className="button primary" onClick={handleNew}>
              {t('newReport', language)}
            </button>
          </div>
        ) : null}
      </main>

      {update.update ? (
        <div className="update-overlay" role="dialog" aria-modal="true" aria-labelledby="update-title">
          <section className="update-dialog">
            <h2 id="update-title">{language === 'ar' ? 'يتوفر تحديث جديد' : 'Update available'}</h2>
            <p>
              {language === 'ar' ? 'الإصدار الجديد:' : 'New version:'}{' '}
              <strong>{update.update.version}</strong>
            </p>
            <p>
              {update.update.kind === 'android'
                ? language === 'ar'
                  ? 'سيُنزّل التطبيق ملف التحديث داخلياً، ثم يعرض Android شاشة التثبيت. وافق هناك لإكمال التحديث.'
                  : 'The APK downloads inside the app. Android then shows its secure installer; confirm there to finish updating.'
                : language === 'ar'
                  ? 'سيُنزّل التطبيق مثبّت ويندوز ويشغّله، ثم يُغلق نفسه لإكمال التحديث. تبقى جميع التقارير والإعدادات كما هي.'
                  : 'The app downloads the Windows installer, starts it and then closes itself to finish the update. All reports and settings stay exactly as they are.'}
            </p>
            {update.error ? <p role="alert">{update.error}</p> : null}
            <div className="update-actions">
              <button
                type="button"
                className="button primary"
                disabled={update.installing}
                onClick={() => void update.install()}
              >
                {update.installing
                  ? language === 'ar'
                    ? update.progress === null
                      ? 'جارٍ التنزيل…'
                      : `جارٍ التنزيل ${update.progress}٪`
                    : update.progress === null
                      ? 'Downloading…'
                      : `Downloading ${update.progress}%`
                  : language === 'ar'
                    ? 'تنزيل التحديث وتثبيته'
                    : 'Download and install update'}
              </button>
              <button type="button" className="button" onClick={update.dismiss}>
                {language === 'ar' ? 'لاحقاً' : 'Later'}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {state.toast ? (
        <div className={`toast toast-${state.toast.tone}`} role="status" onClick={dismissToast}>
          {renderToast(state.toast.text, language)}
        </div>
      ) : null}
    </div>
  );
}

interface ActionBarProps {
  readonly language: 'en' | 'ar';
  readonly mode: EditorMode;
  readonly dirty: boolean;
  readonly busy: boolean;
  readonly blockers: boolean;
  readonly imageScale: number;
  readonly onBack: () => void;
  readonly onMode: (mode: EditorMode) => void;
  readonly onSave: () => void;
  readonly onExportImage: () => void;
  readonly onPrint: () => void;
}

/**
 * The single row of actions.
 *
 * It is sticky (CSS `.action-bar`) so save, download and print stay on screen
 * while the clinician scrolls, and it is rendered again at the end of the page
 * so the same buttons are reachable without scrolling back up.
 */
function ActionBar(props: ActionBarProps): JSX.Element {
  const { language, mode, dirty, busy, blockers, imageScale } = props;
  return (
    <div className="action-bar" role="toolbar" aria-label={language === 'ar' ? 'إجراءات' : 'Actions'}>
      <button type="button" className="button ghost small" onClick={props.onBack}>
        ← {t('back', language)}
      </button>
      <span className={`save-state${dirty ? ' is-dirty' : ''}`}>
        {dirty ? t('unsaved', language) : t('saved', language)}
      </span>

      <div className="segmented small" role="radiogroup" aria-label={t('fillMode', language)}>
        {EDITOR_MODES.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={mode === option}
            className={mode === option ? 'is-selected' : ''}
            onClick={() => props.onMode(option)}
          >
            {modeLabel(option, language)}
          </button>
        ))}
      </div>

      <div className="spacer" />

      <button type="button" className="button small" onClick={props.onSave} disabled={busy || blockers}>
        {busy ? t('saving', language) : t('save', language)}
      </button>
      {/* Download-arrow icon only: same export, no label. */}
      <button
        type="button"
        className="button small icon-button export-image-button"
        onClick={props.onExportImage}
        disabled={busy || blockers}
        aria-label={`${t('exportImage', language)} · ${imageScale}×`}
        title={`${t('exportImage', language)} · ${imageScale}×`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v10m0 0 4-4m-4 4-4-4" />
          <path strokeLinecap="round" d="M5 17.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1.5" />
        </svg>
      </button>
      {/* Print: same primary slot the export used to own. */}
      <button
        type="button"
        className="button primary small"
        title={t('printHint', language)}
        onClick={props.onPrint}
        disabled={busy || blockers}
      >
        {t('print', language)}
      </button>
    </div>
  );
}

/** Maps a `key: detail` toast code to localised text. */
function renderToast(text: string, language: 'en' | 'ar'): string {
  if (text.includes('image-text-overflow'))
    return language === 'ar'
      ? 'يتجاوز النص مساحة صفحة A4. اختصر النص أو احذف الأسطر الفارغة قبل التصدير. لم يُحذف أي محتوى.'
      : 'Text exceeds one A4 page. Remove extra lines or shorten the text before exporting. No content was removed.';
  const [key, ...rest] = text.split(/[:]/);
  const detail = rest.join(':').trim();
  const map: Record<string, { en: string; ar: string }> = {
    saved: { en: 'Report saved', ar: 'تم حفظ التقرير' },
    deleted: { en: 'Report deleted', ar: 'تم حذف التقرير' },
    cancelled: { en: 'Cancelled', ar: 'تم الإلغاء' },
    exportSuccess: { en: 'Exported to', ar: 'تم التصدير إلى' },
    exportFailed: { en: 'Export failed', ar: 'فشل التصدير' },
    printArchived: { en: 'File saved to', ar: 'تم حفظ الملف في' },
    backupSuccess: { en: 'Backup created at', ar: 'تم إنشاء النسخة في' },
    backupFailed: { en: 'Backup failed', ar: 'فشل النسخ الاحتياطي' },
    restoreSuccess: { en: 'Reports restored', ar: 'تمت الاستعادة' },
    restoreFailed: { en: 'Restore failed', ar: 'فشل الاستعادة' },
    'save-failed': { en: 'Save failed', ar: 'فشل الحفظ' },
    'delete-failed': { en: 'Delete failed', ar: 'فشل الحذف' },
    'settings-failed': { en: 'Settings not saved', ar: 'لم تُحفظ الإعدادات' },
    'load-failed': { en: 'Could not load data', ar: 'تعذر تحميل البيانات' },
  };
  const entry = key ? map[key] : undefined;
  const prefix = entry ? entry[language] : text;
  return detail ? `${prefix}: ${detail}` : prefix;
}
