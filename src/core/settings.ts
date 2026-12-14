/** Persisted application settings with defaults and defensive parsing. */

import { clinicProfileToRecord, normaliseClinicProfile, type ClinicProfile } from './clinic';

export type Language = 'en' | 'ar';
export type ExportFormat = 'docx' | 'png' | 'jpg';

export interface AppSettings {
  language: Language;
  /** Pixel ratio applied to the rendered report before it is rasterised. */
  imageScale: number;
  imageFormat: ExportFormat;
  /** Include patient name in exported file names. */
  includePatientNameInFileName: boolean;
  /** Automatically save a report copy when exporting. */
  autoSaveOnExport: boolean;
  /** Remember the last used filter across sessions. */
  rememberLastFilter: boolean;
  lastFilterId: string | null;
  /** Doctor / clinic identity printed on every report (editable in Settings). */
  clinic: ClinicProfile;
}

export const IMAGE_SCALE_MIN = 1;
export const IMAGE_SCALE_MAX = 4;

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  imageScale: 3,
  imageFormat: 'png',
  includePatientNameInFileName: true,
  autoSaveOnExport: true,
  rememberLastFilter: true,
  lastFilterId: null,
  clinic: normaliseClinicProfile(null),
};

function pickLanguage(value: unknown): Language {
  return value === 'ar' || value === 'en' ? value : DEFAULT_SETTINGS.language;
}

function pickScale(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_SETTINGS.imageScale;
  return Math.min(IMAGE_SCALE_MAX, Math.max(IMAGE_SCALE_MIN, Math.round(numeric * 10) / 10));
}

/**
 * Merges untrusted persisted values over the defaults. Unknown keys are dropped
 * and out-of-range values are clamped so a corrupted settings row can never break
 * rendering or produce gigapixel exports.
 */
export function normaliseSettings(input: unknown): AppSettings {
  if (typeof input !== 'object' || input === null) return { ...DEFAULT_SETTINGS };
  const record = input as Record<string, unknown>;
  const format = record['imageFormat'];
  return {
    language: pickLanguage(record['language']),
    imageScale: pickScale(record['imageScale']),
    imageFormat: format === 'jpg' || format === 'png' ? format : DEFAULT_SETTINGS.imageFormat,
    includePatientNameInFileName: boolOr(record['includePatientNameInFileName'], true),
    autoSaveOnExport: boolOr(record['autoSaveOnExport'], true),
    rememberLastFilter: boolOr(record['rememberLastFilter'], true),
    lastFilterId: typeof record['lastFilterId'] === 'string' ? record['lastFilterId'] : null,
    clinic: normaliseClinicProfile(record['clinic']),
  };
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Serialisable settings for backups (stable key order helps diffing).
 * The clinic profile is flattened through its own serialiser so nested values
 * are copied by value rather than by reference.
 */
export function settingsToRecord(settings: AppSettings): Record<string, unknown> {
  return { ...settings, clinic: clinicProfileToRecord(settings.clinic) };
}
