import { sanitiseSegment } from '@/core/paths';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { PlatformError, type PlatformAdapter, type SaveResult, type SavedFile } from './types';

const EXPORT_FOLDER = 'EchoReportStudio';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // Chunked conversion avoids "Maximum call stack size exceeded" on large images.
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * Android adapter built on Capacitor.
 *
 * Reports are written to the app's Documents folder (private, no permissions
 * needed) and then offered through the system share sheet so the clinician can
 * send them to WhatsApp/Drive or open them in Word. That two-step flow is the
 * only reliable way to hand a file to another app on Android 10+ without
 * requesting broad storage permissions.
 */
export class CapacitorAdapter implements PlatformAdapter {
  readonly kind = 'android' as const;

  static isAvailable(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  }

  async saveExport(
    fileName: string,
    bytes: Uint8Array,
    _mimeType: string,
    doctorName = EXPORT_FOLDER,
  ): Promise<SaveResult> {
    const folder = sanitiseSegment(doctorName, EXPORT_FOLDER).replace(/^\.+$/, EXPORT_FOLDER);
    return this.writeAndShare(fileName, bytes, folder);
  }

  async saveBackup(fileName: string, bytes: Uint8Array): Promise<SaveResult> {
    return this.writeAndShare(fileName, bytes);
  }

  private async writeAndShare(
    fileName: string,
    bytes: Uint8Array,
    folder = EXPORT_FOLDER,
  ): Promise<SaveResult> {
    try {
      await Filesystem.mkdir({ path: folder, directory: Directory.Documents, recursive: true }).catch(
        () => undefined,
      );
      const result = await Filesystem.writeFile({
        path: `${folder}/${fileName}`,
        data: toBase64(bytes),
        directory: Directory.Documents,
        recursive: true,
      });
      await Share.share({
        title: fileName,
        url: result.uri,
        dialogTitle: 'Share report',
      }).catch(() => undefined);
      return { location: `Documents/${folder}`, path: result.uri };
    } catch (error) {
      throw new PlatformError(`android-write-failed:${String(error)}`, 'io');
    }
  }

  async pickFile(_accept: string): Promise<SavedFile | null> {
    // Capacitor's Filesystem has no document picker contract; importing a backup
    // on Android goes through the paste/file URI route in the UI instead.
    throw new PlatformError('file-picker-unsupported', 'unsupported');
  }

  /** Reads a backup previously written by this app (used by the import screen). */
  async readFromDocuments(fileName: string): Promise<SavedFile | null> {
    try {
      const result = await Filesystem.readFile({
        path: `${EXPORT_FOLDER}/${fileName}`,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
      });
      if (typeof result.data !== 'string') return null;
      return { name: fileName, bytes: fromBase64(result.data) };
    } catch {
      return null;
    }
  }
}
