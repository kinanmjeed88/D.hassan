import { describe, expect, it } from 'vitest';
import { capitaliseFor, convertEntryKeys, convertTypedKeys } from '@/core/keymap';
import { richTextOf } from '@/core/richText';

describe('Shift/CapsLock rule (English XOR)', () => {
  it('capitalises on either modifier alone and lower-cases when both are held', () => {
    expect(capitaliseFor(false, false)).toBe(false);
    expect(capitaliseFor(true, false)).toBe(true);
    expect(capitaliseFor(false, true)).toBe(true);
    // Both together behaves like the English keyboard: lower case.
    expect(capitaliseFor(true, true)).toBe(false);
  });
});

describe('keyboard folding (Arabic 101 ↔ QWERTY)', () => {
  it('writes Arabic from an English keyboard, letter by letter', () => {
    // ا ح م د sit on H P L ] — exactly where the Arabic layout puts them.
    expect(convertEntryKeys('hpl]', 'ar').text).toBe('احمد');
    expect(convertEntryKeys('fghg', 'ar').text).toBe('بلال');
    // Capitals are the same physical keys: Arabic has no letter case.
    expect(convertEntryKeys('HPL]', 'ar').text).toBe('احمد');
  });

  it('writes English from an Arabic keyboard (round trip)', () => {
    const toArabic = convertEntryKeys('bilateral', 'ar').text;
    expect(convertEntryKeys(toArabic, 'en').text).toBe('bilateral');
    expect(convertEntryKeys('احمد', 'en').text).toBe('hpl]');
  });

  it('folds the لا ligature back to its single key', () => {
    expect(convertEntryKeys('لا', 'en').text).toBe('b');
    // The shifted lam ligatures are Shift+T / Shift+G / Shift+B.
    expect(convertEntryKeys('لإ', 'en').text).toBe('T');
    expect(convertEntryKeys('لأ', 'en').text).toBe('G');
    expect(convertEntryKeys('لآ', 'en').text).toBe('B');
    expect(convertEntryKeys('b', 'ar').text).toBe('لا');
    // A whole-string fold reads every ل+ا pair as the B key (f+g+h+g typed as
    // one paste). The editor folds per keystroke instead, so typing ب ل ا ل
    // key by key still lands f g h g — see convertTypedKeys.
    expect(convertEntryKeys('بلال', 'en').text).toBe('fbg');
    expect(convertTypedKeys(richTextOf('اهلا'), 'اه', 'en').rich.text.endsWith('b')).toBe(true);
    expect(convertTypedKeys(richTextOf('اهل'), 'اه', 'en').rich.text.endsWith('g')).toBe(true);
  });

  it('keeps the capital a shifted Arabic key intended', () => {
    // Shift+N types آ (English: N), Shift+H types أ (English: H).
    expect(convertEntryKeys('آخ', 'en').text).toBe('No');
    expect(convertEntryKeys('أ', 'en').text).toBe('H');
    expect(convertEntryKeys('إ', 'en').text).toBe('Y');
    // Harakat share their keys with letters: Shift+Q is fatha in Arabic, Q in English.
    expect(convertEntryKeys('مَ', 'en').text).toBe('lQ');
    expect(convertEntryKeys('ـ', 'en').text).toBe('J');
  });

  it('maps Arabic punctuation to its English key and folds Arabic digits', () => {
    expect(convertEntryKeys('؟', 'en').text).toBe('?');
    expect(convertEntryKeys('،', 'en').text).toBe('K');
    expect(convertEntryKeys('٥٤', 'en').text).toBe('54');
    expect(convertEntryKeys('١٢٫٥', 'en').text).toBe('12.5');
  });

  it('leaves digits, spaces and already-correct script untouched', () => {
    expect(convertEntryKeys('58 %', 'en').text).toBe('58 %');
    expect(convertEntryKeys('Normal LV', 'en').text).toBe('Normal LV');
    expect(convertEntryKeys('احمد علي', 'ar').text).toBe('احمد علي');
    // Numbers stay Latin in both directions.
    expect(convertEntryKeys('54', 'ar').text).toBe('54');
    expect(convertEntryKeys('احمد 5', 'ar').text).toBe('احمد 5');
  });
});

describe('typed-key conversion (only what was just typed)', () => {
  it('converts the newly typed characters and keeps earlier content', () => {
    const previous = 'الضغط طبيعي ';
    const current = richTextOf('الضغط طبيعي ىخق');
    const conversion = convertTypedKeys(current, previous, 'en');
    // Only the fragment typed after the Arabic sentence is folded; the
    // sentence itself is never rewritten.
    expect(conversion.rich.text).toBe('الضغط طبيعي nor');
  });

  it('does nothing when nothing was added', () => {
    const current = richTextOf('الضغط طبيعي');
    expect(convertTypedKeys(current, 'الضغط طبيعي', 'en').rich).toBe(current);
    const deleted = richTextOf('الضغط');
    expect(convertTypedKeys(deleted, 'الضغط طبيعي', 'en').rich).toBe(deleted);
  });

  it('maps the caret and the format spans across the folded region', () => {
    // The لا ligature is one keypress but two characters: folding it to "b"
    // shortens the text, so offsets after it move one step left.
    const current = richTextOf('لاx', [
      { start: 2, end: 3, format: { bold: true, underline: false, scale: 1 } },
    ]);
    const conversion = convertTypedKeys(current, '', 'en');
    expect(conversion.rich.text).toBe('bx');
    expect(conversion.rich.spans).toEqual([
      { start: 1, end: 2, format: { bold: true, underline: false, scale: 1 } },
    ]);
    expect(conversion.mapCaret(2)).toBe(1);
    expect(conversion.mapCaret(3)).toBe(2);
    expect(conversion.mapCaret(0)).toBe(0);
  });

  it('capitalises a folded base letter while Shift or CapsLock is held', () => {
    // The Arabic (101) layout ignores CapsLock: its base letters arrive
    // unshifted, so the folded Latin letter is capitalised here.
    expect(convertTypedKeys(richTextOf('ى'), '', 'en', { capitalise: true }).rich.text).toBe('N');
    // Already-capital output (Shift+H → أ → H) is untouched.
    expect(convertTypedKeys(richTextOf('أ'), '', 'en', { capitalise: true }).rich.text).toBe('H');
    // The لا ligature is a single B keypress: it capitalises too.
    expect(convertTypedKeys(richTextOf('لا'), '', 'en', { capitalise: true }).rich.text).toBe('B');
    // A region longer than one keystroke is a paste and keeps its own casing.
    expect(convertTypedKeys(richTextOf('ممم'), '', 'en', { capitalise: true }).rich.text).toBe('lll');
    // Without the modifier everything stays lowercase.
    expect(convertTypedKeys(richTextOf('ى'), '', 'en').rich.text).toBe('n');
  });
});
