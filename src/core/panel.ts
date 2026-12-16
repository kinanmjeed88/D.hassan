import { FIELDS, SECTION_LABELS, fieldById, sortFields } from '@/data/fields';
import { filterById } from '@/data/filters';
import { PRINTED_PARAMETER_FIELD_IDS } from '@/data/printed';
import type { FieldDefinition, FieldSection, ReferenceAlgorithm } from './types';

export interface PanelRow {
  readonly field: FieldDefinition;
  readonly value: string;
  readonly note: string;
}

export interface PanelSection {
  readonly section: FieldSection;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly rows: readonly PanelRow[];
}

/**
 * Builds the parameter panel for a filter from a set of captured values.
 *
 * The panel is the join between the filter definition (which parameters the
 * study must report) and the findings map (what the clinician measured) *plus*
 * every parameter printed in the `Parameter Values` box: a cell that is on the
 * paper must always be fillable from the form, whatever filter is active.
 * Fields missing from the findings map simply render empty, which keeps the UI
 * usable halfway through a study.
 */
export function buildPanel(
  filterId: ReferenceAlgorithm,
  values: ReadonlyMap<string, { value: string; note: string }>,
): PanelSection[] {
  const filter = filterById(filterId);
  const fieldIds = [...new Set([...filter.fieldIds, ...PRINTED_PARAMETER_FIELD_IDS])];
  const fields = sortFields(
    fieldIds.map((id) => fieldById(id)).filter((field): field is FieldDefinition => field !== undefined),
  );

  const grouped = new Map<FieldSection, PanelRow[]>();
  for (const field of fields) {
    const captured = values.get(field.id);
    const rows = grouped.get(field.section) ?? [];
    rows.push({ field, value: captured?.value ?? '', note: captured?.note ?? '' });
    grouped.set(field.section, rows);
  }

  const order: FieldSection[] = ['chamber', 'valves', 'doppler', 'right-heart', 'extras'];
  return order
    .filter((section) => (grouped.get(section)?.length ?? 0) > 0)
    .map((section) => ({
      section,
      labelEn: SECTION_LABELS[section].en,
      labelAr: SECTION_LABELS[section].ar,
      rows: grouped.get(section)!,
    }));
}

/** Fields of the catalogue that are *not* part of the active filter. */
export function fieldsOutsideFilter(filterId: ReferenceAlgorithm): readonly FieldDefinition[] {
  const filter = filterById(filterId);
  return FIELDS.filter((field) => !filter.fieldIds.includes(field.id));
}

/**
 * Fields printed in the `Parameter Values` box, in reading order.
 *
 * The box is fixed (it is the doctor's paper), so this list does not depend on
 * the filter — only the panel does.
 */
export function printedFields(): readonly FieldDefinition[] {
  return PRINTED_PARAMETER_FIELD_IDS.map((id) => fieldById(id)).filter(
    (field): field is FieldDefinition => field !== undefined,
  );
}

/**
 * Formats a measurement for display/export.
 * `—` (em dash) marks "not measured" so blank and zero stay distinguishable.
 */
export function formatValue(field: FieldDefinition, rawValue: string): string {
  if (rawValue === '') return '—';
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) return rawValue;
  const digits = field.precision ?? 1;
  // Integers never show a trailing ".0" — it looks like a typo on a printout.
  if (Number.isInteger(parsed) && digits > 0) return String(parsed);
  return parsed.toFixed(digits);
}

export function valueWithUnit(field: FieldDefinition, rawValue: string): string {
  const formatted = formatValue(field, rawValue);
  if (formatted === '—') return formatted;
  return formatted.trimEnd().endsWith(field.unit) ? formatted : `${formatted} ${field.unit}`;
}
