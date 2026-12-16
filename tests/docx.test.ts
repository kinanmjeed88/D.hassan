import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { formatDisplayDate, packReportDocx } from '@/core/docx/buildReportDocx';
import { createEmptyReport, withFilterFindings } from '@/core/report';
import type { EchoReport } from '@/core/report';
import { DEFAULT_CLINIC_PROFILE } from '@/core/clinic';
import { NARRATIVE_BOXES, SIGNATURE_LABEL } from '@/core/template/geometry';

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
        ivsd: '9',
        'la-diameter': '38',
        pasp: '28',
        tapse: '20',
        'aortic-annulus': '22',
        'ascending-aorta': '32',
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
    // Labels of the reference sheet (Arabic, right-aligned).
    expect(xml).toContain('اسم المريض:');
    expect(xml).toContain('العمر:');
    expect(xml).toContain('الطبيب المرسل:');
    expect(xml).toContain('التاريخ:');
    expect(xml).toContain('Parameter Values');
    expect(xml).toContain('Report');
    expect(xml).toContain('Conclusion');
  });

  it('prints captured values with units and the summary fields of the filter', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).toContain('58 %');
    expect(xml).toContain('28 mmHg');
    expect(xml).toContain('50 mm');
    // Unmeasured cells stay empty: no ruled write-on underline is printed.
    expect(xml).not.toContain('<w:u ');
    // Printed labels match the doctor's sheet, not the catalogue's long names.
    for (const label of [
      'LVEF',
      'LVEDD',
      'IVS',
      'LA dimension',
      'PASP',
      'TAPSE',
      'Aortic ring',
      'Ascending aorta',
    ]) {
      expect(xml).toContain(label);
    }
    expect(xml).not.toContain('LVESD');
    expect(xml).not.toContain('RA Dimension');
  });

  it('preserves Arabic patient data as UTF-8', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).toContain('أحمد علي حسين');
    // The identity block is printed as separate centred lines.
    expect(xml).toContain('حسن علي عجيل');
    expect(xml).toContain('الدكتور');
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

  it('prints the identity block when no banner is supplied', async () => {
    const xml = documentXml(await packReportDocx(buildReport(), { banner: null }));
    expect(xml).toContain('Echocardiography Report');
    expect(xml).toContain('F.I.B.M.S.(Cardiol.) - CABM(Med.) - M.B.Ch.B.');
  });

  it('honours the resized free-text boxes', async () => {
    const tall = documentXml(
      await packReportDocx(buildReport(), { boxHeights: { report: 1200, conclusion: 400 } }),
    );
    // Word encodes row heights in twips; a 1200 px box must be taller than the
    // template default of 552 px.
    const heights = [...tall.matchAll(/w:trHeight w:val="(\d+)"/g)].map((match) => Number(match[1]));
    expect(Math.max(...heights)).toBeGreaterThan(2000);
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

  it('keeps the English section headings when Arabic is selected', async () => {
    // The printed sheet is bilingual by design: the Arabic identity block sits
    // above English section headings, exactly as in the signed template.
    const xml = documentXml(await packReportDocx(buildReport(), { language: 'ar' }));
    expect(xml).toContain('Parameter Values');
    expect(xml).toContain('Report');
    expect(xml).toContain('Conclusion');
  });
});

describe('configurable clinic identity', () => {
  const clinic = {
    doctorTitle: 'Prof. Dr.',
    doctorName: 'Hassan A. Ajeel',
    specialty: 'Interventional Cardiology',
    boardLine: 'F.A.C.C. - M.B.Ch.B.',
    reportTitle: 'Echocardiography Study',
    logo: null,
  };

  it('prints the identity the clinician configured', async () => {
    const xml = documentXml(await packReportDocx(buildReport(), { clinic }));
    expect(xml).toContain('Prof. Dr.');
    expect(xml).toContain('Hassan A. Ajeel');
    expect(xml).toContain('Interventional Cardiology');
    expect(xml).toContain('F.A.C.C.');
    expect(xml).toContain('Echocardiography Study');
    expect(xml).not.toContain('حسن علي عجيل');
  });

  it('embeds the configured logo instead of a text-only header', async () => {
    // 1 × 1 transparent PNG.
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const bytes = await packReportDocx(buildReport(), {
      clinic: { ...clinic, logo: { mimeType: 'image/png', data: png, width: 64, height: 64 } },
    });
    const files = unzipSync(bytes);
    expect(Object.keys(files).filter((name) => name.startsWith('word/media/')).length).toBeGreaterThan(0);
    // The text identity block is still printed below the picture.
    expect(strFromU8(files['word/document.xml']!)).toContain('Hassan A. Ajeel');
  });

  it('writes the patient entries and measurements by writing direction', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    const paragraphs = xml.split('</w:p>');
    const age = paragraphs.find((p) => p.includes('>54</w:t>'));
    expect(age).toContain('w:jc w:val="right"');
    for (const value of ['54', '14/03/2026', '58 %', 'Normal LV size and systolic function.'])
      expect(paragraphs.find((p) => p.includes(`>${value}</w:t>`))).toContain('w:sz w:val="28"');
    expect(paragraphs.find((p) => p.includes('أحمد علي حسين'))).toContain(`w:jc w:val="right"`);
    expect(paragraphs.find((p) => p.includes('58 %'))).toContain(`w:jc w:val="left"`);
  });
});

describe('formatted narrative', () => {
  // Every `<w:r>` element of the document, so a run can be checked on its own.
  function runs(xml: string): string[] {
    return [...xml.matchAll(/<w:r>(?:(?!<\/w:r>).)*<\/w:r>/gs)].map((match) => match[0]);
  }

  function formatted(): EchoReport {
    return {
      ...buildReport(),
      reportText: 'Severe mitral regurgitation.',
      narrativeFormat: {
        report: [{ start: 0, end: 6, format: { bold: true, underline: true, scale: 1.6 } }],
        conclusion: [],
      },
    };
  }

  it('applies weight, underline and size to the selected characters only', async () => {
    const xml = documentXml(await packReportDocx(formatted()));
    const all = runs(xml);
    const selected = all.find((run) => run.includes('>Severe<'));
    const plain = all.find((run) => run.includes('> mitral regurgitation.<'));

    expect(selected).toBeDefined();
    expect(selected).toContain('<w:b/>');
    expect(selected).toContain('<w:u w:val="single"/>');
    // 14pt entry text enlarged by one and a half steps, in half-points.
    expect(selected).toContain('<w:sz w:val="45"/>');

    expect(plain).toBeDefined();
    expect(plain).not.toContain('<w:b/>');
    expect(plain).not.toContain('<w:u ');
    expect(plain).toContain('<w:sz w:val="28"/>');
  });

  it('never formats a box the clinician did not edit', async () => {
    const xml = documentXml(await packReportDocx(formatted()));
    const conclusion = runs(xml).find((run) => run.includes('>Normal resting transthoracic'));
    expect(conclusion).toBeDefined();
    expect(conclusion).not.toContain('<w:b/>');
    expect(conclusion).not.toContain('<w:u ');
  });

  it('prints unformatted narrative exactly as before', async () => {
    const xml = documentXml(await packReportDocx({ ...buildReport(), narrativeFormat: null }));
    expect(xml).toContain('Normal LV size and systolic function.');
    expect(runs(xml).every((run) => !run.includes('<w:u '))).toBe(true);
  });

  it('keeps long formatted narrative inside the page', async () => {
    const long = 'Severe calcific aortic stenosis. '.repeat(40);
    const xml = documentXml(
      await packReportDocx({
        ...buildReport(),
        reportText: long,
        narrativeFormat: {
          report: [{ start: 0, end: 31, format: { bold: true, underline: false, scale: 1.6 } }],
          conclusion: [],
        },
      }),
    );
    expect(xml).toContain('w:pgSz');
    expect(xml).toContain('Severe calcific aortic stenosis.');
  });
});

describe('signature band', () => {
  /** Everything the page prints after its last box: the closing band. */
  function bandOf(xml: string): string {
    const tail = xml.slice(xml.lastIndexOf('</w:tbl>'));
    return tail.slice(0, tail.indexOf('<w:sectPr')).trim();
  }

  it('prints the word signature at the foot of the page instead of a stamp', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).not.toContain('الختم');

    const band = bandOf(xml);
    expect(band).toContain(`<w:t xml:space="preserve">${SIGNATURE_LABEL}</w:t>`);
    // One right-aligned paragraph and nothing else: no rule beneath the word
    // (by request) and no second table acting as a signature line.
    expect(band.match(/<w:p>/g) ?? []).toHaveLength(1);
    expect(band).toContain('<w:jc w:val="right"/>');
    expect(band).not.toContain('<w:pBdr>');
    expect(band).not.toContain('<w:tbl>');
  });

  it('keeps the doctor name out of the foot of the page', async () => {
    const xml = documentXml(
      await packReportDocx(buildReport(), {
        clinic: { ...DEFAULT_CLINIC_PROFILE, doctorName: 'Dr. Custom Signature' },
      }),
    );
    // The name is still printed in the identity block at the top, but the
    // closing band itself only carries the word `signature`.
    expect(xml).toContain('Dr. Custom Signature');
    expect(xml.indexOf('Dr. Custom Signature')).toBeLessThan(xml.indexOf('<w:tbl>'));
    const band = bandOf(xml);
    expect(band).not.toContain('Dr. Custom Signature');
    expect(band).toContain(SIGNATURE_LABEL);
  });

  it('keeps the page A4 when a box is stretched', async () => {
    const xml = documentXml(
      await packReportDocx(buildReport(), {
        boxHeights: { report: NARRATIVE_BOXES.report.height + 900 },
      }),
    );
    // One section, A4 in twips (210 × 297 mm).
    expect(xml.match(/<w:pgSz /g) ?? []).toHaveLength(1);
    expect(xml).toContain('w:w="11906"');
    expect(xml).toContain('w:h="16838"');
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

describe('Word page setup', () => {
  it('uses A4 portrait with template margins', async () => {
    const bytes = await packReportDocx(buildReport());
    const xml = documentXml(bytes);
    expect(xml).toContain('w:w="11906"');
    expect(xml).toContain('w:h="16838"');
  });

  it('prints Times New Roman, matching the source document', async () => {
    const xml = documentXml(await packReportDocx(buildReport()));
    expect(xml).toContain('Times New Roman');
  });
});
it('packs bilingual paragraphs with explicit direction and a single measurement unit', async () => {
  const report = buildReport();
  const xml = documentXml(
    await packReportDocx({
      ...report,
      reportText: 'النتيجة EF\nNormal',
      findings: [{ fieldId: 'lvef', value: '58 %', note: '' }],
    }),
  );
  expect(xml).toContain('<w:bidi');
  expect(xml).toContain('النتيجة EF');
  expect(xml).toContain('58 %');
  expect(xml).not.toContain('58 % %');
});
it('sets 18pt title, 16pt headings and compact 14pt narrative paragraphs', async () => {
  const xml = documentXml(await packReportDocx(buildReport()));
  const paragraphs = xml.split('</w:p>');
  for (const heading of ['Report', 'Conclusion', 'Parameter Values', 'Echocardiography Report'])
    expect(paragraphs.find((p) => p.includes(`>${heading}</w:t>`))).toContain(
      heading === 'Echocardiography Report' ? 'w:sz w:val="36"' : 'w:sz w:val="32"',
    );
  for (const text of ['Normal LV size', 'Normal resting'])
    expect(paragraphs.find((p) => p.includes(text))).toContain('w:line="264"');
});
