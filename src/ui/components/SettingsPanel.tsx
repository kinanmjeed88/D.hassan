import { IMAGE_SCALE_MAX, IMAGE_SCALE_MIN, type AppSettings } from '@/core/settings';
import { t, type Language } from '@/ui/i18n';

export interface SettingsPanelProps {
  readonly settings: AppSettings;
  readonly language: Language;
  readonly platformKind: 'browser' | 'android' | 'desktop';
  readonly reportCount: number;
  readonly busy: boolean;
  readonly onChange: (patch: Partial<AppSettings>) => void;
  readonly onCreateBackup: () => void;
  readonly onRestoreBackup: () => void;
  readonly onExportAll: () => void;
}

export function SettingsPanel(props: SettingsPanelProps): JSX.Element {
  const { settings, language, platformKind } = props;
  const scale = settings.imageScale;
  const dpi = Math.round(scale * 96);

  return (
    <div className="settings-panel">
      <section className="settings-group">
        <h2>{t('language', language)}</h2>
        <div className="segmented" role="radiogroup" aria-label={t('language', language)}>
          {(['en', 'ar'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={settings.language === option}
              className={settings.language === option ? 'is-selected' : ''}
              onClick={() => props.onChange({ language: option })}
            >
              {option === 'en' ? 'English' : 'العربية'}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-group">
        <h2>{t('imageQuality', language)}</h2>
        <label className="range-field">
          <input
            type="range"
            min={IMAGE_SCALE_MIN}
            max={IMAGE_SCALE_MAX}
            step={0.5}
            value={scale}
            onChange={(event) => props.onChange({ imageScale: Number(event.target.value) })}
          />
          <span className="range-value">
            {scale}× · {dpi} dpi
          </span>
        </label>
        <div className="segmented" role="radiogroup" aria-label="format">
          {(['png', 'jpg'] as const).map((format) => (
            <button
              key={format}
              type="button"
              role="radio"
              aria-checked={settings.imageFormat === format}
              className={settings.imageFormat === format ? 'is-selected' : ''}
              onClick={() => props.onChange({ imageFormat: format })}
            >
              {format.toUpperCase()}
            </button>
          ))}
        </div>
        <p className="hint">
          {language === 'ar'
            ? 'الدقة العالية تناسب الطباعة والأرشفة. PNG بلا فقدان للجودة.'
            : 'Higher scale suits print and archiving. PNG is lossless.'}
        </p>
      </section>

      <section className="settings-group">
        <h2>{t('settings', language)}</h2>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={settings.includePatientNameInFileName}
            onChange={(event) => props.onChange({ includePatientNameInFileName: event.target.checked })}
          />
          <span>
            {language === 'ar' ? 'إظهار اسم المريض في اسم الملف' : 'Include patient name in file name'}
          </span>
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={settings.autoSaveOnExport}
            onChange={(event) => props.onChange({ autoSaveOnExport: event.target.checked })}
          />
          <span>{language === 'ar' ? 'حفظ تلقائي عند التصدير' : 'Auto-save before export'}</span>
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={settings.rememberLastFilter}
            onChange={(event) => props.onChange({ rememberLastFilter: event.target.checked })}
          />
          <span>{language === 'ar' ? 'تذكّر آخر فلتر' : 'Remember last filter'}</span>
        </label>
        <p className="hint">{t('settingsHint', language)}</p>
      </section>

      <section className="settings-group">
        <h2>{t('backup', language)}</h2>
        <p className="hint">
          {language === 'ar'
            ? `${props.reportCount} تقرير محفوظ على هذا الجهاز. النسخة الاحتياطية تشمل جميع التقارير والإعدادات.`
            : `${props.reportCount} reports stored on this device. Backups include every report and all settings.`}
        </p>
        <div className="button-row">
          <button
            type="button"
            className="button primary"
            onClick={props.onCreateBackup}
            disabled={props.busy}
          >
            {t('createBackup', language)}
          </button>
          <button type="button" className="button" onClick={props.onRestoreBackup} disabled={props.busy}>
            {t('restoreBackup', language)}
          </button>
          {platformKind === 'desktop' || platformKind === 'browser' ? (
            <button
              type="button"
              className="button"
              onClick={props.onExportAll}
              disabled={props.busy || props.reportCount === 0}
            >
              {t('exportBatch', language)}
            </button>
          ) : null}
        </div>
        {platformKind === 'desktop' ? (
          <p className="hint">
            {language === 'ar'
              ? 'تُحفظ الملفات في مستنداتك/استوديو تقارير الإيكو.'
              : 'Files are written under Documents/Echo Report Studio.'}
          </p>
        ) : null}
      </section>
    </div>
  );
}
