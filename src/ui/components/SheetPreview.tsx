import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { EchoReport } from '@/core/report';
import { DEFAULT_CLINIC_PROFILE, type ClinicProfile } from '@/core/clinic';
import { TEMPLATE_WIDTH } from '@/core/template/geometry';
import { templateHotspots } from '@/core/template/hotspots';
import { SheetCanvas } from '@/ui/components/EditableSheet';
import type { BoxHeights } from '@/ui/components/EditableSheet';
import { setPrintPreviewPainter } from '@/ui/printPreview';

export interface SheetPreviewProps {
  readonly report: EchoReport;
  readonly boxHeights: BoxHeights;
  readonly clinic?: ClinicProfile;
}

/**
 * The printed page as a plain image: no inputs, no handles, no hints.
 *
 * This is the default reading view — the clinician sees exactly what will be
 * exported and opts into editing (page or form) from the action bar.
 *
 * The preview paints **on demand**, never on every keystroke: repainting a full
 * A4 canvas while the clinician types stalled the main thread on Android and
 * desynced the keyboard's IME (Backspace stopped deleting in every field).
 * It paints when a print is requested (`refreshPrintPreview()` / `beforeprint`)
 * and a trailing debounce keeps it roughly current between prints.
 */
export function SheetPreview({ report, boxHeights, clinic }: SheetPreviewProps): JSX.Element {
  const { pageHeight } = templateHotspots({ boxHeights });

  // Latest props, kept out of the painted snapshot: typing updates the ref but
  // not the canvas — only a paint request does.
  const profile = clinic ?? DEFAULT_CLINIC_PROFILE;
  const latest = useRef({ report, boxHeights, clinic: profile });
  latest.current = { report, boxHeights, clinic: profile };

  const [painted, setPainted] = useState(latest.current);

  useEffect(() => {
    // Synchronous paint: by the time this returns, the print canvas carries the
    // report currently on screen (Android's print adapter reads the live DOM
    // and does not fire beforeprint; browser/Electron do — hence the listener).
    const paint = (): void => {
      flushSync(() => setPainted({ ...latest.current }));
    };
    setPrintPreviewPainter(paint);
    window.addEventListener('beforeprint', paint);
    return () => {
      setPrintPreviewPainter(null);
      window.removeEventListener('beforeprint', paint);
    };
  }, []);

  // Trailing keep-fresh: coalesce a typing burst into one background paint.
  useEffect(() => {
    const timer = setTimeout(() => setPainted({ ...latest.current }), 400);
    return () => clearTimeout(timer);
  }, [report, boxHeights, clinic]);

  return (
    <div
      className="sheet sheet-readonly"
      data-testid="sheet-image"
      // The page is one A4 sheet, always (see `pageHeight`).
      data-page-size="a4"
      style={{ aspectRatio: `${TEMPLATE_WIDTH} / ${pageHeight}` }}
    >
      <SheetCanvas report={painted.report} boxHeights={painted.boxHeights} clinic={painted.clinic} />
    </div>
  );
}
