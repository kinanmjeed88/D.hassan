import type { EchoReport } from '@/core/report';
import { TEMPLATE_WIDTH } from '@/core/template/geometry';
import { templateHotspots } from '@/core/template/hotspots';
import { SheetCanvas } from '@/ui/components/EditableSheet';
import type { BoxHeights } from '@/ui/components/EditableSheet';
import type { Language } from '@/ui/i18n';

export interface SheetPreviewProps {
  readonly report: EchoReport;
  readonly boxHeights: BoxHeights;
  readonly language: Language;
}

/**
 * Read-only preview of the finished sheet, used by the form-only mode so that
 * mode keeps exactly the controls it had before — no extra inputs are added to
 * the page, the printed result is only shown.
 */
export function SheetPreview({ report, boxHeights }: SheetPreviewProps): JSX.Element {
  const { pageHeight } = templateHotspots({ boxHeights });
  return (
    <div className="sheet sheet-readonly" style={{ aspectRatio: `${TEMPLATE_WIDTH} / ${pageHeight}` }}>
      <SheetCanvas
        report={report}
        boxHeights={boxHeights}
        narrative={{ report: report.reportText, conclusion: report.conclusion }}
      />
    </div>
  );
}
