/**
 * The fixed conclusion phrases offered by the Conclusion box.
 *
 * By request the conclusion no longer learns or stores the clinician's words:
 * it answers the first typed letter from this signed list instead, in the exact
 * order below (the order the clinician wrote them down). Nothing here is ever
 * persisted — the list ships with the app.
 */
import { matchByPrefix } from '@/core/suggestions';

export const FIXED_CONCLUSION_SUGGESTIONS: readonly string[] = [
  'Normal resting echo study',
  'Hypertensive heart disease',
  'Ischemic heart disease',
  'Severe LV systolic dysfunction',
  'Moderate LV systolic dysfunction',
  'Mild LV systolic dysfunction',
  'High probability of pulmonary hypertension',
  'Low probability of pulmonary hypertension',
  'Intermediate probability of pulmonary hypertension',
  'Well seated and functional mitral prosthetic valve',
  'Well seated and functional aortic prosthetic valve',
  'Mild LVH',
];

/** Fixed suggestions for the fragment being typed, in the list's own order. */
export function suggestConclusions(prefix: string): string[] {
  return matchByPrefix(FIXED_CONCLUSION_SUGGESTIONS, prefix);
}
