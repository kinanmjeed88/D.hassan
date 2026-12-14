import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { CLINIC_PROFILE } from '@/core/clinic';
import { formatValue } from '@/core/panel';
import type { EchoReport } from '@/core/report';
import { fieldById } from '@/data/fields';
import {
  BOX_BORDER_WEIGHT,
  HEADER,
  HEADER_RULE,
  NARRATIVE_BOXES,
  PARAMETER_TABLE,
  PATIENT_GRID,
  SECTION_HEADINGS,
  pxToPt,
} from '@/core/template/geometry';
import { formatIsoDate, PARAMETER_SLOTS } from '@/core/template/layout';
import { printedLabel } from '@/core/template/hotspots';

/**
 * Word generator that reproduces the doctor's template.
 *
 * Conversion rule used throughout: Word measures in twips (1/1440 in), the
 * template in px at 167.6 dpi. `twips(px)` and `pxToPt(px)` keep the page
 * geometry identical to the on-screen sheet.
 */

const DPI = 167.6;
const twips = (px: number): number => Math.round((px / DPI) * 1440);

const FONT = 'Times New Roman';
const TRANSPARENT = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } as const;
const rules = (size = 2) => ({
  top: { style: BorderStyle.SINGLE, size, color: '111111' },
  bottom: { style: BorderStyle.SINGLE, size, color: '111111' },
  left: { style: BorderStyle.SINGLE, size, color: '111111' },
  right: { style: BorderStyle.SINGLE, size, color: '111111' },
});

export interface DocxOptions {
  readonly language?: 'en' | 'ar';
  /** Clinic banner printed above the identity block (optional). */
  readonly banner?: Uint8Array | null;
  /** Box heights chosen by the clinician (template px). */
  readonly boxHeights?: { readonly report?: number; readonly conclusion?: number };
}

/** Builds the `docx` document description for a report. */
export function buildReportDocx(report: EchoReport, options: DocxOptions = {}): Document {
  const reportHeight = options.boxHeights?.report ?? NARRATIVE_BOXES.report.height;
  const conclusionHeight = options.boxHeights?.conclusion ?? NARRATIVE_BOXES.conclusion.height;

  return new Document({
    creator: `${CLINIC_PROFILE.doctorTitleAr} ${CLINIC_PROFILE.doctorAr}`,
    title: `${CLINIC_PROFILE.reportTitleEn} — ${report.patient.name}`,
    description: `${CLINIC_PROFILE.reportTitleEn} ${report.patient.studyDate}`,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 24, color: '111111' },
          paragraph: { spacing: { before: 0, after: 0, line: 240 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            // A4, margins mirroring the reference sheet's 12.7 mm border.
            size: { width: 11906, height: 16838 },
            margin: { top: 720, right: 720, bottom: 720, left: 720, header: 360, footer: 360 },
          },
        },
        children: buildBody(report, options, reportHeight, conclusionHeight),
      },
    ],
  });
}

/** `2026-03-14` → `14/03/2026` (kept as a named export for callers/tests). */
export const formatDisplayDate = formatIsoDate;

export async function packReportDocx(report: EchoReport, options: DocxOptions = {}): Promise<Uint8Array> {
  const buffer = await Packer.toBuffer(buildReportDocx(report, options));
  return new Uint8Array(buffer);
}

type Child = Paragraph | Table;

function buildBody(
  report: EchoReport,
  options: DocxOptions,
  reportHeight: number,
  conclusionHeight: number,
): Child[] {
  const children: Child[] = [];

  if (options.banner && options.banner.byteLength > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        children: [
          new ImageRun({
            data: options.banner,
            type: 'png',
            // Full text width (≈6.27 in) keeps the banner crisp at 300 dpi.
            transformation: { width: 601, height: 135 },
          }),
        ],
      }),
    );
  }

  children.push(...identityParagraphs());
  children.push(patientGrid(report));
  children.push(headerRule());
  children.push(heading(SECTION_HEADINGS.parameters.text));

  children.push(parameterTable(report));
  children.push(heading(SECTION_HEADINGS.report.text));
  children.push(narrativeBox(report.reportText, reportHeight));
  children.push(heading(SECTION_HEADINGS.conclusion.text));
  children.push(narrativeBox(report.conclusion, conclusionHeight));

  return children;
}

// ------------------------------------------------------------------ header
function identityParagraphs(): Paragraph[] {
  const centre = (spec: { text: string; baseSizePt: number; arabic: boolean }, fallbackPt: number) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: spec.text,
          bold: true,
          font: FONT,
          size: Math.round((spec.baseSizePt || fallbackPt) * 2),
          rightToLeft: spec.arabic,
        }),
      ],
    });

  return [
    centre(HEADER.doctorLabel, 10),
    centre(HEADER.doctorName, 17),
    centre(HEADER.specialty, 11),
    centre(HEADER.boardLine, 10),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 120 },
      children: [new TextRun({ text: HEADER.reportTitle.text, bold: true, font: FONT, size: 34 })],
    }),
  ];
}

/**
 * Two 2 × 2 value tables with right-aligned Arabic labels between them,
 * exactly as in the source document.
 */
function patientGrid(report: EchoReport): Table {
  const labelCell = (text: string): TableCell =>
    new TableCell({
      width: { size: twips(120), type: WidthType.DXA },
      borders: { top: TRANSPARENT, bottom: TRANSPARENT, left: TRANSPARENT, right: TRANSPARENT },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({
              text,
              bold: true,
              font: FONT,
              size: Math.round(PATIENT_GRID.labelSizePt * 2),
              rightToLeft: true,
            }),
          ],
        }),
      ],
    });

  const valueCell = (text: string, widthPx: number): TableCell =>
    new TableCell({
      width: { size: twips(widthPx), type: WidthType.DXA },
      borders: rules(6),
      margins: { top: 90, bottom: 90, left: 110, right: 110 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          children: [
            new TextRun({
              text: text === '' ? ' ' : text,
              font: FONT,
              size: Math.round(PATIENT_GRID.valueSizePt * 2),
              rightToLeft: /[\u0600-\u06FF]/.test(text),
            }),
          ],
        }),
      ],
    });

  const row = (cells: TableCell[]) =>
    new TableRow({
      height: { value: twips((PATIENT_GRID.bottom - PATIENT_GRID.top) / 2), rule: 'atLeast' },
      children: cells,
    });

  return new Table({
    width: {
      size: twips(PATIENT_GRID.leftBox.width + PATIENT_GRID.rightBox.width + 260),
      type: WidthType.DXA,
    },
    columnWidths: [
      twips(PATIENT_GRID.leftBox.width),
      twips(120),
      twips(PATIENT_GRID.rightBox.width),
      twips(140),
    ],
    layout: TableLayoutType.FIXED,
    borders: { ...TRANSPARENT, insideHorizontal: TRANSPARENT, insideVertical: TRANSPARENT },
    rows: [
      row([
        valueCell(report.patient.age, PATIENT_GRID.leftBox.width),
        labelCell(PATIENT_GRID.ageLabel.text),
        valueCell(report.patient.name, PATIENT_GRID.rightBox.width),
        labelCell(PATIENT_GRID.nameLabel.text),
      ]),
      row([
        valueCell(formatIsoDate(report.patient.studyDate), PATIENT_GRID.leftBox.width),
        labelCell(PATIENT_GRID.dateLabel.text),
        valueCell(report.patient.referredBy, PATIENT_GRID.rightBox.width),
        labelCell(PATIENT_GRID.referrerLabel.text),
      ]),
    ],
  });
}

/** Rule under the header block, drawn as a bottom border on an empty paragraph. */
function headerRule(): Paragraph {
  return new Paragraph({
    spacing: { before: 240, after: 160 },
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: Math.round((HEADER_RULE.weight / DPI) * 72 * 2),
        color: '111111',
        space: 1,
      },
    },
    children: [new TextRun({ text: '', size: 2 })],
  });
}

function heading(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 120, after: 60 },
    children: [
      new TextRun({
        text,
        bold: true,
        font: FONT,
        size: Math.round(pxToPt(SECTION_HEADINGS.parameters.baseSizePt * (96 / 72)) * 2),
      }),
    ],
  });
}

// ---------------------------------------------------------- parameter table
function parameterTable(report: EchoReport): Table {
  const values = new Map(report.findings.map((finding) => [finding.fieldId, finding.value]));
  const columns = PARAMETER_TABLE.columns;
  const columnWidths: number[] = columns.slice(1).map((right, index) => twips(right - columns[index]!));

  const labelCell = (text: string) =>
    new TableCell({
      width: { size: columnWidths[0]!, type: WidthType.DXA },
      borders: rules(PARAMETER_TABLE.borderWeight),
      margins: { top: 70, bottom: 70, left: 110, right: 70 },
      verticalAlign: VerticalAlign.CENTER,
      children: [new Paragraph({ children: [new TextRun({ text, bold: true, font: FONT, size: 22 })] })],
    });

  const unitFor = (fieldId: string): string | undefined =>
    PARAMETER_TABLE.units[fieldId] as string | undefined;

  const valueCell = (cellIndex: number, fieldId: string | null) => {
    const width = columnWidths[cellIndex] ?? columnWidths[1]!;
    if (fieldId === null) {
      return new TableCell({
        width: { size: width, type: WidthType.DXA },
        borders: rules(PARAMETER_TABLE.borderWeight),
        children: [new Paragraph({ children: [new TextRun({ text: '', size: 22 })] })],
      });
    }

    const field = fieldById(fieldId);
    const raw = values.get(fieldId) ?? '';
    const unit = unitFor(fieldId);

    if (field && raw !== '') {
      // "58 %", "50 mm" … and "28 mmHg" for PASP: same text as the screen.
      const printed = unit
        ? `${formatValue(field, raw)} ${unit}`
        : `${formatValue(field, raw)} ${field.unit}`;
      return new TableCell({
        width: { size: width, type: WidthType.DXA },
        borders: rules(PARAMETER_TABLE.borderWeight),
        margins: { top: 70, bottom: 70, left: 110, right: 70 },
        verticalAlign: VerticalAlign.CENTER,
        children: [new Paragraph({ children: [new TextRun({ text: printed, font: FONT, size: 24 })] })],
      });
    }

    // Blank sheet: the ruled write-on line, plus the cell's unit at the far end
    // (the reference prints "mmHg" there for PASP).
    const runs: TextRun[] = [new TextRun({ text: '\u00A0', font: FONT, size: 22, underline: {} })];
    if (unit) runs.push(new TextRun({ text: `\u00A0${unit}`, font: FONT, size: 22 }));

    return new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: rules(PARAMETER_TABLE.borderWeight),
      margins: { top: 70, bottom: 70, left: 110, right: 70 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          children: runs,
          alignment: unit ? AlignmentType.RIGHT : AlignmentType.LEFT,
        }),
      ],
    });
  };

  const rows = PARAMETER_SLOTS.map(
    ([left, right]: readonly [string | null, string | null]) =>
      new TableRow({
        height: {
          value: twips(PARAMETER_TABLE.rows[1]! - PARAMETER_TABLE.rows[0]!),
          rule: 'atLeast',
        },
        children: [
          labelCell(left ? labelFor(left) : ''),
          valueCell(1, left),
          labelCell(right ? labelFor(right) : ''),
          valueCell(3, right),
        ],
      }),
  );

  return new Table({
    width: { size: twips(PARAMETER_TABLE.width), type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    rows,
  });
}

/** Printed label for a field id (single source: the renderer). */
const labelFor = printedLabel;

// ------------------------------------------------------------- free text
/**
 * A single bordered cell holding the narrative. `height` comes from the
 * clinician's resize choice, so the printed boxes match the on-screen sheet.
 */
function narrativeBox(text: string, heightPx: number): Table {
  const paragraphs =
    text.trim() === ''
      ? [new Paragraph({ children: [new TextRun({ text: '', size: 24 })] })]
      : text.split(/\r?\n/).map(
          (line) =>
            new Paragraph({
              spacing: { after: 40 },
              children: [
                new TextRun({
                  text: line,
                  font: FONT,
                  size: 24,
                  rightToLeft: /[\u0600-\u06FF]/.test(line),
                }),
              ],
            }),
        );

  return new Table({
    width: { size: twips(NARRATIVE_BOXES.report.width), type: WidthType.DXA },
    columnWidths: [twips(NARRATIVE_BOXES.report.width)],
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        height: { value: twips(heightPx), rule: 'atLeast' },
        children: [
          new TableCell({
            borders: {
              top: {
                style: BorderStyle.SINGLE,
                size: Math.round((BOX_BORDER_WEIGHT / DPI) * 72 * 2),
                color: '111111',
              },
              bottom: {
                style: BorderStyle.SINGLE,
                size: Math.round((BOX_BORDER_WEIGHT / DPI) * 72 * 2),
                color: '111111',
              },
              left: {
                style: BorderStyle.SINGLE,
                size: Math.round((BOX_BORDER_WEIGHT / DPI) * 72 * 2),
                color: '111111',
              },
              right: {
                style: BorderStyle.SINGLE,
                size: Math.round((BOX_BORDER_WEIGHT / DPI) * 72 * 2),
                color: '111111',
              },
            },
            margins: { top: 200, bottom: 200, left: 220, right: 220 },
            children: paragraphs,
          }),
        ],
      }),
    ],
  });
}
