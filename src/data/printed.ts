/**
 * Parameters printed in the `Parameter Values` box of the report.
 *
 * This is the single source of truth for the printed worksheet: the template
 * geometry derives its 2 × 4 grid from this list, and the measurement panel
 * always offers these fields whichever filter is active — a parameter that is
 * printed on the page must always be fillable from the form.
 *
 * Reading order is left-to-right, top-to-bottom, exactly as the doctor reads the
 * sheet: LVEF · LVEDD / IVS · LA dimension / PASP · TAPSE / Aortic ring ·
 * Ascending aorta.
 */
export const PRINTED_PARAMETER_FIELD_IDS = [
  'lvef',
  'lvedd',
  'ivsd',
  'la-diameter',
  'pasp',
  'tapse',
  'aortic-annulus',
  'ascending-aorta',
] as const;

export type PrintedParameterFieldId = (typeof PRINTED_PARAMETER_FIELD_IDS)[number];

/**
 * Label printed next to every parameter, spelled exactly as on the doctor's
 * sheet (the catalogue names are longer: "IVSd (septal thickness)").
 */
const PRINTED_LABELS: Record<PrintedParameterFieldId, string> = {
  lvef: 'LVEF',
  lvedd: 'LVEDD',
  ivsd: 'IVS',
  'la-diameter': 'LA dimension',
  pasp: 'PASP',
  tapse: 'TAPSE',
  'aortic-annulus': 'Aortic ring',
  'ascending-aorta': 'Ascending aorta',
};

/** Printed label of a parameter; empty for an unknown or absent field. */
export function printedParameterLabel(fieldId: string | null): string {
  if (fieldId === null) return '';
  return PRINTED_LABELS[fieldId as PrintedParameterFieldId] ?? '';
}

/** Number of parameter rows of the printed table (two parameters per row). */
export const PRINTED_PARAMETER_ROWS = PRINTED_PARAMETER_FIELD_IDS.length / 2;

/**
 * The printed grid: pairs of field IDs, one pair per table row.
 * A `null` slot means the cell exists on the paper but carries no parameter.
 */
export function printedParameterLayout(): readonly (readonly [string | null, string | null])[] {
  const rows: (string | null)[][] = [];
  for (let index = 0; index < PRINTED_PARAMETER_FIELD_IDS.length; index += 2) {
    rows.push([PRINTED_PARAMETER_FIELD_IDS[index] ?? null, PRINTED_PARAMETER_FIELD_IDS[index + 1] ?? null]);
  }
  return rows.map((row) => [row[0] ?? null, row[1] ?? null] as const);
}
