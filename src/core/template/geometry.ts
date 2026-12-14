/**
 * Geometry of the doctor's printed template.
 *
 * Every number was measured from the signed reference sheet
 * (`assets/reference/template.png`, 1387 × 1962 px = A4 at ≈167.6 dpi) by
 * scanning the PNG for ink runs. The renderers (canvas preview, PNG export,
 * Word) all work from this single source, so the produced page matches the
 * reference layout.
 *
 * Text sizes are expressed as (baseSizePt, targetWidthPx): the painter measures
 * the string with the real font and scales it to `targetWidthPx`. That keeps the
 * page visually identical even when the platform's Arabic face has different
 * metrics — the widths below are what the eye sees in the reference.
 */

import { DEFAULT_CLINIC_PROFILE } from '@/core/clinic';

export const TEMPLATE_WIDTH = 1387;
export const TEMPLATE_HEIGHT = 1962;
/** CSS px per millimetre at the template's native scale (A4 width 210 mm). */
export const PX_PER_MM = TEMPLATE_WIDTH / 210;
/** 1 pt = 1/72 in and 1 px = 1/96 in. */
export const PX_PER_PT = 96 / 72;
export const PX_PER_DPI = 167.6;

export const SERIF_STACK = '"Times New Roman", Times, "Liberation Serif", serif';
export const ARABIC_STACK = '"Times New Roman", "Traditional Arabic", "Noto Naskh Arabic", "Amiri", serif';

/** Rule weights measured from the reference. */
export const RULE_THIN = 2;
export const RULE_MEDIUM = 3;
export const RULE_THICK = 4;

export const INK = '#111111';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TextSpec {
  readonly text: string;
  readonly baseline: number;
  readonly baseSizePt: number;
  /** Ink width to reproduce, in template px. `0` = render at `baseSizePt`. */
  readonly targetWidth: number;
  readonly arabic: boolean;
}

/**
 * Centred header block. Ink bands measured on the reference sheet.
 *
 * The strings below are only the *defaults* of the identity block (the painter
 * and the Word writer read `ClinicProfile`, which the clinician edits in
 * Settings); the targets stay here because they describe the paper.
 */
export const HEADER = {
  doctorLabel: {
    text: DEFAULT_CLINIC_PROFILE.doctorTitle,
    baseline: 101,
    baseSizePt: 12,
    targetWidth: 55,
    arabic: true,
  },
  doctorName: {
    text: DEFAULT_CLINIC_PROFILE.doctorName,
    baseline: 157,
    baseSizePt: 20,
    targetWidth: 214,
    arabic: true,
  },
  specialty: {
    text: DEFAULT_CLINIC_PROFILE.specialty,
    baseline: 196,
    baseSizePt: 13,
    targetWidth: 415,
    arabic: true,
  },
  boardLine: {
    text: DEFAULT_CLINIC_PROFILE.boardLine,
    baseline: 237,
    baseSizePt: 12,
    targetWidth: 411,
    arabic: false,
  },
  reportTitle: {
    text: DEFAULT_CLINIC_PROFILE.reportTitle,
    baseline: 287,
    baseSizePt: 17,
    targetWidth: 361,
    arabic: false,
  },
} as const satisfies Record<string, TextSpec>;

/**
 * Space reserved for an optional logo / icon in the header.
 *
 * The logo is centred on the header's axis and printed *above* the identity
 * lines, inside the blank band that runs from the top margin (`top`) to just
 * above the "الدكتور" line. The type sizes are unaffected — the picture occupies
 * the empty strip the sheet already has.
 *
 * The band currently has no spare height (the identity block starts at y = 66
 * on the measured reference), so `maxHeight` is the band's own height: a logo
 * is scaled down to fit instead of pushing the text down.
 */
export const HEADER_LOGO = {
  centerX: TEMPLATE_WIDTH / 2,
  /** Top of the band a logo may occupy. */
  top: 10,
  /**
   * Bottom of the band. The "الدكتور" ascenders reach ≈ y82, so the band stops
   * below them: the picture can never touch the type, and the identity block
   * keeps the exact position measured on the reference sheet.
   */
  bottom: 76,
  maxWidth: 300,
  maxHeight: 66,
  /** Shortest edge a logo may be squeezed into (keeps a wide banner legible). */
  minHeight: 18,
} as const;

/**
 * Patient grid: two value tables with the labels between / right of them.
 * Left table: age (top) and date (bottom). Right table: name and referrer.
 */
export const PATIENT_GRID = {
  top: 327,
  rowDivider: 398,
  bottom: 470,
  // Outer extents, measured on the reference sheet (left 127–459, right 616–1093).
  leftBox: { x: 127, width: 333 } as const,
  rightBox: { x: 616, width: 478 } as const,
  ageLabel: { right: 563, baseline: 371, text: 'العمر:', targetWidth: 45 },
  dateLabel: { right: 563, baseline: 442, text: 'التاريخ:', targetWidth: 50 },
  nameLabel: { right: 1243, baseline: 372, text: 'اسم المريض:', targetWidth: 90 },
  referrerLabel: { right: 1243, baseline: 442, text: 'الطبيب المرسل:', targetWidth: 108 },
  labelSizePt: 13,
  valueSizePt: 13,
  valuePadding: 12,
} as const;

/**
 * Full-width rule under the header block.
 *
 * `y` is a centre line, not a top edge: the reference band is y517–519 and its
 * neighbours are blank. `layout.ts` converts it to whole-pixel edges.
 */
export const HEADER_RULE = { x: 83, width: 1218, y: 518, weight: RULE_MEDIUM } as const;

/** Parameter table: 5 columns × 4 body rows, every cell ruled. */
export const PARAMETER_TABLE = {
  x: 190,
  // Inclusive extents x190–1194 (1005 px) and y574–801; rules are hairline
  // (1 px at this resolution), as on the signed sheet.
  width: 1005,
  columns: [190, 395, 692, 897, 1195] as const,
  rows: [574, 630, 686, 742, 801] as const,
  borderWeight: 1,
  labelSizePt: 11.5,
  /** Type size of a captured value; the cell shrinks it if it would overflow. */
  valueSizePt: 13,
  labelPadding: 14,
  /** Print order of the sheet: [left column, right column] per row. */
  layout: [
    ['lvef', 'la-diameter'],
    ['lvedd', 'ra-dimension'],
    ['lvesd', 'pasp'],
    ['ivsd', null],
  ] as const,
} as const;

/** Section headings. Widths measured so the type matches the reference. */
export const SECTION_HEADINGS = {
  parameters: { text: 'Parameter Values', baseline: 549, x: 90, baseSizePt: 14, targetWidth: 162 },
  report: { text: 'Report', baseline: 839, x: 90, baseSizePt: 14, targetWidth: 63 },
  conclusion: { text: 'Conclusion', baseline: 1456, x: 90, baseSizePt: 14, targetWidth: 99 },
} as const;

/** Boxed free-text areas. Both are resizable by the clinician. */
/**
 * Extents of the two free-text boxes on the reference sheet, measured to the
 * outer edge of their 3 px border. `height` therefore includes both rules, which
 * is what the resize handle moves and what the Word export reproduces.
 */
export const NARRATIVE_BOXES = {
  // Measured inclusive extents: x87–1298 (1212 px), report y865–1417 (553 px),
  // conclusion y1481–1686 (206 px).
  report: { x: 87, y: 865, width: 1212, height: 553 },
  conclusion: { x: 87, y: 1481, width: 1212, height: 206 },
} as const;

/** Vertical gap between a heading baseline and its box top. */
export const HEADING_TO_BOX_GAP = {
  report: NARRATIVE_BOXES.report.y - SECTION_HEADINGS.report.baseline,
  conclusion: NARRATIVE_BOXES.conclusion.y - SECTION_HEADINGS.conclusion.baseline,
} as const;

/**
 * Border weight of the two free-text boxes: a 3 px band on the reference sheet.
 * (The header rule is 3 px too; the grid and table rules are 2 px.)
 */
export const BOX_BORDER_WEIGHT = 3;

/** Interaction constants for the drag-to-resize handles. */
export const RESIZE = {
  minHeight: 80,
  maxHeight: 4000,
  /** Pointer travel (px, author space) before a drag starts. */
  activationDistance: 2,
  /** Height of the grab area rendered over each box's bottom edge. */
  handleHeight: 24,
  /** Keyboard nudge step. */
  step: 10,
  /** Bigger nudge with Shift. */
  pageStep: 60,
} as const;

/** Vertical distance between the report box bottom and the conclusion box top. */
export const BOX_GAP =
  NARRATIVE_BOXES.conclusion.y - (NARRATIVE_BOXES.report.y + NARRATIVE_BOXES.report.height);

/** Blank paper kept below the conclusion box (bottom margin of the sheet). */
export const PAGE_TAIL = TEMPLATE_HEIGHT - (NARRATIVE_BOXES.conclusion.y + NARRATIVE_BOXES.conclusion.height);

/** Total page height for the given box heights (grows when boxes grow). */
export function pageHeight(boxes: { report: number; conclusion: number }): number {
  const bottom = NARRATIVE_BOXES.report.y + boxes.report + BOX_GAP + boxes.conclusion;
  return Math.max(TEMPLATE_HEIGHT, Math.round(bottom + PAGE_TAIL));
}

export function pxToMm(px: number): number {
  return Math.round((px / PX_PER_MM) * 100) / 100;
}

export function pxToPt(px: number): number {
  return Math.round((px / PX_PER_PT) * 10) / 10;
}

export function ptToPx(pt: number): number {
  return pt * PX_PER_PT;
}

/** Inches at the sheet's native scale (Word uses this for page size). */
export const PAGE_SIZE_INCHES = {
  width: Math.round((TEMPLATE_WIDTH / PX_PER_DPI) * 100) / 100,
  height: Math.round((TEMPLATE_HEIGHT / PX_PER_DPI) * 100) / 100,
} as const;
