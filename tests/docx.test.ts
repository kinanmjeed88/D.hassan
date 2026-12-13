import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { formatDisplayDate, packReportDocx } from '@/core/docx/buildReportDocx';
import { createEmptyReport, withFilterFindings } from '@/core/report';
import type { EchoReport } from '@/core/report';

function buildReport(): EchoReport {
  let report = withFilterFindings(createEmptyReport(new Date('2026-03-14T09:00:00Z')), 'adult-general');
  report = {
    ...report,
    patient: {
      name: 'أحمد علي حسين',
      age: '54',
      referredBy: 'Dr. Mohammed Kareem',
      studyDate: '2026-03-14',
      fileNumber: 'A-1024',
    },
    findings: report.findings.map((finding) => {
      const values: Record<string, string> = {
        lvef: '58',
        lvedd: '50',
        lvesd: '34',
        ivsd: '9',
        'la-diameter': '38',
        'ra-dimension': '40',
        pasp: '28',
      };
      return { ...finding, value: values[finding.fieldId] ?? '' };
    }),
    reportText: 'Normal LV size and systolic function.\nNo regional wall motion abnormality.',
    conclusion: 'Normal resting transthoracic echocardiogram.',
  };
  return report;
}

/** OOXML package must expose paragraph text as an XML string for assertions. */
function documentXml(bytes: Uint8Array): string {
  const files = unzipSync(bytes);
  const document = files['word/document.xml'];
  if (!document) throw new Error('document.xml missing');
  return strFromU8(document);
}

describe('packReportDocx', () => {
  it('produces a valid OOXML package', async () => {
    const bytes = await packReportDocx(buildReport());
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(['[Content_Types].xml', 'word/document.xml', '_rels/.rels']),
    );
    expect(strFromU8(files['[Content_Types].xml']!)).toContain('wordprocessingml');
  });

  it('renders the required report sections', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).toContain('Patient:');
    expect(xml).toContain('Age:');
    expect(xml).toContain('Referred by:');
    expect(xml).toContain('Date:');
    expect(xml).toContain('Parameter Values');
    expect(xml).toContain('Report');
    expect(xml).toContain('Conclusion');
  });

  it('prints captured values with units and the summary fields of the filter', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).toContain('58 %');
    expect(xml).toContain('50 mm');
    expect(xml).toContain('28 mmHg');
    expect(xml).toContain('LVEF (Simpson biplane)');
    expect(xml).toContain('PASP (estimated)');
  });

  it('preserves Arabic patient data as UTF-8', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).toContain('أحمد علي حسين');
    expect(xml).toContain('الدكتور حسن علي عجيل');
  });

  it('keeps narrative line breaks as separate paragraphs', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).toContain('No regional wall motion abnormality.');
    expect(xml).toContain('Normal resting transthoracic echocardiogram.');
  });

  it('embeds the clinic banner when supplied', async () => {
    const banner = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const bytes = await packReportDocx(buildReport(), { banner });
    const files = unzipSync(bytes);
    const media = Object.keys(files).filter((name) => name.startsWith('word/media/'));
    expect(media.length).toBeGreaterThan(0);
  });

  it('falls back to the text header without a banner', async () => {
    const xml = documentXml(await packReportDocx(buildReport(), { banner: null }));
    expect(xml).toContain('Echocardiography Report');
    expect(xml).toContain('F.I.B.M.S.(Cardiol.) - CABM(Med.) - M.B.Ch.B.');
  });

  it('renders an empty report without throwing', async () => {
    const bytes = await packReportDocx(createEmptyReport(new Date('2026-01-01T00:00:00Z')));
    expect(bytes.byteLength).toBeGreaterThan(1000);
  });

  it('is deterministic for identical input (no volatile timestamps in the body)', async () => {
    const a = await packReportDocx(buildReport());
    const b = await packReportDocx(buildReport());
    expect(documentXml(a)).toBe(documentXml(b));
  });

  it('honours the Arabic section headings', async () => {
    const xml = documentXml(await packReportDocx(buildReport(), { language: 'ar' }));
    expect(xml).toContain('قيم القياسات');
    expect(xml).toContain('الاستنتاج');
  });
});

describe('formatDisplayDate', () => {
  it('converts ISO dates to day-first display', () => {
    expect(formatDisplayDate('2026-03-14')).toBe('14/03/2026');
  });

  it('leaves unexpected input untouched', () => {
    expect(formatDisplayDate('')).toBe('');
    expect(formatDisplayDate('unknown')).toBe('unknown');
  });
});
