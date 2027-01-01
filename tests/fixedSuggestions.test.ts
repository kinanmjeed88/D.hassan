import { describe, expect, it } from 'vitest';
import { matchByPrefix, normaliseWord, partialWordBefore, SUGGESTION_MIN_PREFIX } from '@/core/suggestions';
import { FIXED_CONCLUSION_SUGGESTIONS, suggestConclusions } from '@/data/conclusions';
import { toLatinDigits } from '@/core/digits';

describe('prefix suggestions', () => {
  it('opens from a single typed letter', () => {
    expect(SUGGESTION_MIN_PREFIX).toBe(1);
    expect(matchByPrefix(['Mild LVH', 'Mild LV systolic dysfunction'], 'M')).toEqual([
      'Mild LVH',
      'Mild LV systolic dysfunction',
    ]);
  });

  it('matches case-insensitively and keeps the list order', () => {
    // Deliberately not alphabetical: the fixed list keeps its written order.
    expect(matchByPrefix(FIXED_CONCLUSION_SUGGESTIONS, 'm')).toEqual([
      'Moderate LV systolic dysfunction',
      'Mild LV systolic dysfunction',
      'Mild LVH',
    ]);
    expect(normaliseWord('  Mild ')).toBe('mild');
  });

  it('never offers the fragment itself back', () => {
    expect(matchByPrefix(['Normal resting echo study'], 'normal resting echo study')).toEqual([]);
  });

  it('narrows as the fragment grows and caps the result count', () => {
    expect(suggestConclusions('well seated')).toEqual([
      'Well seated and functional mitral prosthetic valve',
      'Well seated and functional aortic prosthetic valve',
    ]);
    expect(suggestConclusions('well seated and functional a')).toEqual([
      'Well seated and functional aortic prosthetic valve',
    ]);
    expect(matchByPrefix(FIXED_CONCLUSION_SUGGESTIONS, 'h', 2)).toEqual([
      'Hypertensive heart disease',
      'High probability of pulmonary hypertension',
    ]);
  });

  it('answers nothing for an empty fragment', () => {
    expect(suggestConclusions('')).toEqual([]);
    expect(suggestConclusions('x')).toEqual([]);
  });

  it('reads the word fragment left of the caret', () => {
    expect(partialWordBefore('mild regu', 9)).toEqual({ start: 5, end: 9, word: 'regu' });
    // A caret right after a space (or at the start) opens no suggestions.
    expect(partialWordBefore('mild ', 5).word).toBe('');
    expect(partialWordBefore('mild ', 5).start).toBe(5);
    // Arabic letters are word characters too.
    expect(partialWordBefore('ضغط', 3).word).toBe('ضغط');
    expect(partialWordBefore('ضغط', 2).word).toBe('ضغ');
  });
});

describe('fixed conclusion list', () => {
  it('ships exactly the twelve agreed phrases in the agreed order', () => {
    expect([...FIXED_CONCLUSION_SUGGESTIONS]).toEqual([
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
    ]);
  });
});

describe('latin digit folding', () => {
  it('folds Arabic-Indic and Persian digits to Latin digits', () => {
    expect(toLatinDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(toLatinDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(toLatinDigits('65')).toBe('65');
    expect(toLatinDigits('12a٣')).toBe('12a3');
  });

  it('folds the Arabic decimal marker and drops the thousands separator', () => {
    expect(toLatinDigits('١٢٫٥')).toBe('12.5');
    expect(toLatinDigits('١٬٢٣٤')).toBe('1234');
    expect(toLatinDigits('٦٥٫٥')).toBe('65.5');
  });
});
