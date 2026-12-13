import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildPanel } from '@/core/panel';
import { hasErrors, validatePatient, type PatientInfo } from '@/core/report';
import type { ReferenceAlgorithm } from '@/core/types';
import { getPlatform } from '@/platform';
import { useStudio } from '@/ui/hooks/useStudio';
import { ArchiveView } from '@/ui/components/ArchiveView';
import { FilterPicker } from '@/ui/components/FilterPicker';
import { ParameterGrid } from '@/ui/components/ParameterGrid';
import { PatientForm } from '@/ui/components/PatientForm';
import { ReportPreview } from '@/ui/components/ReportPreview';
import { SettingsPanel } from '@/ui/components/SettingsPanel';
import { isRtl, t } from '@/ui/i18n';

type View = 'archive' | 'editor' | 'settings';

export function App(): JSX.Element {
  const platform = useMemo(() => getPlatform(), []);
  const { state, actions } = useStudio({ platform });
  const language = state.settings.language;
  const rtl = isRtl(language);
  const [view, setView] = useState<View>('archive');

  const report = state.activeReport;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [language, rtl]);

  const reportId = report?.id;
  useEffect(() => {
    if (reportId) setView('editor');
  }, [reportId]);

  const dismissToast = actions.dismissToast;
  const toastId = state.toast?.id;
  useEffect(() => {
    if (toastId === undefined) return;
    const timer = setTimeout(dismissToast, 6000);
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

  const updatePatient = useCallback(
    (patch: Partial<PatientInfo>) => {
      actions.patchReport((current) => ({ ...current, patient: { ...current.patient, ...patch } }));
    },
    [actions],
  );

  const updateFinding = useCallback(
    (fieldId: string, patch: { value?: string; note?: string }) => {
      actions.patchReport((current) => {
        const existing = current.findings.find((finding) => finding.fieldId === fieldId);
        const next = existing
          ? current.findings.map((finding) =>
              finding.fieldId === fieldId ? { ...finding, ...patch } : finding,
            )
          : [...current.findings, { fieldId, value: patch.value ?? '', note: patch.note ?? '' }];
        return { ...current, findings: next };
      });
    },
    [actions],
  );

  const handleNew = useCallback(() => {
    actions.createReport();
    setView('editor');
  }, [actions]);

  const handleOpen = useCallback(
    (id: string) => {
      actions.openReport(id);
      setView('editor');
    },
    [actions],
  );

  const handleBack = useCallback(() => {
    if (
      state.dirty &&
      !window.confirm(
        language === 'ar' ? 'تغييرات غير محفوظة. هل تريد الخروج؟' : 'Unsaved changes. Leave anyway?',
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

  const missingFields = report ? report.findings.filter((finding) => finding.value.trim() === '').length : 0;
  const blockers = report ? hasErrors(validatePatient(report.patient)) : true;

  return (
    <div className="app" dir={rtl ? 'rtl' : 'ltr'}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <HeartMark />
          </span>
          <div className="brand-text">
            <strong>{t('appName', language)}</strong>
            <span>{t('doctorName', language)}</span>
          </div>
        </div>

        <div className="searchbar">
          <input
            type="search"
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
            <div className="editor-toolbar">
              <button type="button" className="button ghost" onClick={handleBack}>
                ← {t('back', language)}
              </button>
              <span className={`save-state${state.dirty ? ' is-dirty' : ''}`}>
                {state.dirty ? t('unsaved', language) : t('saved', language)}
              </span>
              <div className="spacer" />
              <button
                type="button"
                className="button"
                onClick={() => void actions.saveReport()}
                disabled={state.busy || blockers}
              >
                {state.busy ? t('saving', language) : t('save', language)}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => void actions.exportImage()}
                disabled={state.busy || blockers}
              >
                {t('exportImage', language)}
              </button>
              <button
                type="button"
                className="button primary"
                onClick={() => void actions.exportWord()}
                disabled={state.busy || blockers}
                title={blockers ? t('requiredField', language) : undefined}
              >
                {t('exportWord', language)}
              </button>
            </div>

            <div className="editor-grid">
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
                  <FilterPicker value={report.filterId} language={language} onChange={handleFilterChange} />
                </section>

                <section className="card">
                  <div className="card-title-row">
                    <h2 className="card-title">{t('parameters', language)}</h2>
                    <span className="muted">
                      {report.findings.length - missingFields}/{report.findings.length}{' '}
                      {language === 'ar' ? 'مكتمل' : 'filled'}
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
                    onChange={(fieldId, value) => updateFinding(fieldId, { value })}
                    onNoteChange={(fieldId, note) => updateFinding(fieldId, { note })}
                  />
                </section>

                <section className="card">
                  <h2 className="card-title">{t('narrative', language)}</h2>
                  <textarea
                    className="textarea"
                    rows={7}
                    value={report.reportText}
                    placeholder={
                      language === 'ar'
                        ? 'وصف النتائج…\nمثال: البطين الأيسر بحجم طبيعي ووظيفة انقباضية طبيعية.'
                        : 'Findings…\ne.g. Normal LV size and systolic function. No RWMA.'
                    }
                    onChange={(event) =>
                      actions.patchReport((current) => ({ ...current, reportText: event.target.value }))
                    }
                  />
                </section>

                <section className="card">
                  <h2 className="card-title">{t('conclusion', language)}</h2>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={report.conclusion}
                    placeholder={language === 'ar' ? 'الاستنتاج النهائي…' : 'Final impression…'}
                    onChange={(event) =>
                      actions.patchReport((current) => ({ ...current, conclusion: event.target.value }))
                    }
                  />
                </section>
              </div>

              <aside className="editor-preview">
                <ReportPreview report={report} language={language} scale={state.settings.imageScale} />
              </aside>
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

      {state.toast ? (
        <div className={`toast toast-${state.toast.tone}`} role="status" onClick={actions.dismissToast}>
          {renderToast(state.toast.text, language)}
        </div>
      ) : null}
    </div>
  );
}

/** Maps a `key detail` toast code to localised text. */
function renderToast(text: string, language: 'en' | 'ar'): string {
  const [key, ...rest] = text.split(/[ :]/);
  const detail = rest.join(' ').trim();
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

function HeartMark(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        d="M12 21s-7.5-4.7-9.3-9A5.6 5.6 0 0 1 12 6.3 5.6 5.6 0 0 1 21.3 12c-1.8 4.3-9.3 9-9.3 9z"
        fill="currentColor"
        opacity="0.18"
      />
      <path
        d="M3 12h3.2l1.4-3.4 2.3 7 1.8-4.2 1.2 1.6H21"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
