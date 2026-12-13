import { useEffect, useRef } from 'react';
import { formatValue, summaryFields } from '@/core/panel';
import type { EchoReport } from '@/core/report';
import { assessSeverity } from '@/core/severity';
import { bannerHeightFor, clampScale, computeReportLayout, paintReport } from '@/core/render';
import { loadBanner } from '@/services/exportImage';
import { formatStudyDate } from '@/ui/formatDate';
import { t, type Language } from '@/ui/i18n';

export interface ReportPreviewProps {
  readonly report: EchoReport;
  readonly language: Language;
  readonly scale: number;
}

/**
 * Live preview of the printed sheet.
 *
 * The preview paints the *same* layout object that the high-resolution export
 * uses (`computeReportLayout` + `paintReport`), so what the clinician sees is
 * what lands in the PNG. It renders at 1× for speed; the export re-paints the
 * identical layout at up to 4×.
 */
export function ReportPreview({ report, language, scale }: ReportPreviewProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    void (async () => {
      const banner = await loadBanner();
      if (cancelled) return;
      const layout = computeReportLayout(report, {
        language,
        headerHeight: banner ? bannerHeightFor(banner) : 0,
      });
      canvas.width = layout.width;
      canvas.height = layout.height;
      canvas.style.width = '100%';
      canvas.style.height = 'auto';
      paintReport(context, report, layout, { scale: 1, language });
      if (banner) {
        const height = bannerHeightFor(banner);
        context.drawImage(banner, 56, 48, layout.width - 112, height);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [report, language, scale]);

  return (
    <div className="preview">
      <div className="preview-toolbar">
        <span className="muted">
          {t('preview', language)} · {clampScale(scale)}× ({(clampScale(scale) * 96).toFixed(0)} dpi)
        </span>
      </div>
      <div className="preview-page">
        <canvas ref={canvasRef} aria-label={t('documentTitle', language)} role="img" />
      </div>
      <table className="preview-summary">
        <caption>{t('parameters', language)}</caption>
        <tbody>
          {summaryFields(report.filterId).map((field) => {
            const finding = report.findings.find((item) => item.fieldId === field.id);
            const value = finding?.value ?? '';
            const severity = assessSeverity(field, value);
            const abnormal = severity !== null && severity.severity !== 'normal';
            return (
              <tr key={field.id} className={abnormal ? 'is-abnormal' : undefined}>
                <th scope="row">{language === 'ar' ? field.labelAr : field.labelEn}</th>
                <td>
                  {value === '' ? '—' : `${formatValue(field, value)} ${field.unit}`}
                  {abnormal && severity ? <span className="severity-badge">{severity.labelEn}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>
              {t('date', language)}: {formatStudyDate(report.patient.studyDate, language)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
