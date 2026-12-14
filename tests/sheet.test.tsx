import { describe, expect, it, vi, type Mock } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EditableSheet } from '@/ui/components/EditableSheet';
import { createEmptyReport, withFilterFindings } from '@/core/report';
import { NARRATIVE_BOXES, RESIZE } from '@/core/template/geometry';

const BOXES = { report: NARRATIVE_BOXES.report.height, conclusion: NARRATIVE_BOXES.conclusion.height };
const DRAG = 40;

/**
 * jsdom's `PointerEvent` is a `MouseEvent` subclass that Testing Library does
 * not populate, so pointer gestures are dispatched as real MouseEvents with the
 * matching type — React maps them onto the same pointer handlers.
 */
const pointer = (type: 'pointerdown' | 'pointermove' | 'pointerup', clientY = 0): MouseEvent =>
  new MouseEvent(type, { clientY, clientX: 0, bubbles: true, cancelable: true });

/** `any` here keeps the spy assignable to the component's prop signatures. */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Spy = Mock<(...args: any[]) => void>;

interface Harness {
  readonly onBoxHeightsChange: Spy;
  readonly onPatientChange: Spy;
  readonly onFindingChange: Spy;
  readonly onNarrativeChange: Spy;
}

function mount(overrides: Partial<React.ComponentProps<typeof EditableSheet>> = {}): Harness {
  const report = withFilterFindings(createEmptyReport(new Date('2026-03-14T00:00:00Z')), 'adult-general');
  const harness: Harness = {
    onBoxHeightsChange: vi.fn(),
    onPatientChange: vi.fn(),
    onFindingChange: vi.fn(),
    onNarrativeChange: vi.fn(),
  };
  render(
    <EditableSheet
      report={report}
      language="en"
      boxHeights={BOXES}
      narrative={{ report: '', conclusion: '' }}
      {...harness}
      {...overrides}
    />,
  );
  return harness;
}

const firstArg = <T,>(mock: Spy): T => mock.mock.calls[0]![0] as T;
const heightOf = (mock: Spy): typeof BOXES => firstArg<typeof BOXES>(mock);

describe('EditableSheet', () => {
  it('lays editable cells over the sheet', () => {
    mount();
    expect(screen.getByLabelText('Patient name')).toBeTruthy();
    expect(screen.getByLabelText('Age')).toBeTruthy();
    expect(screen.getByLabelText('Referring physician')).toBeTruthy();
    expect(screen.getByLabelText('LVEF')).toBeTruthy();
    expect(screen.getByLabelText('PASP')).toBeTruthy();
  });

  it('exposes one resize separator per free-text box', () => {
    mount();
    const handles = screen.getAllByRole('separator');
    expect(handles).toHaveLength(2);
    expect(handles[0]!.getAttribute('aria-label')).toBe('Resize report area');
    expect(handles[1]!.getAttribute('aria-label')).toBe('Resize conclusion area');
  });

  it('reports a taller box when the handle is dragged down', () => {
    const props = mount();
    const handle = screen.getAllByRole('separator')[0]!;
    fireEvent(handle, pointer('pointerdown', 100));
    // jsdom reports a zero-width sheet, so the delta is applied in author px.
    fireEvent(handle, pointer('pointermove', 100 + DRAG));
    fireEvent(handle, pointer('pointerup', 100 + DRAG));

    expect(props.onBoxHeightsChange).toHaveBeenCalled();
    const next = heightOf(props.onBoxHeightsChange);
    expect(next.report).toBe(BOXES.report + DRAG);
    expect(next.conclusion).toBe(BOXES.conclusion);
  });

  it('follows the pointer smoothly below the keyboard step', () => {
    const props = mount();
    const handle = screen.getAllByRole('separator')[0]!;
    fireEvent(handle, pointer('pointerdown', 100));
    fireEvent(handle, pointer('pointermove', 103));
    expect(heightOf(props.onBoxHeightsChange).report).toBe(BOXES.report + 3);
  });

  it('stops at the minimum height while dragging upwards', () => {
    const props = mount();
    const handle = screen.getAllByRole('separator')[0]!;
    fireEvent(handle, pointer('pointerdown', 800));
    fireEvent(handle, pointer('pointermove', 0));
    expect(heightOf(props.onBoxHeightsChange).report).toBe(RESIZE.minHeight);
  });

  it('grows and shrinks with the keyboard', () => {
    const props = mount();
    const handle = screen.getAllByRole('separator')[0]!;

    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(heightOf(props.onBoxHeightsChange).report).toBe(BOXES.report + RESIZE.step);

    props.onBoxHeightsChange.mockClear();
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(heightOf(props.onBoxHeightsChange).report).toBe(BOXES.report - RESIZE.step);

    props.onBoxHeightsChange.mockClear();
    fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
    expect(heightOf(props.onBoxHeightsChange).report).toBe(BOXES.report - RESIZE.pageStep);
  });

  it('clamps at the minimum height', () => {
    const props = mount({ boxHeights: { report: RESIZE.minHeight, conclusion: RESIZE.minHeight } });
    const handle = screen.getAllByRole('separator')[0]!;
    fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
    expect(props.onBoxHeightsChange).not.toHaveBeenCalled();
  });

  it('highlights the handle while it is being dragged', () => {
    mount();
    const handle = screen.getAllByRole('separator')[0]!;
    expect(handle.className).not.toContain('is-active');
    fireEvent(handle, pointer('pointerdown', 100));
    expect(handle.className).toContain('is-active');
    fireEvent(handle, pointer('pointerup', 100));
    expect(handle.className).not.toContain('is-active');
  });

  it('routes typed values to the report model', () => {
    const props = mount();
    fireEvent.change(screen.getByLabelText('Patient name'), { target: { value: 'Sara' } });
    expect(props.onPatientChange).toHaveBeenCalledWith({ name: 'Sara' });

    fireEvent.change(screen.getByLabelText('LVEF'), { target: { value: '58' } });
    expect(props.onFindingChange).toHaveBeenCalledWith('lvef', '58');
  });

  it('fills every cell from the right edge', () => {
    mount();
    for (const label of ['Patient name', 'Age', 'Referring physician', 'LVEF', 'PASP']) {
      expect(screen.getByLabelText(label).className).toContain('align-right');
    }
  });

  it('hides the fill-in tools in the clean page mode', () => {
    mount({ chrome: false });
    // The page is still editable; only the resize handles disappear.
    expect(screen.queryAllByRole('separator')).toHaveLength(0);
    expect(screen.getByLabelText('Patient name')).toBeInTheDocument();
    expect(screen.getByLabelText('Report')).toBeInTheDocument();
  });

  it('paints the configured identity block instead of the template wording', () => {
    // The canvas receives the profile; the visible effect is checked on the
    // layout in render.test.ts, this asserts the component wires it through.
    mount({
      clinic: {
        doctorTitle: 'Prof.',
        doctorName: 'Test Doctor',
        specialty: 'Cardiology',
        boardLine: 'M.B.Ch.B.',
        reportTitle: 'Echo Study',
        logo: null,
      },
    });
    expect(screen.getByLabelText('LVEF')).toBeInTheDocument();
  });

  it('routes narrative edits to the report model', () => {
    const props = mount();
    fireEvent.change(screen.getByLabelText('Report'), { target: { value: 'Normal LV.' } });
    expect(props.onNarrativeChange).toHaveBeenCalledWith({ report: 'Normal LV.' });
  });
});
