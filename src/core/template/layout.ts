import { CLINIC_PROFILE } from '@/core/clinic';
import { formatValue } from '@/core/panel';
import type { EchoReport } from '@/core/report';
import type { FieldDefinition } from '@/core/types';
import { fieldById } from '@/data/fields';
import { estimateTextWidth, lineHeightFor, wrapToWidth } from '@/core/render/textMetrics';
import type { TextSpec } from './geometry';
import {
  ARABIC_STACK,
  BOX_BORDER_WEIGHT,
  BOX_GAP,
  PAGE_TAIL,
  HEADER,
  HEADER_RULE,
  INK,
  NARRATIVE_BOXES,
  PARAMETER_TABLE,
  PATIENT_GRID,
  RULE_THIN,
  SECTION_HEADINGS,
  SERIF_STACK,
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
  ptToPx,
} from './geometry';

/**
 * Resolution-independent description of the doctor's one-page report.
 *
 * Painters (canvas preview, PNG export) and the geometry tests consume these
 * blocks; nothing here touches a drawing API. All coordinates are in the
 * template's own pixel space (1387 × 1962 for A4), so the preview is a faithful
 * 1:1 preview of the printed page.
 */

export interface TextBlock {
  readonly kind: 'text';
  /** Anchor x. With `align: 'center'` this is the centre, with 'right' the edge. */
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly size: number;
  readonly font: string;
  readonly align: 'left' | 'center' | 'right';
  readonly weight?: 'normal' | 'bold';
  /** Mirror letter order: Arabic strings are stored logically and must be drawn RTL. */
  readonly rtl?: boolean;
  /**
   * Ink width, in template px, that this run must occupy. The painter measures
   * the string with the real font and scales it, which is how the reference
   * sheet's "fit to the page" typography is reproduced on every platform.
   */
  readonly fitWidth?: number;
}

export interface RectBlock {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly stroke?: string;
  readonly lineWidth?: number;
  readonly fill?: string;
}

export interface LineBlock {
  readonly kind: 'line';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly color: string;
  readonly width: number;
}

export type LayoutBlock = TextBlock | RectBlock | LineBlock;

export interface TemplateLayout {
  readonly width: number;
  readonly height: number;
  readonly blocks: readonly LayoutBlock[];
  /** Bottom edge of the last painted element (used for hit testing). */
  readonly contentBottom: number;
  readonly boxes: { readonly report: RectBlock; readonly conclusion: RectBlock };
}

export interface TemplateLayoutOptions {
  /**
   * Heights (in template px) of the two free-text boxes. Omitted → the
   * template's own heights, which is the "as designed" page.
   */
  readonly boxHeights?: { readonly report?: number; readonly conclusion?: number };
}

/** Value shown inside the parameter table for fields the filter does not cover. */
const BLANK = '';

export function templateLayout(report: EchoReport, options: TemplateLayoutOptions = {}): TemplateLayout {
  const blocks: LayoutBlock[] = [];

  blocks.push(...headerBlocks());
  blocks.push(...patientGridBlocks(report));

  // Full-width rule under the header.
  blocks.push({
    kind: 'line',
    // Centre line → top edge of the whole-pixel band.
    x1: HEADER_RULE.x,
    y1: HEADER_RULE.y - Math.floor(HEADER_RULE.weight / 2),
    x2: HEADER_RULE.x + HEADER_RULE.width,
    y2: HEADER_RULE.y - Math.floor(HEADER_RULE.weight / 2),
    color: INK,
    width: HEADER_RULE.weight,
  });

  blocks.push(headingBlock(SECTION_HEADINGS.parameters));
  blocks.push(...parameterTableBlocks(report));

  // ------------------------------------------------------------------ report
  const reportHeight = options.boxHeights?.report ?? NARRATIVE_BOXES.report.height;
  blocks.push(headingBlock(SECTION_HEADINGS.report));
  // Rect bounds are the *outer* edge of the border, so a 3 px rule covers the
  // reference sheet's 3 px band exactly (stroke is painted inside these bounds).
  const reportBox: RectBlock = {
    kind: 'rect',
    x: NARRATIVE_BOXES.report.x,
    y: NARRATIVE_BOXES.report.y,
    width: NARRATIVE_BOXES.report.width,
    height: reportHeight,
    stroke: INK,
    lineWidth: BOX_BORDER_WEIGHT,
  };
  blocks.push(reportBox);
  blocks.push(...bodyTextBlocks(report.reportText, reportBox));

  // -------------------------------------------------------------- conclusion
  const reportBottom = reportBox.y + reportBox.height;
  const conclusionY = reportBottom + BOX_GAP;
  const conclusionHeight = options.boxHeights?.conclusion ?? NARRATIVE_BOXES.conclusion.height;

  blocks.push({ ...headingBlock(SECTION_HEADINGS.conclusion), y: sectionBaseline(conclusionY) });
  const conclusionBox: RectBlock = {
    kind: 'rect',
    x: NARRATIVE_BOXES.conclusion.x,
    y: conclusionY,
    width: NARRATIVE_BOXES.conclusion.width,
    height: conclusionHeight,
    stroke: INK,
    lineWidth: BOX_BORDER_WEIGHT,
  };
  blocks.push(conclusionBox);
  blocks.push(...bodyTextBlocks(report.conclusion, conclusionBox));

  const contentBottom = conclusionBox.y + conclusionBox.height;
  const height = Math.max(TEMPLATE_HEIGHT, contentBottom + PAGE_TAIL);

  return {
    width: TEMPLATE_WIDTH,
    height,
    blocks,
    contentBottom,
    boxes: { report: reportBox, conclusion: conclusionBox },
  };
}

/** Baseline of the "Report"/"Conclusion" heading that sits above a box at `boxY`. */
function sectionBaseline(boxY: number): number {
  const gap = NARRATIVE_BOXES.report.y - SECTION_HEADINGS.report.baseline;
  return boxY - gap;
}

// ------------------------------------------------------------------ header
function headerBlocks(): LayoutBlock[] {
  const centre = TEMPLATE_WIDTH / 2;
  const entries = [
    { line: HEADER.doctorLabel, text: CLINIC_PROFILE.doctorTitleAr },
    { line: HEADER.doctorName, text: CLINIC_PROFILE.doctorAr },
    { line: HEADER.specialty, text: CLINIC_PROFILE.specialtyAr },
    { line: HEADER.boardLine, text: CLINIC_PROFILE.boardLine },
    { line: HEADER.reportTitle, text: CLINIC_PROFILE.reportTitleEn },
  ] as const satisfies readonly { line: TextSpec; text: string }[];

  return entries.map(({ line, text }) => ({
    kind: 'text' as const,
    x: centre,
    y: line.baseline,
    text,
    size: ptToPx(line.baseSizePt),
    font: line.arabic ? ARABIC_STACK : SERIF_STACK,
    align: 'center' as const,
    weight: 'bold' as const,
    rtl: line.arabic,
    fitWidth: line.targetWidth,
  }));
}

// ------------------------------------------------------------ patient grid
/**
 * Two value tables plus four right-aligned labels.
 *
 * Arabic labels live at the *right* of the sheet, so — exactly like the source
 * document — a label sits between the left (age/date) and right (name/referrer)
 * value tables.
 */
function patientGridBlocks(report: EchoReport): LayoutBlock[] {
  const blocks: LayoutBlock[] = [];
  const { top, rowDivider, bottom, leftBox, rightBox } = PATIENT_GRID;

  for (const box of [leftBox, rightBox]) {
    blocks.push({
      kind: 'rect',
      // Grid border bands are 2 px wide and sit inside the measured extents.
      x: box.x,
      y: top,
      width: box.width,
      height: bottom - top + 1,
      stroke: INK,
      lineWidth: RULE_THIN,
    });
    blocks.push({
      kind: 'line',
      x1: box.x,
      y1: rowDivider,
      x2: box.x + box.width,
      y2: rowDivider,
      color: INK,
      width: RULE_THIN,
    });
  }

  const labelSize = ptToPx(PATIENT_GRID.labelSizePt);
  const valueSize = ptToPx(PATIENT_GRID.valueSizePt);
  const pad = PATIENT_GRID.valuePadding;

  blocks.push(
    label(PATIENT_GRID.ageLabel, labelSize),
    label(PATIENT_GRID.dateLabel, labelSize),
    label(PATIENT_GRID.nameLabel, labelSize),
    label(PATIENT_GRID.referrerLabel, labelSize),
  );

  // Age + date sit inside the narrow left table, name + referrer in the wide one.
  blocks.push(
    valueBlock(report.patient.age, leftBox.x + pad, baselineFor(top, rowDivider), valueSize),
    valueBlock(
      formatIsoDate(report.patient.studyDate),
      leftBox.x + pad,
      baselineFor(rowDivider, bottom),
      valueSize,
    ),
    valueBlock(report.patient.name, rightBox.x + pad, baselineFor(top, rowDivider), valueSize),
    valueBlock(report.patient.referredBy, rightBox.x + pad, baselineFor(rowDivider, bottom), valueSize),
  );

  return blocks;
}

function baselineFor(rowTop: number, rowBottom: number): number {
  // Optical centre: cap height sits slightly above the geometric middle.
  return Math.round((rowTop + rowBottom) / 2 + 7);
}

function label(
  spec: {
    readonly text: string;
    readonly right: number;
    readonly baseline: number;
    readonly targetWidth: number;
  },
  size: number,
): TextBlock {
  return {
    kind: 'text',
    x: spec.right,
    y: spec.baseline,
    text: spec.text,
    size,
    font: ARABIC_STACK,
    align: 'right',
    rtl: true,
    fitWidth: spec.targetWidth,
  };
}

function valueBlock(text: string, x: number, baseline: number, size: number): TextBlock {
  return {
    kind: 'text',
    x,
    y: baseline,
    text,
    size,
    font: SERIF_STACK,
    align: 'left',
    rtl: /[\u0600-\u06FF]/.test(text),
  };
}

/** `2026-03-14` → `14/03/2026`; the template uses day-first dates. */
export function formatIsoDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

// -------------------------------------------------------------- headings
function headingBlock(heading: {
  readonly text: string;
  readonly baseline: number;
  readonly x: number;
  readonly baseSizePt: number;
  readonly targetWidth: number;
}): TextBlock {
  return {
    kind: 'text',
    x: heading.x,
    y: heading.baseline,
    text: heading.text,
    size: ptToPx(heading.baseSizePt),
    font: SERIF_STACK,
    align: 'left',
    weight: 'bold',
    fitWidth: heading.targetWidth,
  };
}

// --------------------------------------------------------- parameter table
/** Field bound to each printed table cell (single source: `geometry.ts`). */
export const PARAMETER_SLOTS = PARAMETER_TABLE.layout;

function parameterTableBlocks(report: EchoReport): LayoutBlock[] {
  const blocks: LayoutBlock[] = [];
  const { x, width, columns, rows } = PARAMETER_TABLE;
  const values = new Map(report.findings.map((finding) => [finding.fieldId, finding.value]));
  const top = rows[0]!;
  const bottom = rows[rows.length - 1]!;

  // Outer frame (outer extents; rules land on the measured bands).
  blocks.push({
    kind: 'rect',
    x,
    y: top,
    width,
    height: bottom - top + 1,
    stroke: INK,
    lineWidth: PARAMETER_TABLE.borderWeight,
  });
  // Horizontal rules: the frame already draws the outer two.
  for (const y of rows.slice(1, -1)) {
    blocks.push({
      kind: 'line',
      x1: x,
      y1: y,
      x2: x + width,
      y2: y,
      color: INK,
      width: PARAMETER_TABLE.borderWeight,
    });
  }
  // Vertical rules (skip the outer frame, already drawn).
  for (const cx of columns.slice(1, -1)) {
    blocks.push({
      kind: 'line',
      x1: cx,
      y1: top,
      x2: cx,
      y2: bottom,
      color: INK,
      width: PARAMETER_TABLE.borderWeight,
    });
  }

  const labelSize = ptToPx(PARAMETER_TABLE.labelSizePt);
  const pad = PARAMETER_TABLE.labelPadding;

  PARAMETER_SLOTS.forEach((slots, rowIndex) => {
    const rowTop = rows[rowIndex]!;
    const rowBottom = rows[rowIndex + 1]!;
    const baseline = baselineFor(rowTop, rowBottom);

    slots.forEach((fieldId, columnIndex) => {
      const cellIndex = columnIndex * 2; // columns: label, value, label, value, unit
      const labelX = columns[cellIndex]! + pad;
      const valueStart = columns[cellIndex + 1]! + PARAMETER_TABLE.valueRule.startOffset;
      const valueEnd = valueStart + PARAMETER_TABLE.valueRule.width;
      const ruleY = rowTop + PARAMETER_TABLE.valueRule.baselineOffsetFromRowTop;

      if (fieldId === null) return;
      const field = fieldById(fieldId);
      if (!field) return;

      blocks.push({
        kind: 'text',
        x: labelX,
        y: baseline,
        text: printedLabel(field),
        size: labelSize,
        font: SERIF_STACK,
        align: 'left',
        weight: 'bold',
      });

      const raw = values.get(fieldId) ?? BLANK;
      const printed =
        raw === '' ? '' : `${formatValue(field, raw)}${field.id === 'pasp' ? '' : ` ${field.unit}`}`;

      if (printed === '') {
        // Blank sheet: the template prints a ruled line to write on.
        blocks.push({
          kind: 'line',
          x1: valueStart,
          y1: ruleY,
          x2: valueEnd,
          y2: ruleY,
          color: INK,
          width: RULE_THIN,
        });
        // A measured unit (PASP's mmHg) sits right-aligned at the end of the
        // write-on rule, exactly where the template prints it.
        const unit = PARAMETER_TABLE.units[fieldId] as string | undefined;
        if (unit) {
          blocks.push({
            kind: 'text',
            x: valueEnd,
            y: baseline,
            text: unit,
            size: labelSize,
            font: SERIF_STACK,
            align: 'right',
          });
        }
        return;
      }

      const printedWidth = estimateTextWidth(printed, ptToPx(13));
      if (printedWidth <= valueEnd - valueStart) {
        blocks.push({
          kind: 'text',
          x: valueStart,
          y: baseline,
          text: printed,
          size: ptToPx(13),
          font: SERIF_STACK,
          align: 'left',
        });
        const unit = PARAMETER_TABLE.units[fieldId] as string | undefined;
        if (unit) {
          blocks.push({
            kind: 'text',
            x: valueEnd,
            y: baseline,
            text: unit,
            size: labelSize,
            font: SERIF_STACK,
            align: 'right',
          });
        }
      } else {
        // Value longer than its cell: keep the rule and print the value above it
        // so nothing is clipped.
        blocks.push({
          kind: 'line',
          x1: valueStart,
          y1: ruleY,
          x2: valueEnd,
          y2: ruleY,
          color: INK,
          width: RULE_THIN,
        });
        blocks.push({
          kind: 'text',
          x: valueStart,
          y: baseline - 4,
          text: printed,
          size: ptToPx(11),
          font: SERIF_STACK,
          align: 'left',
        });
      }
    });
  });

  return blocks;
}

/** Printed table label. The template abbreviates two parameters. */
function printedLabel(field: FieldDefinition): string {
  switch (field.id) {
    case 'ivsd':
      return 'IVS';
    case 'la-diameter':
      return 'LA Dimension';
    case 'ra-dimension':
      return 'RA Dimension';
    default:
      return field.labelEn.replace(/\s*\(.*\)$/, '');
  }
}

// ----------------------------------------------------------- free-text box
const BODY_SIZE_PT = 12;
const BODY_INSET_X = 18;
const BODY_INSET_Y = 26;

function bodyTextBlocks(text: string, box: RectBlock): LayoutBlock[] {
  if (text.trim() === '') return [];
  const size = ptToPx(BODY_SIZE_PT);
  const maxWidth = box.width - BODY_INSET_X * 2;
  const lineHeight = lineHeightFor(size);
  const lines = wrapToWidth(text, maxWidth, size);

  return lines.map((line, index) => ({
    kind: 'text' as const,
    x: box.x + BODY_INSET_X,
    y: box.y + BODY_INSET_Y + index * lineHeight,
    text: line,
    size,
    font: SERIF_STACK,
    align: 'left' as const,
    rtl: /[\u0600-\u06FF]/.test(line),
  }));
}
/** How many lines of body text fit in a box of the given height. */
export function bodyCapacity(boxHeight: number): number {
  const size = ptToPx(BODY_SIZE_PT);
  return Math.max(1, Math.floor((boxHeight - BODY_INSET_Y) / lineHeightFor(size)));
}

/** Minimum box height that shows `text` completely. */
export function requiredBoxHeight(text: string, boxWidth: number): number {
  const size = ptToPx(BODY_SIZE_PT);
  const maxWidth = boxWidth - BODY_INSET_X * 2;
  const lines = wrapToWidth(text, maxWidth, size).length;
  const minimum = 90;
  return Math.max(minimum, lines * lineHeightFor(size) + BODY_INSET_Y + 8);
}

export { BODY_INSET_X, BODY_INSET_Y, BODY_SIZE_PT };
