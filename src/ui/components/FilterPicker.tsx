import { FILTERS, filterById } from '@/data/filters';
import type { ReferenceAlgorithm } from '@/core/types';
import { t, type Language } from '@/ui/i18n';

export interface FilterPickerProps {
  readonly value: ReferenceAlgorithm;
  readonly language: Language;
  readonly onChange: (filterId: ReferenceAlgorithm) => void;
  readonly compact?: boolean;
}

/**
 * The "filter" control: one preset per clinical scenario. Selecting a preset
 * narrows the worksheet and the printed report to the parameters that matter for
 * that study, while measurements outside the preset are preserved.
 */
export function FilterPicker({ value, language, onChange, compact = false }: FilterPickerProps): JSX.Element {
  const active = filterById(value);
  if (compact) {
    return (
      <label className="filter-compact">
        <span className="sr-only">{t('filter', language)}</span>
        <select
          className="select"
          value={value}
          onChange={(event) => onChange(event.target.value as ReferenceAlgorithm)}
          aria-label={t('filters', language)}
        >
          {FILTERS.map((filter) => (
            <option key={filter.id} value={filter.id}>
              {language === 'ar' ? filter.nameAr : filter.nameEn}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <div className="filter-picker" role="radiogroup" aria-label={t('filters', language)}>
      {FILTERS.map((filter) => {
        const selected = filter.id === value;
        return (
          <button
            key={filter.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`filter-card${selected ? ' is-selected' : ''}`}
            onClick={() => onChange(filter.id)}
          >
            <span className="filter-name">{language === 'ar' ? filter.nameAr : filter.nameEn}</span>
            <span className="filter-desc">
              {language === 'ar' ? filter.descriptionAr : filter.descriptionEn}
            </span>
            <span className="filter-meta">{filter.fieldIds.length} parameters</span>
          </button>
        );
      })}
      <p className="filter-active" aria-live="polite">
        {language === 'ar' ? active.descriptionAr : active.descriptionEn}
      </p>
    </div>
  );
}
