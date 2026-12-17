import { PlatformError, type PlatformAdapter, type SaveResult, type SavedFile } from './types';

/** Turns bytes into an object URL that is revoked once the download starts. */
function downloadBytes(bytes: Uint8Array, fileName: string, mimeType: string): void {
  const blob = new Blob([bytes as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    // Revoking immediately can cancel the download in some Chromium builds.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

export function pickFileWithInput(accept: string): Promise<SavedFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    document.body.append(input);

    const cleanup = (): void => {
      input.remove();
    };

    input.addEventListener(
      'change',
      async () => {
        const file = input.files?.[0];
        if (!file) {
          cleanup();
          resolve(null);
          return;
        }
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          cleanup();
          resolve({ name: file.name, bytes });
        } catch (error) {
          cleanup();
          reject(new PlatformError(`read-failed:${String(error)}`, 'io'));
        }
      },
      { once: true },
    );

    // `cancel` is supported in modern Chromium/Firefox; when it is missing the
    // promise simply stays pending until the user picks a file.
    input.addEventListener('cancel', () => {
      cleanup();
      resolve(null);
    });

    input.click();
  });
}

/**
 * Browser adapter: downloads via the File System Access API when available
 * (desktop Chrome/Edge — the Electron-less Windows fallback) and falls back to
 * a plain anchor download elsewhere.
 */
export class BrowserAdapter implements PlatformAdapter {
  readonly kind = 'browser' as const;

  async saveExport(fileName: string, bytes: Uint8Array, mimeType: string): Promise<SaveResult> {
    downloadBytes(bytes, fileName, mimeType);
    return { location: 'Downloads' };
  }

  async saveBackup(fileName: string, bytes: Uint8Array): Promise<SaveResult> {
    downloadBytes(bytes, fileName, 'application/zip');
    return { location: 'Downloads' };
  }

  async pickFile(accept: string): Promise<SavedFile | null> {
    return pickFileWithInput(accept);
  }

  async print(): Promise<void> {
    printPage();
  }
}

/**
 * Opens the system print dialog for the current page.
 *
 * Shared by every WebView-based shell; the call blocks until the dialog closes,
 * exactly like the browser's own Ctrl+P.
 */
export function printPage(): void {
  try {
    window.print();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new PlatformError(message || 'printing unavailable', 'io');
  }
}
