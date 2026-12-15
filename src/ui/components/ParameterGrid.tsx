import { useMemo } from 'react';
import { assessSeverity } from '@/core/severity';
import type { FieldDefinition } from '@/core/types';
import type { EchoReport } from '@/core/report';
import { t, type Language } from '@/ui/i18n';
import { TEXT_INPUT_GUARD } from '@/ui/hooks/usePatientName';

const GROUP_ORDER = ['chamber', 'valves', 'doppler', 'right-heart', 'extras'] as const;

const GROUP_LABELS: Record<(typeof GROUP_ORDER)[number], { en: string; ar: string }> = {
  chamber: { en: 'Chambers', ar: 'الحجرات' },
  valves: { en: 'Valves', ar: 'الصمامات' },
  doppler: { en: 'Doppler', ar: 'الدوبلر' },
  'right-heart': { en: 'Right heart', ar: 'القلب الأيمن' },
  extras: { en: 'Additional', ar: 'إضافي' },
};

export interface ParameterGridProps {
  readonly report: EchoReport;
  readonly fields: readonly FieldDefinition[];
  readonly language: Language;
  readonly onChange: (fieldId: string, value: string) => void;
  readonly onNoteChange: (fieldId: string, note: string) => void;
}

/**
 * The measurement worksheet. Renders one input per parameter of the active
 * filter, grouped by anatomy, with an inline severity badge so abnormal values
 * are visible while typing.
 */
export function ParameterGrid({
  report,
  fields,
  language,
  onChange,
  onNoteChange,
}: ParameterGridProps): JSX.Element {
  const findings = useMemo(
    () => new Map(report.findings.map((finding) => [finding.fieldId, finding])),
    [report.findings],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, FieldDefinition[]>();
    for (const field of fields) {
      const bucket = map.get(field.section) ?? [];
      bucket.push(field);
      map.set(field.section, bucket);
    }
    return GROUP_ORDER.filter((group) => map.has(group)).map((group) => ({ group, fields: map.get(group)! }));
  }, [fields]);

  return (
    <div className="parameter-groups">
      {grouped.map(({ group, fields: groupFields }) => (
        <section className="parameter-group" key={group}>
          <h3 className="group-title">
            {GROUP_LABELS[group][language]}
            <span className="group-count">{groupFields.length}</span>
          </h3>
          <div className="parameter-list">
            {groupFields.map((field) => {
              const finding = findings.get(field.id);
              const value = finding?.value ?? '';
              const severity = assessSeverity(field, value);
              const abnormal = severity !== null && severity.severity !== 'normal';
              const inputId = `field-${field.id}`;
              const hint = language === 'ar' ? field.hintAr : field.hintEn;
              return (
                <div className={`parameter-row${abnormal ? ' is-abnormal' : ''}`} key={field.id}>
                  <label className="parameter-label" htmlFor={inputId}>
                    <span className="parameter-name">
                      {language === 'ar' ? field.labelAr : field.labelEn}
                    </span>
                    <span className="parameter-meta">
                      {rangeLabel(field)}
                      {hint ? <span className="parameter-hint">{hint}</span> : null}
                    </span>
                  </label>
                  <div className="parameter-control">
                    <div className="parameter-input-wrap">
                      <input
                        dir="auto"
                        {...TEXT_INPUT_GUARD}
                        id={inputId}
                        className="parameter-input"
                        type="text"
                        inputMode="text"
                        value={value}
                        placeholder="—"
                        onChange={(event) => onChange(field.id, event.target.value)}
                        onBlur={(event) => {
                          const parsed = Number(event.target.value);
                          if (event.target.value.trim() !== '' && Number.isFinite(parsed)) {
                            onChange(field.id, String(parsed));
                          }
                        }}
                        aria-invalid={abnormal}
                        aria-describedby={hint ? `${inputId}-hint` : undefined}
                      />
                      <span className="parameter-unit">{field.unit}</span>
                    </div>
                    {value !== '' ? (
                      <span className={`severity-badge severity-${severity?.severity ?? 'normal'}`}>
                        {severity ? (language === 'ar' ? severity.labelAr : severity.labelEn) : '—'}
                      </span>
                    ) : (
                      <span className="severity-badge severity-empty">{t('notMeasured', language)}</span>
                    )}
                  </div>
                  <input
                    dir="auto"
                    {...TEXT_INPUT_GUARD}
                    className="parameter-note"
                    type="text"
                    placeholder={language === 'ar' ? 'ملاحظة' : 'Note'}
                    value={finding?.note ?? ''}
                    onChange={(event) => onNoteChange(field.id, event.target.value)}
                    aria-label={`${field.labelEn} note`}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function rangeLabel(field: FieldDefinition): string {
  const { normalMin, normalMax, unit } = field;
  if (normalMin !== undefined && normalMax !== undefined) return `${normalMin}–${normalMax} ${unit}`;
  if (normalMax !== undefined) return `≤ ${normalMax} ${unit}`;
  if (normalMin !== undefined) return `≥ ${normalMin} ${unit}`;
  return unit;
}
