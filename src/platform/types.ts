/** Result of a save operation, ready to be shown to the clinician. */
export interface SaveResult {
  /** Human readable location (folder path, URI or "Downloads"). */
  readonly location: string;
  /** Optional absolute path usable by "open folder" actions. */
  readonly path?: string;
}

export interface SavedFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/**
 * Platform boundary. Every shell (browser, Capacitor Android, Electron) provides
 * one implementation, so the UI and core never branch on platform.
 */
export interface PlatformAdapter {
  readonly kind: 'browser' | 'android' | 'desktop';

  /** Saves a generated report (Word/PNG) and reports where it landed. */
  saveExport(fileName: string, bytes: Uint8Array, mimeType: string, doctorName?: string): Promise<SaveResult>;

  /**
   * Writes a generated report file into the app's archive folder without
   * prompting. This is the "Print saves the file automatically" path: no save
   * dialog, no share sheet — the copy simply lands where every export lands.
   */
  saveToArchive(fileName: string, bytes: Uint8Array, mimeType: string): Promise<SaveResult>;

  /** Opens the document/file picker and returns the picked file (or null). */
  pickFile(accept: string): Promise<SavedFile | null>;

  /** Saves a backup archive. */
  saveBackup(fileName: string, bytes: Uint8Array): Promise<SaveResult>;

  /**
   * Writes all files under a single folder chosen by the user (desktop/browser).
   * Returns the number of files written, or `null` when unsupported.
   */
  saveBatch?(files: readonly { path: string; bytes: Uint8Array }[]): Promise<number | null>;

  /** Opens a previously saved backup location (desktop only). */
  revealPath?(path: string): Promise<void>;

  /** Application version reported by the shell (desktop only). */
  appVersion?(): Promise<string>;
}

export class PlatformError extends Error {
  constructor(
    message: string,
    readonly code: 'cancelled' | 'unsupported' | 'permission' | 'io',
  ) {
    super(message);
    this.name = 'PlatformError';
  }
}
