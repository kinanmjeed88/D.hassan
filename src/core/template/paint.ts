import type { LineBlock, RectBlock, TemplateLayout, TextBlock } from './layout';

/**
 * Structural subset of `CanvasRenderingContext2D` used by the painter.
 * Keeping it structural lets the same code paint a DOM canvas, an
 * `OffscreenCanvas`, and a recording stub in tests.
 */
export interface Canvas2D {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  direction: CanvasDirection;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
}

export const PAPER = '#ffffff';

export interface PaintTemplateOptions {
  /** Integer/half multiplier. 1 = on-screen A4 preview, 3 ≈ 288 dpi. */
  readonly scale?: number;
  readonly paper?: string;
}

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(scale * 10) / 10));
}

/**
 * Paints a template layout.
 *
 * Arabic runs are written with `direction = 'rtl'` and `textAlign = 'center'`
 * (centred header) or `'right'` (labels), so the browser shapes and orders the
 * glyphs correctly instead of painting isolated letters.
 */
export function paintTemplate(
  context: Canvas2D,
  layout: TemplateLayout,
  options: PaintTemplateOptions = {},
): void {
  const scale = clampScale(options.scale ?? 1);
  const paper = options.paper ?? PAPER;

  context.save();
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = paper;
  context.fillRect(0, 0, layout.width, layout.height);

  for (const block of layout.blocks) {
    paintBlock(context, block);
  }

  context.restore();
}

function paintBlock(context: Canvas2D, block: TemplateLayout['blocks'][number]): void {
  switch (block.kind) {
    case 'rect':
      paintRect(context, block);
      return;
    case 'line':
      paintLine(context, block);
      return;
    case 'text':
      paintText(context, block);
      return;
    default: {
      const exhaustive: never = block;
      throw new Error(`Unsupported block ${JSON.stringify(exhaustive)}`);
    }
  }
}

function paintRect(context: Canvas2D, block: RectBlock): void {
  if (block.fill) {
    context.fillStyle = block.fill;
    context.fillRect(block.x, block.y, block.width, block.height);
  }
  if (!block.stroke) return;
  // Strokes are centred on the path, which would smear a 3 px border over 5 px
  // and make it blurry at 1×. Painting the four sides as integer-edge rectangles
  // keeps every border exactly as wide as the reference sheet, and the rect's
  // bounds stay the outer edge of the rule.
  const weight = Math.max(1, Math.round(block.lineWidth ?? 2));
  // `width`/`height` are outer extents, so the trailing rules sit one pixel
  // inside the far edge to keep the band the measured thickness.
  const x0 = Math.round(block.x);
  const y0 = Math.round(block.y);
  const x1 = Math.round(block.x + block.width);
  const y1 = Math.round(block.y + block.height);
  const edges: [number, number, number, number][] = [
    [x0, y0, x1 - x0, weight],
    [x0, y1 - weight, x1 - x0, weight],
    [x0, y0, weight, y1 - y0],
    [x1 - weight, y0, weight, y1 - y0],
  ];
  context.fillStyle = block.stroke;
  for (const [x, y, width, height] of edges) context.fillRect(x, y, width, height);
}

function paintLine(context: Canvas2D, block: LineBlock): void {
  const weight = Math.max(1, Math.round(block.width));
  const colour = block.color;
  context.fillStyle = colour;

  // Snapped to whole pixels so a 3 px rule covers exactly 3 raster rows instead
  // of spreading over 4 with soft edges — this is what keeps the sheet crisp at
  // 1× (screen) and clean at 4× (export).
  if (Math.abs(block.x1 - block.x2) <= Math.abs(block.y1 - block.y2)) {
    const left = Math.round(block.x1);
    const top = Math.round(Math.min(block.y1, block.y2));
    const bottom = Math.round(Math.max(block.y1, block.y2));
    context.fillRect(left, top, weight, Math.max(1, bottom - top));
    return;
  }
  const top = Math.round(block.y1);
  const left = Math.round(Math.min(block.x1, block.x2));
  const right = Math.round(Math.max(block.x1, block.x2));
  context.fillRect(left, top, Math.max(1, right - left), weight);
}

function paintText(context: Canvas2D, block: TextBlock): void {
  context.fillStyle = '#111111';
  const weight = block.weight === 'bold' ? '700' : '400';
  // Arabic must be shaped right-to-left; set the paragraph direction explicitly
  // so the browser performs bidi resolution instead of painting raw order.
  context.direction = block.rtl ? 'rtl' : 'ltr';
  context.textAlign = block.align;
  context.textBaseline = 'alphabetic';

  let size = block.size;
  if (block.fitWidth && block.fitWidth > 0) {
    // The reference sheet fits each header run to a measured ink width. Measure
    // with the real font, then scale so the same page is produced everywhere.
    context.font = `${weight} ${size}px ${block.font}`;
    const measured = context.measureText(block.text).width;
    if (measured > 0) {
      const ratio = block.fitWidth / measured;
      // Guard against absurd scaling if a platform falls back to a bitmap font.
      const bounded = Math.min(2.2, Math.max(0.55, ratio));
      size = Math.round(size * bounded * 10) / 10;
    }
  }

  context.font = `${weight} ${size}px ${block.font}`;
  context.fillText(block.text, block.x, block.y);
  context.direction = 'ltr';
}

/** Human-readable page dimensions for a given scale (used in the UI). */
export function exportSize(
  layout: TemplateLayout,
  scale: number,
): { width: number; height: number; dpi: number } {
  const clamped = clampScale(scale);
  return {
    width: Math.round(layout.width * clamped),
    height: Math.round(layout.height * clamped),
    dpi: Math.round(167.6 * clamped),
  };
}
