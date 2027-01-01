import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { SheetCanvas } from '@/ui/components/EditableSheet';
import { SheetPreview } from '@/ui/components/SheetPreview';
import { refreshPrintPreview } from '@/ui/printPreview';
import { createEmptyReport, withFilterFindings } from '@/core/report';

const BOXES = { report: 553, conclusion: 306 };

/** Counts real canvas paints by wrapping the global jsdom recorder. */
function trackPaints() {
  let count = 0;
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    ...args: Parameters<typeof original>
  ) {
    count += 1;
    return original.apply(this, args);
  } as typeof original;
  return { count: () => count, restore: () => void (HTMLCanvasElement.prototype.getContext = original) };
}

function sampleReport() {
  return withFilterFindings(createEmptyReport(new Date('2026-03-14T00:00:00Z')), 'adult-general');
}

describe('SheetCanvas paint scheduling', () => {
  it('skips the repaint while typing — the editing frame is static', () => {
    const paints = trackPaints();
    try {
      const report = sampleReport();
      const view = render(
        <SheetCanvas report={report} boxHeights={BOXES} paintCellValues={false} paintNarrative={false} />,
      );
      expect(paints.count()).toBe(1);

      // Typing a measurement repaints the report, not the frame.
      view.rerender(
        <SheetCanvas
          report={{
            ...report,
            findings: report.findings.map((finding) =>
              finding.fieldId === 'lvef' ? { ...finding, value: '58' } : finding,
            ),
          }}
          boxHeights={BOXES}
          paintCellValues={false}
          paintNarrative={false}
        />,
      );
      expect(paints.count()).toBe(1);

      // Typing in a narrative box changes nothing painted either.
      view.rerender(
        <SheetCanvas
          report={{ ...report, reportText: 'Normal LV size.', conclusion: 'Normal study.' }}
          boxHeights={BOXES}
          paintCellValues={false}
          paintNarrative={false}
        />,
      );
      expect(paints.count()).toBe(1);

      // Resizing a box repaints the frame.
      view.rerender(
        <SheetCanvas
          report={report}
          boxHeights={{ report: 600, conclusion: 259 }}
          paintCellValues={false}
          paintNarrative={false}
        />,
      );
      expect(paints.count()).toBe(2);
    } finally {
      paints.restore();
    }
  });

  it('still repaints the value-carrying preview on every report change', () => {
    const paints = trackPaints();
    try {
      const report = sampleReport();
      const view = render(<SheetCanvas report={report} boxHeights={BOXES} />);
      expect(paints.count()).toBe(1);
      view.rerender(<SheetCanvas report={{ ...report, reportText: 'Normal LV.' }} boxHeights={BOXES} />);
      expect(paints.count()).toBe(2);
    } finally {
      paints.restore();
    }
  });
});

describe('SheetPreview paint on demand', () => {
  it('never paints in the background — only on a print request', () => {
    vi.useFakeTimers();
    const paints = trackPaints();
    try {
      const report = sampleReport();
      const view = render(<SheetPreview report={report} boxHeights={BOXES} />);
      expect(paints.count()).toBe(1);

      // Typing updates the report but paints nothing — there is no background
      // keep-fresh timer either: idling mid-word must not touch the canvas
      // while the keyboard holds a live composition.
      view.rerender(<SheetPreview report={{ ...report, reportText: 'typed' }} boxHeights={BOXES} />);
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(paints.count()).toBe(1);

      // A print request paints synchronously while the canvas is stale.
      view.rerender(<SheetPreview report={{ ...report, reportText: 'typed more' }} boxHeights={BOXES} />);
      const before = paints.count();
      act(() => {
        refreshPrintPreview();
      });
      expect(paints.count()).toBe(before + 1);

      // And it is a no-op when the canvas already carries the current page.
      act(() => {
        refreshPrintPreview();
      });
      expect(paints.count()).toBe(before + 1);
    } finally {
      paints.restore();
      vi.useRealTimers();
    }
  });
});
