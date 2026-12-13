export { computeReportLayout, PAGE_WIDTH, formatDate, wrapText, truncate } from './reportLayout';
export type { LayoutBlock, ReportLayout, LineBlock, RectBlock, TextBlock } from './reportLayout';
export {
  paintReport,
  renderReportToCanvas,
  clampScale,
  bannerHeightFor,
  MIN_SCALE,
  MAX_SCALE,
} from './paintReport';
export type { CanvasLike, CanvasImageLike, PaintOptions } from './paintReport';
