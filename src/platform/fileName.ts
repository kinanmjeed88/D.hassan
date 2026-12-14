import type { EchoReport } from '@/core/report';
import { sanitiseSegment } from '@/core/paths';
import type { AppSettings } from '@/core/settings';

/**
 * Builds the user-facing export file name.
 *
 * `2026-03-14_Ahmad-Ali_EchoReport.docx` — date first so a plain folder listing
 * is already chronological; the patient name is included unless the clinician
 * turned it off for privacy.
 */
export function exportFileName(
  report: EchoReport,
  extension: 'docx' | 'png' | 'jpg' | 'zip',
  settings?: Pick<AppSettings, 'includePatientNameInFileName'>,
): string {
  const parts = [report.patient.studyDate || 'undated'];
  if (settings?.includePatientNameInFileName !== false) {
    parts.push(sanitiseSegment(report.patient.name, 'patient').replace(/\s+/g, '-'));
  }
  parts.push('EchoReport');
  const shortId = report.id.replace(/-/g, '').slice(0, 6);
  return `${parts.join('_')}_${shortId}.${extension}`;
}

export function backupFileName(now: Date = new Date()): string {
  const stamp = [
    now.getFullYear(),
    `${now.getMonth() + 1}`.padStart(2, '0'),
    `${now.getDate()}`.padStart(2, '0'),
    `${now.getHours()}`.padStart(2, '0'),
    `${now.getMinutes()}`.padStart(2, '0'),
  ].join('-');
  return `echo-backup_${stamp}.zip`;
}
