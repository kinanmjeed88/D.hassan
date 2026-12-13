import { formatValue, summaryFields } from '@/core/panel';
import type { EchoReport } from '@/core/report';
import { assessSeverity } from '@/core/severity';
import { CLINIC_PROFILE } from '@/core/clinic';

/**
 * Resolution-independent description of the printable report.
 *
 * The layout is computed once and painted by any canvas implementation
 * (`OffscreenCanvas`, DOM canvas, node-canvas in tests). Keeping geometry out of
 * the painter is what makes the export unit-testable and lets the same code
 * drive both the on-screen preview and the high-DPI export.
 */
export interface TextBlock {
  readonly kind: 'text';
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly weight: 'normal' | 'bold';
  readonly color: string;
  readonly align: 'left' | 'right' | 'center';
  readonly font?: string;
}

export interface RectBlock {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fill?: string;
  readonly stroke?: string;
  readonly lineWidth?: number;
  readonly radius?: number;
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

export interface ReportLayout {
  readonly width: number;
  readonly height: number;
  readonly blocks: readonly LayoutBlock[];
}

/** A4 at 96 CSS px/inch. Export multiplies this by the requested scale. */
export const PAGE_WIDTH = 794;
const MARGIN = 56;
const CONTENT = PAGE_WIDTH - MARGIN * 2;
const INK = '#0f172a';
const MUTED = '#64748b';
const ACCENT = '#0f766e';
const RULE = '#cbd5e1';
const ABNORMAL = '#b91c1c';
const ARABIC_FONT = '"Noto Naskh Arabic", "Segoe UI", "Arial", sans-serif';
const LATIN_FONT = 'Arial, Helvetica, sans-serif';

export interface LayoutOptions {
  readonly language?: 'en' | 'ar';
  /** Height reserved for the bitmap header when the banner image is painted. */
  readonly headerHeight?: number;
}

/**
 * Lays out the report as a single tall page. Block fields are wrapped by the
 * painter using measured text width, so the layout only decides *what* text goes
 * where, never how many pixels a glyph occupies.
 */
export function computeReportLayout(report: EchoReport, options: LayoutOptions = {}): ReportLayout {
  const blocks: LayoutBlock[] = [];
  const language = options.language ?? 'en';
  let y = MARGIN;

  const headerHeight = options.headerHeight ?? 0;
  if (headerHeight > 0) y += headerHeight + 24;

  y = paintTitleBlock(blocks, report, y, language);
  y = paintPatientGrid(blocks, report, y);
  y = paintSummary(blocks, report, y, language);
  y = paintNarrative(blocks, report.reportText, language === 'ar' ? 'التقرير' : 'REPORT', y, language);
  y = paintNarrative(blocks, report.conclusion, language === 'ar' ? 'الاستنتاج' : 'CONCLUSION', y, language);
  y = paintSignature(blocks, y);

  return { width: PAGE_WIDTH, height: Math.ceil(y + MARGIN), blocks };
}

function text(
  blocks: LayoutBlock[],
  value: string,
  x: number,
  y: number,
  size: number,
  options: Partial<Omit<TextBlock, 'kind' | 'text' | 'x' | 'y' | 'size'>> = {},
): void {
  blocks.push({
    kind: 'text',
    text: value,
    x,
    y,
    size,
    weight: options.weight ?? 'normal',
    color: options.color ?? INK,
    align: options.align ?? 'left',
    font: options.font,
  });
}

function paintTitleBlock(
  blocks: LayoutBlock[],
  report: EchoReport,
  startY: number,
  language: 'en' | 'ar',
): number {
  let y = startY;
  if (language === 'ar') {
    text(blocks, `${CLINIC_PROFILE.doctorTitleAr} ${CLINIC_PROFILE.doctorAr}`, PAGE_WIDTH / 2, y + 18, 22, {
      weight: 'bold',
      align: 'center',
      font: ARABIC_FONT,
    });
    y += 26;
    text(blocks, CLINIC_PROFILE.specialtyAr, PAGE_WIDTH / 2, y + 14, 12, {
      align: 'center',
      color: MUTED,
      font: ARABIC_FONT,
    });
    y += 22;
  } else {
    text(blocks, CLINIC_PROFILE.reportTitleEn.toUpperCase(), PAGE_WIDTH / 2, y + 16, 13, {
      weight: 'bold',
      align: 'center',
      color: ACCENT,
    });
    y += 22;
    text(blocks, `Dr. ${CLINIC_PROFILE.doctorAr}`, PAGE_WIDTH / 2, y + 22, 26, {
      weight: 'bold',
      align: 'center',
      font: ARABIC_FONT,
    });
    y += 30;
    text(blocks, CLINIC_PROFILE.boardLine, PAGE_WIDTH / 2, y + 12, 11, { align: 'center', color: MUTED });
    y += 18;
  }
  blocks.push({
    kind: 'line',
    x1: MARGIN,
    y1: y + 8,
    x2: PAGE_WIDTH - MARGIN,
    y2: y + 8,
    color: ACCENT,
    width: 3,
  });
  return y + 26;
}

function paintPatientGrid(blocks: LayoutBlock[], report: EchoReport, startY: number): number {
  const rows: [string, string, string, string][] = [
    ['Patient', report.patient.name, 'Age', report.patient.age],
    ['Referred by', report.patient.referredBy, 'Date', formatDate(report.patient.studyDate)],
  ];
  if (report.patient.fileNumber.trim() !== '') {
    rows.push(['File no.', report.patient.fileNumber, '', '']);
  }

  const rowHeight = 34;
  let y = startY;
  for (const [labelA, valueA, labelB, valueB] of rows) {
    blocks.push({
      kind: 'rect',
      x: MARGIN,
      y,
      width: CONTENT,
      height: rowHeight,
      stroke: RULE,
      lineWidth: 1,
    });
    text(blocks, labelA.toUpperCase(), MARGIN + 10, y + 21, 9, { color: MUTED, weight: 'bold' });
    text(blocks, valueA, MARGIN + 110, y + 22, 13, { weight: 'bold' });
    if (labelB !== '') {
      blocks.push({
        kind: 'line',
        x1: MARGIN + CONTENT / 2,
        y1: y,
        x2: MARGIN + CONTENT / 2,
        y2: y + rowHeight,
        color: RULE,
        width: 1,
      });
      text(blocks, labelB.toUpperCase(), MARGIN + CONTENT / 2 + 10, y + 21, 9, {
        color: MUTED,
        weight: 'bold',
      });
      text(blocks, valueB, MARGIN + CONTENT / 2 + 90, y + 22, 13, { weight: 'bold' });
    }
    y += rowHeight;
  }
  return y + 18;
}

function paintSummary(
  blocks: LayoutBlock[],
  report: EchoReport,
  startY: number,
  language: 'en' | 'ar',
): number {
  const y = sectionHeading(blocks, language === 'ar' ? 'قيم القياسات' : 'PARAMETER VALUES', startY);

  const fields = summaryFields(report.filterId);
  const values = new Map(report.findings.map((finding) => [finding.fieldId, finding.value]));
  const columns = 2;
  const cellWidth = CONTENT / columns;
  const cellHeight = 42;

  fields.forEach((field, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = MARGIN + column * cellWidth;
    const cellY = y + row * cellHeight;
    blocks.push({
      kind: 'rect',
      x,
      y: cellY,
      width: cellWidth,
      height: cellHeight,
      stroke: RULE,
      lineWidth: 1,
    });

    const rawValue = values.get(field.id) ?? '';
    const severity = assessSeverity(field, rawValue);
    const abnormal = severity !== null && severity.severity !== 'normal';
    const label = language === 'ar' ? field.labelAr : field.labelEn;
    const display = rawValue === '' ? '—' : `${formatValue(field, rawValue)} ${field.unit}`;

    text(blocks, truncate(label, 30), x + 10, cellY + 17, 9, { color: MUTED });
    text(blocks, display, x + 10, cellY + 33, 13, {
      weight: 'bold',
      color: abnormal ? ABNORMAL : INK,
      font: language === 'ar' ? ARABIC_FONT : LATIN_FONT,
    });
    if (abnormal && severity) {
      text(blocks, severity.labelEn.toUpperCase(), x + cellWidth - 10, cellY + 17, 8, {
        color: ABNORMAL,
        align: 'right',
        weight: 'bold',
      });
    }
  });

  const rows = Math.ceil(fields.length / columns);
  return y + rows * cellHeight + 20;
}

function paintNarrative(
  blocks: LayoutBlock[],
  content: string,
  heading: string,
  startY: number,
  language: 'en' | 'ar',
): number {
  const y = sectionHeading(blocks, heading, startY);
  const paragraphs = content.trim() === '' ? ['—'] : content.split(/\r?\n/);
  const maxChars = language === 'ar' ? 62 : 96;
  const lineHeight = 18;
  const padding = 12;

  // Wrap first, then size the box from the real number of rendered lines — no
  // post-hoc mutation of already-emitted blocks.
  const renderedLines = paragraphs.flatMap((paragraph) => wrapText(paragraph, maxChars));
  const height = renderedLines.length * lineHeight + padding * 2;

  blocks.push({ kind: 'rect', x: MARGIN, y, width: CONTENT, height, stroke: RULE, lineWidth: 1 });
  renderedLines.forEach((line, index) => {
    text(
      blocks,
      line,
      language === 'ar' ? PAGE_WIDTH - MARGIN - padding : MARGIN + padding,
      y + padding + 5 + index * lineHeight,
      11,
      {
        align: language === 'ar' ? 'right' : 'left',
        font: language === 'ar' ? ARABIC_FONT : LATIN_FONT,
      },
    );
  });
  return y + height + 20;
}

function paintSignature(blocks: LayoutBlock[], startY: number): number {
  const firstLine = startY + 24;
  const secondLine = firstLine + 24;
  text(
    blocks,
    `${CLINIC_PROFILE.doctorTitleAr} ${CLINIC_PROFILE.doctorAr}`,
    PAGE_WIDTH - MARGIN,
    firstLine + 18,
    16,
    {
      weight: 'bold',
      align: 'right',
      font: ARABIC_FONT,
    },
  );
  text(blocks, CLINIC_PROFILE.specialtyAr, PAGE_WIDTH - MARGIN, secondLine + 14, 10, {
    align: 'right',
    color: MUTED,
    font: ARABIC_FONT,
  });
  return secondLine + 20;
}

function sectionHeading(blocks: LayoutBlock[], heading: string, y: number): number {
  text(blocks, heading, MARGIN, y + 12, 11, { weight: 'bold', color: ACCENT });
  blocks.push({
    kind: 'line',
    x1: MARGIN,
    y1: y + 18,
    x2: PAGE_WIDTH - MARGIN,
    y2: y + 18,
    color: RULE,
    width: 1,
  });
  return y + 28;
}

export function formatDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : isoDate;
}

/** Character-budget wrapping — deterministic, so snapshots never drift. */
export function wrapText(value: string, maxChars: number): string[] {
  if (value === '') return [''];
  const words = value.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current === '') {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines;
}

export function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
