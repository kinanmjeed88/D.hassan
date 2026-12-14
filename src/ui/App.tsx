import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildPanel } from '@/core/panel';
import { hasErrors, validatePatient, type EditorMode, type PatientInfo } from '@/core/report';
import { NARRATIVE_BOXES } from '@/core/template/geometry';
import type { ReferenceAlgorithm } from '@/core/types';
import { getPlatform } from '@/platform';
import { useStudio } from '@/ui/hooks/useStudio';
import { ArchiveView } from '@/ui/components/ArchiveView';
import { EditableSheet, type BoxHeights } from '@/ui/components/EditableSheet';
import { SheetPreview } from '@/ui/components/SheetPreview';
import { FilterPicker } from '@/ui/components/FilterPicker';
import { ParameterGrid } from '@/ui/components/ParameterGrid';
import { PatientForm } from '@/ui/components/PatientForm';
import { SettingsPanel } from '@/ui/components/SettingsPanel';
import { isRtl, t } from '@/ui/i18n';

type View = 'archive' | 'editor' | 'settings';

/** Nav label for each presentation mode of the editor. */
function modeLabel(mode: EditorMode, language: 'en' | 'ar'): string {
  if (mode === 'sheet') return t('modeSheet', language);
  if (mode === 'form') return t('modeForm', language);
  return t('modePreview', language);
}

/** The three modes in the order they appear in the action bar. */
const EDITOR_MODES: readonly EditorMode[] = ['preview', 'sheet', 'form'];

const DEFAULT_BOX_HEIGHTS: BoxHeights = {
  report: NARRATIVE_BOXES.report.height,
  conclusion: NARRATIVE_BOXES.conclusion.height,
};

export function App(): JSX.Element {
  const platform = useMemo(() => getPlatform(), []);
  const { state, actions } = useStudio({ platform });
  const language = state.settings.language;
  const rtl = isRtl(language);
  const [view, setView] = useState<View>('archive');

  const report = state.activeReport;
  const reportId = report?.id;
  const mode: EditorMode = report?.mode ?? 'preview';
  const boxHeights: BoxHeights = report?.boxHeights ?? DEFAULT_BOX_HEIGHTS;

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
    (patch: { report?: string; conclusion?: string }) => {
      patchReport((current) => ({
        ...current,
        reportText: patch.report ?? current.reportText,
        conclusion: patch.conclusion ?? current.conclusion,
      }));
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

        <div className="searchbar">
          <SearchIcon />
          <input
            type="search"
            dir="auto"
            value={state.query}
            placeholder={t('searchPlaceholder', language)}
            aria-label={t('search', language)}
            onChange={(event) => actions.setQuery(event.target.value)}
          />
        </div>

        <nav className="topnav" aria-label="primary">
          <button
            type="button"
            className={`nav-button${view === 'archive' ? ' is-active' : ''}`}
            onClick={() => setView('archive')}
          >
            {t('archive', language)}
          </button>
          <button
            type="button"
            className={`nav-button${view === 'settings' ? ' is-active' : ''}`}
            onClick={() => setView('settings')}
          >
            {t('settings', language)}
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
            reportCount={state.reports.length}
            busy={state.busy}
            onChange={(patch) => void actions.updateSettings(patch)}
            onCreateBackup={() => void actions.createBackup()}
            onRestoreBackup={() => void actions.restoreBackup()}
            onExportAll={() => void actions.exportAllWord()}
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
              onExportWord={() => void actions.exportWord()}
            />

            <div className={`editor-grid mode-${mode}`}>
              {mode === 'preview' ? (
                // Default presentation: the page alone, full width, nothing else.
                <div className="editor-page">
                  <SheetPreview report={report} boxHeights={boxHeights} clinic={state.settings.clinic} />
                </div>
              ) : null}

              {mode === 'sheet' ? (
                <div className="editor-page">
                  <EditableSheet
                    report={report}
                    language={language}
                    boxHeights={boxHeights}
                    narrative={{ report: report.reportText, conclusion: report.conclusion }}
                    clinic={state.settings.clinic}
                    chrome
                    onBoxHeightsChange={updateBoxHeights}
                    onPatientChange={updatePatient}
                    onFindingChange={updateFindingValue}
                    onNarrativeChange={updateNarrative}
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
                      <div className="card-title-row">
                        <h2 className="card-title">{t('narrative', language)}</h2>
                        <span className="muted">
                          {t('boxHeight', language)}: {boxHeights.report}px
                        </span>
                      </div>
                      <textarea
                        dir="auto"
                        className="textarea"
                        rows={7}
                        value={report.reportText}
                        placeholder={
                          language === 'ar'
                            ? 'وصف النتائج…\nمثال: البطين الأيسر بحجم طبيعي ووظيفة انقباضية طبيعية.'
                            : 'Findings…\ne.g. Normal LV size and systolic function. No RWMA.'
                        }
                        onChange={(event) => updateNarrative({ report: event.target.value })}
                      />
                    </section>

                    <section className="card">
                      <div className="card-title-row">
                        <h2 className="card-title">{t('conclusion', language)}</h2>
                        <span className="muted">
                          {t('boxHeight', language)}: {boxHeights.conclusion}px
                        </span>
                      </div>
                      <textarea
                        dir="auto"
                        className="textarea"
                        rows={3}
                        value={report.conclusion}
                        placeholder={language === 'ar' ? 'الاستنتاج النهائي…' : 'Final impression…'}
                        onChange={(event) => updateNarrative({ conclusion: event.target.value })}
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
              onExportWord={() => void actions.exportWord()}
            />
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
  readonly onExportWord: () => void;
}

/**
 * The single row of actions.
 *
 * It is sticky (CSS `.action-bar`) so save and both exports stay on screen while
 * the clinician scrolls, and it is rendered again at the end of the page so the
 * same buttons are reachable without scrolling back up.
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
      <button
        type="button"
        className="button small"
        onClick={props.onExportImage}
        disabled={busy || blockers}
      >
        {t('exportImage', language)} · {imageScale}×
      </button>
      <button
        type="button"
        className="button primary small"
        onClick={props.onExportWord}
        disabled={busy || blockers}
      >
        {t('exportWord', language)}
      </button>
    </div>
  );
}

/** Maps a `key: detail` toast code to localised text. */
function renderToast(text: string, language: 'en' | 'ar'): string {
  const [key, ...rest] = text.split(/[:]/);
  const detail = rest.join(':').trim();
  const map: Record<string, { en: string; ar: string }> = {
    saved: { en: 'Report saved', ar: 'تم حفظ التقرير' },
    deleted: { en: 'Report deleted', ar: 'تم حذف التقرير' },
    cancelled: { en: 'Cancelled', ar: 'تم الإلغاء' },
    exportSuccess: { en: 'Exported to', ar: 'تم التصدير إلى' },
    exportFailed: { en: 'Export failed', ar: 'فشل التصدير' },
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

function AppMark(): JSX.Element {
  return (
    <svg viewBox="0 0 1024 1024" role="img" aria-label="Echo Report Studio">
      <defs>
        <linearGradient id="mk" x1="0.05" y1="0" x2="0.95" y2="1">
          <stop offset="0" stopColor="#5eead4" />
          <stop offset="0.4" stopColor="#22d3ee" />
          <stop offset="0.75" stopColor="#0891b2" />
          <stop offset="1" stopColor="#0e7490" />
        </linearGradient>
      </defs>
      <rect width="1024" height="1024" rx="232" fill="url(#mk)" />
      <path
        d="M512 800c-12 0-22-4-32-12-72-56-150-114-198-184-39-58-36-136 9-182 44-46 119-48 165-5 19 17 37 37 56 63 19-26 37-46 56-63 46-43 121-41 165 5 45 46 48 124 9 182-48 70-126 128-198 184-10 8-20 12-32 12z"
        fill="#ffffff"
      />
      <path
        d="M268 552h84l28-76 40 162 38-124 28 76h100"
        fill="none"
        stroke="#0e7490"
        strokeWidth="34"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SearchIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}
