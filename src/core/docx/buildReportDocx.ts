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
import { DEFAULT_CLINIC_PROFILE, clinicLogoBytes, type ClinicLogo, type ClinicProfile } from '@/core/clinic';
import { startsArabic } from '@/core/render/textMetrics';
import { valueWithUnit } from '@/core/panel';
import type { EchoReport } from '@/core/report';
import { fieldById } from '@/data/fields';
import {
  BOX_BORDER_WEIGHT,
  fitBoxesToPage,
  FOOTER,
  FOOTER_SIGNATURE_GAP,
  HEADER,
  HEADER_RULE,
  NARRATIVE_BOXES,
  PARAMETER_TABLE,
  ENTRY_SIZE_PT,
  PATIENT_GRID,
  SECTION_HEADINGS,
  stampBox,
  STAMP_LABEL,
  HEADING_SIZE_PT,
} from '@/core/template/geometry';
import { ageDateBox, fitPriority, formatIsoDate, PARAMETER_SLOTS } from '@/core/template/layout';
import { printedLabel } from '@/core/template/hotspots';

/**
 * Word generator that reproduces the doctor's template.
 *
 * Conversion rule used throughout: Word measures in twips (1/1440 in), the
 * template in px at 167.6 dpi. `twips(px)` and half-point sizes keep the page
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
  /** Doctor / clinic identity block; omitted → the signed template's wording. */
  readonly clinic?: ClinicProfile;
}

/** Printed size of the logo inside the header band, in Word points. */
const LOGO_BOX_PX = { width: 300, height: 100 } as const;

/** Builds the `docx` document description for a report. */
export function buildReportDocx(report: EchoReport, options: DocxOptions = {}): Document {
  // A4 minimum row heights; Word may paginate longer clinical narratives.
  const requested = {
    report: options.boxHeights?.report ?? NARRATIVE_BOXES.report.height,
    conclusion: options.boxHeights?.conclusion ?? NARRATIVE_BOXES.conclusion.height,
  };
  const fitted = fitBoxesToPage(requested, fitPriority(requested));
  const reportHeight = fitted.report;
  const conclusionHeight = fitted.conclusion;
  return new Document({
    creator: `${clinicProfile(options).doctorTitle} ${clinicProfile(options).doctorName}`,
    title: `${clinicProfile(options).reportTitle} — ${report.patient.name}`,
    description: `${clinicProfile(options).reportTitle} ${report.patient.studyDate}`,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: ENTRY_SIZE_PT * 2, color: '111111' },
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
  const buffer = await Packer.toArrayBuffer(buildReportDocx(report, options));
  return new Uint8Array(buffer);
}

type Child = Paragraph | Table;

/** Identity block to print: the clinician's profile, or the signed template. */
const clinicProfile = (options: DocxOptions): ClinicProfile => options.clinic ?? DEFAULT_CLINIC_PROFILE;

function buildBody(
  report: EchoReport,
  options: DocxOptions,
  reportHeight: number,
  conclusionHeight: number,
): Child[] {
  const children: Child[] = [];
  const clinic = clinicProfile(options);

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

  children.push(...logoParagraphs(clinic.logo));
  children.push(...identityParagraphs(clinic));
  children.push(patientGrid(report));
  children.push(headerRule());
  children.push(heading(SECTION_HEADINGS.parameters.text));

  children.push(parameterTable(report));
  children.push(heading(SECTION_HEADINGS.report.text));
  children.push(narrativeBox(report.reportText, reportHeight));
  children.push(heading(SECTION_HEADINGS.conclusion.text));
  children.push(narrativeBox(report.conclusion, conclusionHeight));
  children.push(...signatureBand(clinic));

  return children;
}

/**
 * Signature band at the foot of the page: a rule, the doctor's name and an
 * empty framed box for the stamp.
 *
 * The layout mirrors the canvas: the stamp frame is `FOOTER.stamp` wide on the
 * right, and the name is right-aligned in the space left of it.
 */
function signatureBand(clinic: ClinicProfile): Child[] {
  const { nameSizePt, stampLabelSizePt, ruleWeight } = FOOTER;
  const frame = stampBox();
  const nameWidthPx = frame.x - FOOTER_SIGNATURE_GAP - NARRATIVE_BOXES.conclusion.x;
  const signature = `${clinic.doctorTitle} ${clinic.doctorName}`.trim();
  const border = {
    style: BorderStyle.SINGLE,
    size: Math.max(2, Math.round((FOOTER.stamp.weight / DPI) * 72 * 2)),
    color: '111111',
  };

  return [
    // Separating rule: a one-row table with only its top border visible keeps
    // the exact width of the narrative boxes.
    new Table({
      width: { size: twips(NARRATIVE_BOXES.conclusion.width), type: WidthType.DXA },
      columnWidths: [twips(NARRATIVE_BOXES.conclusion.width)],
      alignment: AlignmentType.CENTER,
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          height: { value: twips(Math.max(ruleWeight * 2, 8)), rule: 'exact' },
          children: [
            new TableCell({
              borders: {
                top: { ...border, size: Math.max(1, Math.round((ruleWeight / DPI) * 72 * 2)) },
                bottom: TRANSPARENT,
                left: TRANSPARENT,
                right: TRANSPARENT,
              },
              children: [new Paragraph({ children: [new TextRun({ text: '', size: 2 })] })],
            }),
          ],
        }),
      ],
    }),

    new Table({
      width: { size: twips(NARRATIVE_BOXES.conclusion.width), type: WidthType.DXA },
      columnWidths: [twips(nameWidthPx), twips(frame.width)],
      alignment: AlignmentType.CENTER,
      layout: TableLayoutType.FIXED,
      borders: {
        top: TRANSPARENT,
        bottom: TRANSPARENT,
        left: TRANSPARENT,
        right: TRANSPARENT,
        insideHorizontal: TRANSPARENT,
        insideVertical: TRANSPARENT,
      },
      rows: [
        new TableRow({
          height: { value: twips(frame.height), rule: 'atLeast' },
          children: [
            // Doctor's name, vertically centred against the stamp box.
            new TableCell({
              borders: {
                top: TRANSPARENT,
                bottom: TRANSPARENT,
                left: TRANSPARENT,
                right: TRANSPARENT,
              },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 0, bottom: 0, left: 0, right: 120 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: signature,
                      font: FONT,
                      size: Math.round(nameSizePt * 2),
                      rightToLeft: /[\u0600-\u06FF]/.test(signature),
                    }),
                  ],
                }),
              ],
            }),
            // The stamp frame is intentionally empty: it is stamped by hand.
            new TableCell({
              borders: { top: border, bottom: border, left: border, right: border },
              verticalAlign: VerticalAlign.BOTTOM,
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: STAMP_LABEL,
                      font: FONT,
                      size: Math.round(stampLabelSizePt * 2),
                      color: '888888',
                      rightToLeft: true,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  ];
}

// ------------------------------------------------------------------ header
/**
 * Optional logo, centred above the identity block.
 *
 * `ImageRun` needs the real pixel size; the transformation keeps the source
 * aspect ratio inside the band reserved on the printed sheet (300 × 100 px at
 * 167.6 dpi ≈ 129 × 43 pt) so Word and the canvas agree.
 */
function logoParagraphs(logo: ClinicLogo | null): Paragraph[] {
  if (!logo) return [];
  const ratio = Math.min(1, LOGO_BOX_PX.width / logo.width, LOGO_BOX_PX.height / logo.height);
  const width = Math.max(8, Math.round(logo.width * ratio));
  const height = Math.max(8, Math.round(logo.height * ratio));
  try {
    return [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new ImageRun({
            data: clinicLogoBytes(logo),
            type: logo.mimeType === 'image/png' ? 'png' : 'jpg',
            transformation: { width, height },
          }),
        ],
      }),
    ];
  } catch {
    // A logo that Word cannot embed must never cost the clinician the report:
    // the text header is printed instead.
    return [];
  }
}

function identityParagraphs(clinic: ClinicProfile): Paragraph[] {
  const centre = (spec: { text: string; baseSizePt: number; arabic: boolean }) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: spec.text,
          bold: true,
          font: FONT,
          size: spec.baseSizePt * 2,
          rightToLeft: spec.arabic,
        }),
      ],
    });

  return [
    centre({ ...HEADER.doctorLabel, text: clinic.doctorTitle }),
    centre({ ...HEADER.doctorName, text: clinic.doctorName }),
    centre({ ...HEADER.specialty, text: clinic.specialty }),
    centre({ ...HEADER.boardLine, text: clinic.boardLine }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 120 },
      children: [
        new TextRun({
          text: clinic.reportTitle,
          bold: true,
          font: FONT,
          size: HEADER.reportTitle.baseSizePt * 2,
        }),
      ],
    }),
  ];
}

/**
 * Two 2 × 2 value tables with right-aligned Arabic labels between them,
 * exactly as in the source document.
 */
function patientGrid(report: EchoReport): Table {
  const { width: dateWidth } = ageDateBox(report.patient.studyDate);
  const shortLabel = 120;
  const longLabel = 240;
  const labelCell = (text: string, width: number): TableCell =>
    new TableCell({
      width: { size: twips(width), type: WidthType.DXA },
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

  const valueCell = (text: string, widthPx: number, forceRight = false): TableCell =>
    new TableCell({
      width: { size: twips(widthPx), type: WidthType.DXA },
      borders: rules(6),
      margins: { top: 90, bottom: 90, left: 110, right: 110 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          // docx mirrors LEFT to RIGHT automatically in bidirectional paragraphs.
          bidirectional: startsArabic(text),
          alignment: forceRight && !startsArabic(text) ? AlignmentType.RIGHT : AlignmentType.LEFT,
          children: [
            new TextRun({
              text: text === '' ? ' ' : text,
              font: FONT,
              size: Math.round(PATIENT_GRID.valueSizePt * 2),
              rightToLeft: startsArabic(text),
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
      size: twips(dateWidth + PATIENT_GRID.rightBox.width + shortLabel + longLabel),
      type: WidthType.DXA,
    },
    columnWidths: [twips(dateWidth), twips(shortLabel), twips(PATIENT_GRID.rightBox.width), twips(longLabel)],
    alignment: AlignmentType.CENTER,
    layout: TableLayoutType.FIXED,
    borders: { ...TRANSPARENT, insideHorizontal: TRANSPARENT, insideVertical: TRANSPARENT },
    rows: [
      row([
        valueCell(report.patient.age, dateWidth, true),
        labelCell(PATIENT_GRID.ageLabel.text, shortLabel),
        valueCell(report.patient.name, PATIENT_GRID.rightBox.width),
        labelCell(PATIENT_GRID.nameLabel.text, longLabel),
      ]),
      row([
        valueCell(formatIsoDate(report.patient.studyDate), dateWidth),
        labelCell(PATIENT_GRID.dateLabel.text, shortLabel),
        valueCell(report.patient.referredBy, PATIENT_GRID.rightBox.width),
        labelCell(PATIENT_GRID.referrerLabel.text, longLabel),
      ]),
    ],
  });
}

/** Rule under the header block, drawn as a bottom border on an empty paragraph. */
function headerRule(): Paragraph {
  return new Paragraph({
    spacing: { before: 60, after: 60, line: 40 },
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
    keepNext: true,
    spacing: { before: 120, after: 60 },
    children: [
      new TextRun({
        text,
        bold: true,
        font: FONT,
        size: HEADING_SIZE_PT * 2,
      }),
    ],
  });
}

// ---------------------------------------------------------- parameter table
function parameterTable(report: EchoReport): Table {
  const values = new Map(report.findings.map((finding) => [finding.fieldId, finding.value]));
  const columns = PARAMETER_TABLE.columns;
  const columnWidths: number[] = columns.slice(1).map((right, index) => twips(right - columns[index]!));

  const labelCell = (text: string, index: number) =>
    new TableCell({
      width: { size: columnWidths[index]!, type: WidthType.DXA },
      borders: rules(PARAMETER_TABLE.borderWeight),
      margins: { top: 70, bottom: 70, left: 110, right: 70 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({ children: [new TextRun({ text, bold: true, font: FONT, size: ENTRY_SIZE_PT * 2 })] }),
      ],
    });

  const valueCell = (cellIndex: number, fieldId: string | null) => {
    const width = columnWidths[cellIndex] ?? columnWidths[1]!;
    const field = fieldId ? fieldById(fieldId) : undefined;
    const raw = fieldId ? (values.get(fieldId) ?? '') : '';

    // Blank cell = an unmeasured parameter. Nothing is printed inside it: no
    // ruled write-on line and no unit placeholder (the printed unit only makes
    // sense next to a number).
    if (!field || raw.trim() === '') {
      return new TableCell({
        width: { size: width, type: WidthType.DXA },
        borders: rules(PARAMETER_TABLE.borderWeight),
        margins: { top: 70, bottom: 70, left: 110, right: 70 },
        verticalAlign: VerticalAlign.CENTER,
        children: [new Paragraph({ children: [new TextRun({ text: '', size: ENTRY_SIZE_PT * 2 })] })],
      });
    }

    const printed = valueWithUnit(field, raw);
    return new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: rules(PARAMETER_TABLE.borderWeight),
      margins: { top: 70, bottom: 70, left: 110, right: 110 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          bidirectional: startsArabic(printed),
          alignment: AlignmentType.LEFT,
          children: [new TextRun({ text: printed, font: FONT, size: ENTRY_SIZE_PT * 2 })],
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
          labelCell(left ? labelFor(left) : '', 0),
          valueCell(1, left),
          labelCell(right ? labelFor(right) : '', 2),
          valueCell(3, right),
        ],
      }),
  );

  return new Table({
    width: { size: twips(PARAMETER_TABLE.width), type: WidthType.DXA },
    columnWidths,
    alignment: AlignmentType.CENTER,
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
      ? [new Paragraph({ children: [new TextRun({ text: '', size: ENTRY_SIZE_PT * 2 })] })]
      : text.split(/\r?\n/).map(
          (line) =>
            new Paragraph({
              bidirectional: startsArabic(line),
              alignment: AlignmentType.LEFT,
              spacing: { before: 0, after: 0, line: 264 },
              children: [
                new TextRun({
                  text: line,
                  font: FONT,
                  size: ENTRY_SIZE_PT * 2,
                  rightToLeft: startsArabic(line),
                }),
              ],
            }),
        );

  return new Table({
    width: { size: twips(NARRATIVE_BOXES.report.width), type: WidthType.DXA },
    columnWidths: [twips(NARRATIVE_BOXES.report.width)],
    alignment: AlignmentType.CENTER,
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
