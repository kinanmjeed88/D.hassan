import { describe, expect, it } from 'vitest';
import {
  clampBoxHeight,
  hotspotValue,
  screenDeltaToAuthor,
  templateHotspots,
} from '@/core/template/hotspots';
import {
  NARRATIVE_BOXES,
  PARAMETER_TABLE,
  PATIENT_GRID,
  RESIZE,
  TEMPLATE_HEIGHT,
  TEMPLATE_WIDTH,
} from '@/core/template/geometry';

describe('templateHotspots — cells', () => {
  const { cells } = templateHotspots();

  it('exposes the four patient fields over their printed boxes', () => {
    const keys = cells.filter((cell) => cell.kind === 'patient').map((cell) => cell.key);
    expect(keys).toEqual(['patient.age', 'patient.studyDate', 'patient.name', 'patient.referredBy']);
  });

  it('places the age box in the upper-left value table', () => {
    const age = cells.find((cell) => cell.key === 'patient.age')!;
    expect(age.box.x).toBe(PATIENT_GRID.leftBox.x);
    expect(age.box.y).toBe(PATIENT_GRID.top);
    expect(age.box.width).toBe(PATIENT_GRID.leftBox.width);
  });

  it('places the name box in the upper-right value table', () => {
    const name = cells.find((cell) => cell.key === 'patient.name')!;
    expect(name.box.x).toBe(PATIENT_GRID.rightBox.x);
    expect(name.box.y).toBe(PATIENT_GRID.top);
  });

  it('fills every cell from its right edge', () => {
    // The sheet is an Arabic document: entries start at the right, including
    // the numeric measurements and the day-first study date.
    for (const cell of cells) expect(cell.align).toBe('right');
  });

  it('exposes the seven printable parameters', () => {
    const parameterKeys = cells.filter((cell) => cell.kind === 'parameter').map((cell) => cell.key);
    expect(parameterKeys).toEqual([
      'field.lvef',
      'field.la-diameter',
      'field.lvedd',
      'field.ra-dimension',
      'field.lvesd',
      'field.pasp',
      'field.ivsd',
    ]);
  });

  it('puts every parameter cell inside its table cell', () => {
    for (const cell of cells.filter((entry) => entry.kind === 'parameter')) {
      expect(cell.box.x).toBeGreaterThan(PARAMETER_TABLE.x);
      expect(cell.box.x + cell.box.width).toBeLessThanOrEqual(PARAMETER_TABLE.x + PARAMETER_TABLE.width);
      expect(cell.box.y).toBeGreaterThanOrEqual(PARAMETER_TABLE.rows[0]!);
      expect(cell.box.y + cell.box.height).toBeLessThanOrEqual(PARAMETER_TABLE.rows.at(-1)!);
    }
  });

  it('keeps cells from overlapping each other', () => {
    for (let i = 0; i < cells.length; i += 1) {
      for (let j = i + 1; j < cells.length; j += 1) {
        const a = cells[i]!.box;
        const b = cells[j]!.box;
        const overlaps =
          a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(overlaps).toBe(false);
      }
    }
  });
});

describe('templateHotspots — resize handles', () => {
  it('offers a handle for each free-text box', () => {
    const { handles } = templateHotspots();
    expect(handles.map((handle) => handle.key)).toEqual(['report', 'conclusion']);
  });

  it('places each handle on the bottom border of its box', () => {
    const { handles, boxes } = templateHotspots();
    const reportHandle = handles.find((handle) => handle.key === 'report')!;
    expect(reportHandle.box.y + handleCenter(reportHandle)).toBeCloseTo(
      boxes.report.y + boxes.report.height,
      5,
    );
  });

  it('grows the page and pushes the conclusion down when the report box grows', () => {
    const base = templateHotspots();
    const taller = templateHotspots({ boxHeights: { report: NARRATIVE_BOXES.report.height + 260 } });
    expect(taller.boxes.report.height).toBe(NARRATIVE_BOXES.report.height + 260);
    expect(taller.boxes.conclusion.y).toBe(base.boxes.conclusion.y + 260);
    expect(taller.pageHeight).toBe(base.pageHeight + 260);
  });

  it('grows the page when the conclusion box grows', () => {
    const base = templateHotspots();
    const taller = templateHotspots({ boxHeights: { conclusion: NARRATIVE_BOXES.conclusion.height + 130 } });
    expect(taller.pageHeight).toBe(base.pageHeight + 130);
    expect(taller.boxes.report.y).toBe(base.boxes.report.y);
  });

  it('never shrinks below the template page', () => {
    const tiny = templateHotspots({ boxHeights: { report: RESIZE.minHeight, conclusion: RESIZE.minHeight } });
    expect(tiny.pageHeight).toBe(TEMPLATE_HEIGHT);
  });

  it('keeps the conclusion below the report box at every size', () => {
    for (const height of [80, 200, 552, 900, 1600]) {
      const { boxes } = templateHotspots({ boxHeights: { report: height } });
      expect(boxes.conclusion.y).toBeGreaterThanOrEqual(boxes.report.y + boxes.report.height);
    }
  });
});

describe('clampBoxHeight', () => {
  it('enforces the minimum and keeps pixel accuracy', () => {
    expect(clampBoxHeight(10)).toBe(RESIZE.minHeight);
    expect(clampBoxHeight(547.4)).toBe(547);
    expect(clampBoxHeight(552)).toBe(552);
  });

  it('enforces the maximum', () => {
    expect(clampBoxHeight(99999)).toBe(RESIZE.maxHeight);
  });

  it('rejects non-finite input', () => {
    expect(clampBoxHeight(Number.NaN)).toBe(RESIZE.minHeight);
    expect(clampBoxHeight(Number.POSITIVE_INFINITY)).toBe(RESIZE.maxHeight);
  });
});

describe('screenDeltaToAuthor', () => {
  it('converts a screen drag into author units', () => {
    // Dragging half the sheet width == half the author width.
    expect(screenDeltaToAuthor(250, 500)).toBeCloseTo(TEMPLATE_WIDTH / 2, 5);
  });

  it('is defensive against a zero-width container', () => {
    expect(screenDeltaToAuthor(12, 0)).toBe(12);
  });
});

describe('hotspotValue', () => {
  const patient = { name: 'Ahmad', age: '54', referredBy: 'Dr. K', studyDate: '2026-03-14' };
  const findings = new Map([['lvef', '58']]);

  it('reads patient fields and measurements', () => {
    expect(hotspotValue('patient.name', patient, findings)).toBe('Ahmad');
    expect(hotspotValue('patient.studyDate', patient, findings)).toBe('2026-03-14');
    expect(hotspotValue('field.lvef', patient, findings)).toBe('58');
  });

  it('returns an empty string for unmeasured fields', () => {
    expect(hotspotValue('field.pasp', patient, findings)).toBe('');
  });
});

function handleCenter(handle: { box: { y: number; height: number } }): number {
  return handle.box.height / 2;
}
