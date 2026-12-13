import { computeReportLayout, PAGE_WIDTH, type LayoutBlock, type ReportLayout } from './reportLayout';
import type { EchoReport } from '@/core/report';

/** Structural subset of `CanvasRenderingContext2D` used by the painter. */
export interface CanvasLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  roundRect?(x: number, y: number, width: number, height: number, radii?: number | number[]): void;
}

export interface PaintOptions {
  /** Integer multiplier for print quality. 3 → 2382 px wide (≈288 dpi for A4). */
  readonly scale?: number;
  readonly language?: 'en' | 'ar';
  /**
   * Clinic banner drawn at the top of the page. The painter reserves the space;
   * the platform adapter draws the bitmap (canvas `drawImage` is not part of
   * `CanvasLike` so the core stays dependency free).
   */
  readonly banner?: CanvasImageLike | null;
  /** Background colour; white keeps the sheet printer friendly. */
  readonly background?: string;
}

export interface CanvasImageLike {
  readonly width: number;
  readonly height: number;
}

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 3;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(scale * 10) / 10));
}

/** Banner height in layout units for an image with the given aspect ratio. */
export function bannerHeightFor(image: CanvasImageLike | null | undefined): number {
  if (!image || image.width <= 0) return 0;
  const width = PAGE_WIDTH - 112;
  return Math.round((image.height / image.width) * width);
}

/**
 * Paints a report onto any canvas-like surface.
 *
 * Returns the layout that was painted so callers can size the canvas
 * (`layout.width × scale`, `layout.height × scale`) *before* calling this.
 * The painter never allocates the canvas itself: the same function serves the
 * DOM, `OffscreenCanvas` and tests.
 */
export function paintReport(
  context: CanvasLike,
  report: EchoReport,
  layout: ReportLayout,
  options: PaintOptions = {},
): void {
  const scale = clampScale(options.scale ?? 3);
  const background = options.background ?? '#ffffff';

  context.save();
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = background;
  context.fillRect(0, 0, layout.width, layout.height);

  for (const block of layout.blocks) {
    paintBlock(context, block);
  }
  context.restore();
}

function paintBlock(context: CanvasLike, block: LayoutBlock): void {
  switch (block.kind) {
    case 'rect': {
      if (block.fill) {
        context.fillStyle = block.fill;
        context.fillRect(block.x, block.y, block.width, block.height);
      }
      if (block.stroke) {
        context.strokeStyle = block.stroke;
        context.lineWidth = block.lineWidth ?? 1;
        context.strokeRect(block.x, block.y, block.width, block.height);
      }
      return;
    }
    case 'line': {
      context.strokeStyle = block.color;
      context.lineWidth = block.width;
      context.beginPath();
      context.moveTo(block.x1, block.y1);
      context.lineTo(block.x2, block.y2);
      context.stroke();
      return;
    }
    case 'text': {
      context.fillStyle = block.color;
      context.font = `${block.weight === 'bold' ? '700' : '400'} ${block.size}px ${block.font ?? 'Arial, Helvetica, sans-serif'}`;
      context.textAlign = block.align === 'center' ? 'center' : block.align === 'right' ? 'right' : 'left';
      context.textBaseline = 'alphabetic';
      context.fillText(block.text, block.x, block.y);
      return;
    }
    default: {
      const exhaustive: never = block;
      throw new Error(`Unhandled block: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** Convenience: layout + paint against a supplied context of matching size. */
export function renderReportToCanvas(
  context: CanvasLike,
  report: EchoReport,
  options: PaintOptions = {},
): ReportLayout {
  const layout = computeReportLayout(report, {
    language: options.language ?? 'en',
    headerHeight: options.banner ? bannerHeightFor(options.banner) : 0,
  });
  paintReport(context, report, layout, options);
  return layout;
}
