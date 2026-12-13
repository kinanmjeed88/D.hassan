import { computeReportLayout } from '@/core/render/reportLayout';
import { bannerHeightFor, clampScale, paintReport } from '@/core/render/paintReport';
import type { EchoReport } from '@/core/report';

export const BANNER_URL = 'clinic-header.png';

export interface ImageExportOptions {
  /** 1–4 multiplier; 3 gives ≈288 dpi for an A4 sheet. */
  readonly scale?: number;
  readonly format?: 'png' | 'jpg';
  readonly language?: 'en' | 'ar';
  /** Banner image; loaded from `BANNER_URL` when omitted. */
  readonly banner?: HTMLImageElement | null;
  /** Quality for JPEG output (0–1). */
  readonly quality?: number;
}

export interface RenderedImage {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  readonly dataUrl: string;
}

/**
 * Renders a report to a high-resolution bitmap.
 *
 * A single tall canvas is used instead of pagination: Word/Obsidian users print
 * or embed the sheet, and one continuous page avoids duplicated headers and
 * clipping artefacts across page breaks.
 */
export async function renderReportImage(
  report: EchoReport,
  options: ImageExportOptions = {},
): Promise<RenderedImage> {
  const scale = clampScale(options.scale ?? 3);
  const format = options.format ?? 'png';
  const language = options.language ?? 'en';
  const banner = options.banner === undefined ? await loadBanner() : options.banner;

  const layout = computeReportLayout(report, {
    language,
    headerHeight: banner ? bannerHeightFor(banner) : 0,
  });

  const width = Math.round(layout.width * scale);
  const height = Math.round(layout.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas-unavailable');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);

  if (banner) {
    drawBanner(context, banner, scale);
  }

  paintReport(context, report, layout, { scale, language, background: '#ffffff' });

  const dataUrl = canvas.toDataURL(format === 'jpg' ? 'image/jpeg' : 'image/png', options.quality ?? 0.95);
  const blob = await dataUrlToBlob(dataUrl);
  return { blob, width, height, dataUrl };
}

function drawBanner(context: CanvasRenderingContext2D, banner: HTMLImageElement, scale: number): void {
  const height = bannerHeightFor(banner);
  const width = 794 - 112;
  context.drawImage(banner, 56 * scale, 48 * scale, width * scale, height * scale);
}

let bannerCache: Promise<HTMLImageElement | null> | null = null;

/** Upper bound for the banner fetch so an export can never hang on an image. */
export const BANNER_TIMEOUT_MS = 2500;

/**
 * Loads the clinic banner once per session; a failure (or a slow/missing file)
 * degrades to the text header. The timeout matters: exports await this promise,
 * so a stalled image request would otherwise block Word/PNG generation.
 */
export function loadBanner(timeoutMs: number = BANNER_TIMEOUT_MS): Promise<HTMLImageElement | null> {
  bannerCache ??= new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (value: HTMLImageElement | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    const image = new Image();
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    try {
      image.src = new URL(BANNER_URL, document.baseURI).href;
    } catch {
      finish(null);
    }
  });
  return bannerCache;
}

/** Test/seam helper. */
export function resetBannerCache(): void {
  bannerCache = null;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const [header, payload] = dataUrl.split(',');
  if (!header || payload === undefined) throw new Error('invalid-data-url');
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'application/octet-stream';
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}

export function blobToUint8(blob: Blob): Promise<Uint8Array> {
  return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
}
