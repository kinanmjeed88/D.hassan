import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EchoReport } from '@/core/report';
import type { ClinicProfile } from '@/core/clinic';
import { DEFAULT_CLINIC_PROFILE } from '@/core/clinic';
import { paintTemplate } from '@/core/template/paint';
import { templateLayout } from '@/core/template/layout';
import { templateHotspots, type HotspotKey, type ResizableBoxKey } from '@/core/template/hotspots';
import { RESIZE, TEMPLATE_WIDTH } from '@/core/template/geometry';
import { clampBoxHeight as clampHeight } from '@/core/template/hotspots';
import { clinicImageCache, subscribeToClinicImages } from '@/services/clinicImage';
import type { Language } from '@/ui/i18n';

export interface BoxHeights {
  readonly report: number;
  readonly conclusion: number;
}

export interface SheetCanvasProps {
  readonly report: EchoReport;
  readonly boxHeights: BoxHeights;
  readonly narrative: { readonly report: string; readonly conclusion: string };
  /** Doctor / clinic identity block printed at the top of the page. */
  readonly clinic?: ClinicProfile;
}

/**
 * The printed sheet itself: painted once at the template's native resolution and
 * scaled by CSS, so it stays sharp at every zoom level and identical to export.
 *
 * A logo is decoded asynchronously, so the canvas subscribes to the image cache
 * and repaints exactly once when the picture becomes available.
 */
export function SheetCanvas({ report, boxHeights, narrative, clinic }: SheetCanvasProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [logoRevision, setLogoRevision] = useState(0);

  useEffect(() => subscribeToClinicImages(() => setLogoRevision((value) => value + 1)), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const layout = templateLayout(
      { ...report, reportText: narrative.report, conclusion: narrative.conclusion },
      { boxHeights, clinic },
    );
    canvas.width = layout.width;
    canvas.height = layout.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    paintTemplate(context as never, layout, { scale: 1, images: clinicImageCache() });
  }, [boxHeights, clinic, logoRevision, narrative.conclusion, narrative.report, report]);

  return <canvas ref={canvasRef} className="sheet-canvas" aria-hidden="true" />;
}

export interface EditableSheetProps {
  readonly report: EchoReport;
  readonly language: Language;
  readonly boxHeights: BoxHeights;
  readonly narrative: { readonly report: string; readonly conclusion: string };
  readonly clinic?: ClinicProfile;
  /**
   * `true` shows the resize handles and the fill-in hint (the "write on the
   * page" workspace). `false` is the clean page: the sheet and its inputs only.
   */
  readonly chrome?: boolean;
  readonly onBoxHeightsChange: (next: BoxHeights) => void;
  readonly onPatientChange: (patch: {
    name?: string;
    age?: string;
    referredBy?: string;
    studyDate?: string;
  }) => void;
  readonly onFindingChange: (fieldId: string, value: string) => void;
  readonly onNarrativeChange: (patch: { report?: string; conclusion?: string }) => void;
}

/**
 * "Fill in the page itself" mode.
 *
 * The template is painted onto a canvas at its native resolution and transparent
 * inputs are positioned exactly over its cells, so the clinician types straight
 * onto the sheet. Every cell is entered from its right edge (Arabic document).
 * The free-text boxes expose a grab handle when `chrome` is on; dragging it (or
 * the arrow keys) resizes the box and the printed page along with it.
 */
export function EditableSheet(props: EditableSheetProps): JSX.Element {
  const {
    report,
    language,
    boxHeights,
    narrative,
    clinic,
    chrome = true,
    onBoxHeightsChange,
    onPatientChange,
    onFindingChange,
    onNarrativeChange,
  } = props;

  const pageRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ key: ResizableBoxKey; startY: number; startHeight: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [dragging, setDragging] = useState<ResizableBoxKey | null>(null);

  const findings = useMemo(
    () => new Map(report.findings.map((finding) => [finding.fieldId, finding.value])),
    [report.findings],
  );
  const hotspots = useMemo(() => templateHotspots({ boxHeights }), [boxHeights]);

  // Keep the overlay aligned with the sheet at every container width.
  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const measure = (): void => {
      const width = page.getBoundingClientRect().width;
      if (width > 0) setScale(width / TEMPLATE_WIDTH);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  // ------------------------------------------------------------- resizing
  const startDrag = useCallback(
    (key: ResizableBoxKey, event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
      dragState.current = { key, startY: event.clientY, startHeight: boxHeights[key] };
      setDragging(key);
    },
    [boxHeights],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const state = dragState.current;
      if (!state) return;
      const page = pageRef.current;
      if (!page) return;
      // Falls back to author units when the sheet has not been laid out yet.
      const displayWidth = page.getBoundingClientRect().width || TEMPLATE_WIDTH;
      const deltaAuthor = ((event.clientY - state.startY) / displayWidth) * TEMPLATE_WIDTH;
      const next = clampHeight(state.startHeight + deltaAuthor);
      if (next !== boxHeights[state.key]) onBoxHeightsChange({ ...boxHeights, [state.key]: next });
    },
    [boxHeights, onBoxHeightsChange],
  );

  const endDrag = useCallback(() => {
    dragState.current = null;
    setDragging(null);
  }, []);

  const nudge = useCallback(
    (key: ResizableBoxKey, delta: number) => {
      const next = clampHeight(boxHeights[key] + delta);
      if (next !== boxHeights[key]) onBoxHeightsChange({ ...boxHeights, [key]: next });
    },
    [boxHeights, onBoxHeightsChange],
  );

  // --------------------------------------------------------------- editing
  const setCell = useCallback(
    (key: HotspotKey, value: string) => {
      if (key.startsWith('field.')) {
        onFindingChange(key.slice('field.'.length), value);
        return;
      }
      if (key === 'patient.name') onPatientChange({ name: value });
      else if (key === 'patient.age') onPatientChange({ age: value });
      else if (key === 'patient.referredBy') onPatientChange({ referredBy: value });
      else if (key === 'patient.studyDate') onPatientChange({ studyDate: value });
    },
    [onFindingChange, onPatientChange],
  );

  const cellValue = (key: HotspotKey): string => {
    switch (key) {
      case 'patient.name':
        return report.patient.name;
      case 'patient.age':
        return report.patient.age;
      case 'patient.referredBy':
        return report.patient.referredBy;
      case 'patient.studyDate':
        return report.patient.studyDate;
      default:
        return findings.get(key.slice('field.'.length)) ?? '';
    }
  };

  const percent = (value: number, total: number): string => `${(value / total) * 100}%`;

  return (
    <div
      ref={pageRef}
      className={`sheet${dragging ? ' is-resizing' : ''}`}
      style={{ aspectRatio: `${TEMPLATE_WIDTH} / ${hotspots.pageHeight}` }}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <SheetCanvas
        report={report}
        boxHeights={boxHeights}
        narrative={narrative}
        clinic={clinic ?? DEFAULT_CLINIC_PROFILE}
      />

      {hotspots.cells.map((cell) => (
        <input
          key={cell.key}
          className={`sheet-cell align-${cell.align}${cell.kind === 'parameter' ? ' is-parameter' : ''}`}
          style={{
            left: percent(cell.box.x, TEMPLATE_WIDTH),
            top: percent(cell.box.y, hotspots.pageHeight),
            width: percent(cell.box.width, TEMPLATE_WIDTH),
            height: percent(cell.box.height, hotspots.pageHeight),
            fontSize: `${Math.max(9, cell.fontSizePx * scale)}px`,
          }}
          value={cellValue(cell.key)}
          aria-label={cell.label}
          inputMode={cell.key === 'patient.age' ? 'numeric' : 'text'}
          // The native picker keeps the stored ISO value valid; CSS anchors its
          // segments to the cell's right edge like every other entry.
          type={cell.key === 'patient.studyDate' ? 'date' : 'text'}
          onChange={(event) => setCell(cell.key, event.target.value)}
        />
      ))}

      <textarea
        className="sheet-cell sheet-text"
        style={{
          left: percent(hotspots.boxes.report.x, TEMPLATE_WIDTH),
          top: percent(hotspots.boxes.report.y, hotspots.pageHeight),
          width: percent(hotspots.boxes.report.width, TEMPLATE_WIDTH),
          height: percent(hotspots.boxes.report.height, hotspots.pageHeight),
        }}
        value={narrative.report}
        onChange={(event) => onNarrativeChange({ report: event.target.value })}
        aria-label={language === 'ar' ? 'التقرير' : 'Report'}
        dir="auto"
        placeholder={language === 'ar' ? 'اكتب التقرير هنا…' : 'Type the report here…'}
      />

      <textarea
        className="sheet-cell sheet-text"
        style={{
          left: percent(hotspots.boxes.conclusion.x, TEMPLATE_WIDTH),
          top: percent(hotspots.boxes.conclusion.y, hotspots.pageHeight),
          width: percent(hotspots.boxes.conclusion.width, TEMPLATE_WIDTH),
          height: percent(hotspots.boxes.conclusion.height, hotspots.pageHeight),
        }}
        value={narrative.conclusion}
        onChange={(event) => onNarrativeChange({ conclusion: event.target.value })}
        aria-label={language === 'ar' ? 'الاستنتاج' : 'Conclusion'}
        dir="auto"
        placeholder={language === 'ar' ? 'الاستنتاج…' : 'Conclusion…'}
      />

      {chrome
        ? hotspots.handles.map((handle) => (
            <div
              key={handle.key}
              className={`sheet-resize${dragging === handle.key ? ' is-active' : ''}`}
              style={{
                left: percent(handle.box.x, TEMPLATE_WIDTH),
                top: percent(handle.box.y + RESIZE.handleHeight / 2, hotspots.pageHeight),
                width: percent(handle.box.width, TEMPLATE_WIDTH),
              }}
              role="separator"
              aria-orientation="horizontal"
              aria-label={
                language === 'ar'
                  ? `تغيير ارتفاع ${handle.key === 'report' ? 'التقرير' : 'الاستنتاج'}`
                  : `Resize ${handle.key} area`
              }
              aria-valuenow={Math.round(handle.height)}
              aria-valuemin={RESIZE.minHeight}
              tabIndex={0}
              onPointerDown={(event) => startDrag(handle.key, event)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                const step = event.shiftKey ? RESIZE.pageStep : RESIZE.step;
                nudge(handle.key, event.key === 'ArrowDown' ? step : -step);
              }}
            >
              <span className="sheet-resize-grip" aria-hidden="true" />
            </div>
          ))
        : null}
    </div>
  );
}
