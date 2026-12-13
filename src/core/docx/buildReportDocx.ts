import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type IBorderOptions,
} from 'docx';
import { CLINIC_PROFILE } from '@/core/clinic';
import { formatValue, summaryFields } from '@/core/panel';
import type { EchoReport } from '@/core/report';
import { assessSeverity } from '@/core/severity';
import type { FieldDefinition } from '@/core/types';

/** A4 width in DXA minus the page margins of the original template. */
const CONTENT_WIDTH = 9376;
const FONT = 'Arial';
const INK = '0F172A';
const ACCENT = '0F766E';
const RULE = 'CBD5E1';
const MUTED = '475569';

const thinBorder: IBorderOptions = { style: BorderStyle.SINGLE, size: 4, color: RULE };

export interface DocxBuildOptions {
  /** Clinic banner (PNG). When omitted the header is rendered as text only. */
  readonly banner?: Uint8Array | null;
  /** Locale of section headings. Clinical values are always Latin. */
  readonly language?: 'en' | 'ar';
}

/**
 * Builds the `.docx` for a report.
 *
 * Layout mirrors the doctor's source template:
 *   1. centered clinic identity block,
 *   2. patient/age/referrer/date grid,
 *   3. "Parameter Values" summary box,
 *   4. "Report" narrative,
 *   5. "Conclusion",
 *   6. signature block.
 */
export function buildReportDocx(report: EchoReport, options: DocxBuildOptions = {}): Document {
  const language = options.language ?? 'en';
  const children: (Paragraph | Table)[] = [
    ...headerBlock(options.banner ?? null),
    ...patientBlock(report),
    new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 1 } },
      spacing: { after: 120 },
    }),
  ];

  children.push(
    sectionTitle(language === 'ar' ? 'قيم القياسات' : 'Parameter Values'),
    ...summaryTable(report, language),
    sectionTitle(language === 'ar' ? 'التقرير' : 'Report'),
    ...narrativeTable(report.reportText, language),
    sectionTitle(language === 'ar' ? 'الاستنتاج' : 'Conclusion'),
    ...narrativeTable(report.conclusion, language),
    signatureBlock(),
  );

  return new Document({
    creator: `${CLINIC_PROFILE.doctorTitleAr} ${CLINIC_PROFILE.doctorAr}`,
    title: `${CLINIC_PROFILE.reportTitleEn} — ${report.patient.name}`,
    description: `${CLINIC_PROFILE.reportTitleEn} ${report.patient.studyDate}`,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 22, color: INK },
          paragraph: { spacing: { before: 0, after: 60 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 652, right: 765, bottom: 624, left: 765, header: 360, footer: 360 },
          },
        },
        children,
      },
    ],
  });
}

/** Serialises the document to the bytes stored in a `.docx` file. */
export async function packReportDocx(
  report: EchoReport,
  options: DocxBuildOptions = {},
): Promise<Uint8Array> {
  const buffer = await Packer.toBuffer(buildReportDocx(report, options));
  // `Packer.toBuffer` returns a Node Buffer; normalise to a plain Uint8Array so
  // the same code path works in the Android web view and in Electron.
  return new Uint8Array(buffer);
}

function headerBlock(banner: Uint8Array | null): (Paragraph | Table)[] {
  if (banner && banner.byteLength > 0) {
    return [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new ImageRun({
            data: banner,
            // 3600×810 source rendered at 6.5in wide keeps the banner sharp at 300 dpi.
            transformation: { width: 623, height: 140 },
            type: 'png',
          }),
        ],
      }),
    ];
  }
  return [
    centred(CLINIC_PROFILE.doctorTitleAr, { rtl: true, bold: true, size: 20 }),
    centred(CLINIC_PROFILE.doctorAr, { rtl: true, bold: true, size: 34 }),
    centred(CLINIC_PROFILE.specialtyAr, { rtl: true, bold: true, size: 22 }),
    centred(CLINIC_PROFILE.boardLine, { bold: true, size: 20 }),
    centred(CLINIC_PROFILE.reportTitleEn, { bold: true, size: 34, after: 200 }),
  ];
}

function centred(
  text: string,
  options: { rtl?: boolean; bold?: boolean; size?: number; after?: number } = {},
): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: options.after ?? 0 },
    children: [
      new TextRun({ text, bold: options.bold, size: options.size, rightToLeft: options.rtl, font: FONT }),
    ],
  });
}

function patientBlock(report: EchoReport): Table[] {
  const { patient } = report;
  const label = (text: string, rtl = false): TableCell =>
    new TableCell({
      width: { size: 18, type: WidthType.PERCENTAGE },
      verticalAlign: VerticalAlign.CENTER,
      borders: { top: none, bottom: none, left: none, right: none },
      children: [
        new Paragraph({
          alignment: rtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          children: [new TextRun({ text, bold: true, size: 18, rightToLeft: rtl, font: FONT })],
        }),
      ],
    });

  const value = (text: string): TableCell =>
    new TableCell({
      width: { size: 32, type: WidthType.PERCENTAGE },
      verticalAlign: VerticalAlign.CENTER,
      borders: { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder },
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [
        new Paragraph({ children: [new TextRun({ text: text === '' ? ' ' : text, size: 18, font: FONT })] }),
      ],
    });

  return [
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      columnWidths: [1700, 3050, 1400, 3250],
      rows: [
        new TableRow({
          children: [label('Patient:', true), value(patient.name), label('Age:', true), value(patient.age)],
        }),
        new TableRow({
          children: [
            label('Referred by:', true),
            value(patient.referredBy),
            label('Date:', true),
            value(formatDisplayDate(patient.studyDate)),
          ],
        }),
        ...(patient.fileNumber.trim() === ''
          ? []
          : [
              new TableRow({
                children: [label('File no.:', true), value(patient.fileNumber), label(''), value('')],
              }),
            ]),
      ],
    }),
  ];
}

const none: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

function sectionTitle(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 240, after: 80 },
    children: [new TextRun({ text, bold: true, size: 22, font: FONT, color: ACCENT })],
  });
}

function summaryTable(report: EchoReport, language: 'en' | 'ar'): Table[] {
  const fields = summaryFields(report.filterId);
  const byId = new Map(report.findings.map((finding) => [finding.fieldId, finding]));
  const rows: TableRow[] = [];

  // Two parameter/value pairs per row, as in the source template.
  for (let index = 0; index < fields.length; index += 2) {
    const left = fields[index];
    const right = fields[index + 1];
    const cells: TableCell[] = [];
    if (left)
      cells.push(fieldLabelCell(left, language), fieldValueCell(left, byId.get(left.id)?.value ?? ''));
    else cells.push(emptyCell(), emptyCell());
    if (right)
      cells.push(fieldLabelCell(right, language), fieldValueCell(right, byId.get(right.id)?.value ?? ''));
    else cells.push(emptyCell(), emptyCell());
    rows.push(new TableRow({ children: cells }));
  }

  return [
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      columnWidths: [2400, 2290, 2400, 2286],
      rows,
    }),
  ];
}

function fieldLabelCell(field: FieldDefinition, language: 'en' | 'ar'): TableCell {
  return new TableCell({
    width: { size: 25, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.CENTER,
    borders: { top: none, bottom: none, left: none, right: none },
    margins: { top: 60, bottom: 60, left: 40, right: 40 },
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text: language === 'ar' ? field.labelAr : field.labelEn,
            bold: true,
            size: 18,
            font: FONT,
          }),
        ],
      }),
    ],
  });
}

function fieldValueCell(field: FieldDefinition, value: string): TableCell {
  const severity = assessSeverity(field, value);
  const abnormal = severity !== null && severity.severity !== 'normal';
  const text = `${formatValue(field, value)}${value === '' ? '' : ` ${field.unit}`}`;
  return new TableCell({
    width: { size: 25, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.CENTER,
    borders: { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder },
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text: text === ' —' ? ' —' : text,
            size: 18,
            font: FONT,
            bold: abnormal,
            color: abnormal ? 'B91C1C' : INK,
          }),
        ],
      }),
    ],
  });
}

function emptyCell(): TableCell {
  return new TableCell({
    borders: { top: none, bottom: none, left: none, right: none },
    children: [new Paragraph({ children: [new TextRun({ text: '', size: 18 })] })],
  });
}

function narrativeTable(text: string, language: 'en' | 'ar'): Table[] {
  const lines = text.trim() === '' ? [''] : text.split(/\r?\n/);
  return [
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      columnWidths: [CONTENT_WIDTH],
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder },
              margins: { top: 120, bottom: 120, left: 140, right: 140 },
              children: lines.map(
                (line) =>
                  new Paragraph({
                    spacing: { after: 40 },
                    alignment: language === 'ar' ? AlignmentType.RIGHT : AlignmentType.LEFT,
                    children: [
                      new TextRun({ text: line, size: 20, font: FONT, rightToLeft: language === 'ar' }),
                    ],
                  }),
              ),
            }),
          ],
        }),
      ],
    }),
  ];
}

function signatureBlock(): Table {
  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: [CONTENT_WIDTH],
    borders: {
      top: none,
      bottom: none,
      left: none,
      right: none,
      insideHorizontal: none,
      insideVertical: none,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: { top: none, bottom: none, left: none, right: none },
            children: [
              new Paragraph({
                spacing: { before: 480 },
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${CLINIC_PROFILE.doctorTitleAr} ${CLINIC_PROFILE.doctorAr}`,
                    size: 22,
                    bold: true,
                    rightToLeft: true,
                    font: FONT,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: CLINIC_PROFILE.specialtyAr,
                    size: 18,
                    color: MUTED,
                    rightToLeft: true,
                    font: FONT,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

/** `2026-03-14` → `14/03/2026`, leaving unexpected input untouched. */
export function formatDisplayDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}
