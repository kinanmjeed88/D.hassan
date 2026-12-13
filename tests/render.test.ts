import { describe, expect, it, vi } from 'vitest';
import { computeReportLayout, PAGE_WIDTH, wrapText, truncate, formatDate } from '@/core/render/reportLayout';
import { bannerHeightFor, clampScale, paintReport, renderReportToCanvas } from '@/core/render/paintReport';
import { createEmptyReport, withFilterFindings } from '@/core/report';
import type { EchoReport } from '@/core/report';

function sampleReport(): EchoReport {
  const base = withFilterFindings(createEmptyReport(new Date('2026-03-14T09:00:00Z')), 'adult-general');
  return {
    ...base,
    patient: {
      name: 'Ahmad Ali',
      age: '54',
      referredBy: 'Dr. Karim',
      studyDate: '2026-03-14',
      fileNumber: 'F-1',
    },
    findings: base.findings.map((finding) =>
      ['lvef', 'lvedd', 'pasp'].includes(finding.fieldId) ? { ...finding, value: '55' } : finding,
    ),
    reportText: 'Normal LV size and systolic function.\nNo RWMA.',
    conclusion: 'Normal study.',
  };
}

function recorder() {
  const calls: string[] = [];
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn((text: string) => calls.push(text)),
    measureText: (text: string) => ({ width: text.length * 6 }),
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
  };
  return { context, calls };
}

describe('computeReportLayout', () => {
  it('produces an A4-width, multi-block page', () => {
    const layout = computeReportLayout(sampleReport());
    expect(layout.width).toBe(PAGE_WIDTH);
    expect(layout.height).toBeGreaterThan(600);
    expect(layout.blocks.length).toBeGreaterThan(30);
  });

  it('includes every summary parameter and the patient identity', () => {
    const layout = computeReportLayout(sampleReport());
    const texts = layout.blocks
      .filter((block) => block.kind === 'text')
      .map((block) => (block as { text: string }).text);
    expect(texts).toContain('Ahmad Ali');
    expect(texts).toContain('LVEF (Simpson biplane)');
    expect(texts).toContain('PASP (estimated)');
    expect(texts.some((text) => text.includes('14/03/2026'))).toBe(true);
  });

  it('marks abnormal measurements in red', () => {
    const report = sampleReport();
    const layout = computeReportLayout({
      ...report,
      findings: report.findings.map((f) => (f.fieldId === 'pasp' ? { ...f, value: '65' } : f)),
    });
    const redTexts = layout.blocks
      .filter((block) => block.kind === 'text' && (block as { color: string }).color === '#b91c1c')
      .map((block) => (block as { text: string }).text);
    expect(redTexts.some((text) => text.includes('65'))).toBe(true);
  });

  it('reserves header space for the banner', () => {
    const without = computeReportLayout(sampleReport());
    const withBanner = computeReportLayout(sampleReport(), { headerHeight: 200 });
    expect(withBanner.height).toBeGreaterThan(without.height);
  });

  it('never produces negative or non-finite geometry', () => {
    const layout = computeReportLayout(sampleReport());
    for (const block of layout.blocks) {
      for (const value of Object.values(block)) {
        if (typeof value === 'number') {
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('grows with longer narrative text', () => {
    const short = computeReportLayout({ ...sampleReport(), reportText: 'ok' });
    const long = computeReportLayout({
      ...sampleReport(),
      reportText: Array.from({ length: 40 }, (_, index) => `Line ${index} of the clinical narrative.`).join(
        '\n',
      ),
    });
    expect(long.height).toBeGreaterThan(short.height + 400);
  });

  it('handles an entirely empty report', () => {
    const layout = computeReportLayout(createEmptyReport());
    expect(layout.height).toBeGreaterThan(200);
  });
});

describe('wrapText', () => {
  it('wraps on word boundaries', () => {
    expect(wrapText('one two three four', 9)).toEqual(['one two', 'three', 'four']);
  });

  it('keeps long single words intact', () => {
    expect(wrapText('supercalifragilistic', 5)).toEqual(['supercalifragilistic']);
  });

  it('returns one empty line for empty input', () => {
    expect(wrapText('', 10)).toEqual(['']);
  });
});

describe('truncate', () => {
  it('shortens with an ellipsis', () => {
    expect(truncate('abcdef', 4)).toBe('abc…');
    expect(truncate('abc', 4)).toBe('abc');
  });
});

describe('formatDate', () => {
  it('formats ISO dates and passes odd input through', () => {
    expect(formatDate('2026-03-14')).toBe('14/03/2026');
    expect(formatDate('n/a')).toBe('n/a');
  });
});

describe('clampScale', () => {
  it('keeps the export scale inside 1..4', () => {
    expect(clampScale(0)).toBe(1);
    expect(clampScale(10)).toBe(4);
    expect(clampScale(2.5)).toBe(2.5);
    expect(clampScale(Number.NaN)).toBe(3);
  });
});

describe('bannerHeightFor', () => {
  it('scales the banner with the page width', () => {
    expect(bannerHeightFor({ width: 3600, height: 810 })).toBe(Math.round((810 / 3600) * (PAGE_WIDTH - 112)));
    expect(bannerHeightFor(null)).toBe(0);
    expect(bannerHeightFor({ width: 0, height: 0 })).toBe(0);
  });
});

describe('paintReport', () => {
  it('paints every text block exactly once', () => {
    const report = sampleReport();
    const layout = computeReportLayout(report);
    const { context, calls } = recorder();
    paintReport(context, report, layout, { scale: 2 });

    const textBlocks = layout.blocks.filter((block) => block.kind === 'text');
    expect(calls).toHaveLength(textBlocks.length);
    expect(context.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(context.fillRect).toHaveBeenCalled();
  });

  it('applies the requested scale and background', () => {
    const report = sampleReport();
    const layout = computeReportLayout(report);
    const { context } = recorder();
    paintReport(context, report, layout, { scale: 4, background: '#ffffff' });
    expect(context.setTransform).toHaveBeenCalledWith(4, 0, 0, 4, 0, 0);
  });

  it('draws lines and rectangles for the layout chrome', () => {
    const report = sampleReport();
    const layout = computeReportLayout(report);
    const { context } = recorder();
    paintReport(context, report, layout);
    expect(context.strokeRect.mock.calls.length).toBeGreaterThan(5);
    expect(context.stroke.mock.calls.length).toBeGreaterThan(0);
  });
});

describe('renderReportToCanvas', () => {
  it('returns the layout it painted', () => {
    const report = sampleReport();
    const { context } = recorder();
    const layout = renderReportToCanvas(context, report, { scale: 1 });
    expect(layout.width).toBe(PAGE_WIDTH);
    expect(layout.blocks.length).toBeGreaterThan(10);
  });
});
