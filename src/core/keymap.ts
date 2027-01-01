/**
 * Keyboard-layout folding for the fields whose writing language is fixed.
 *
 * On Windows the writing language of several fields is fixed by design (names
 * are always Arabic, measurements and narratives always English). Fixing the
 * direction alone is not enough: with the wrong keyboard layout active, the
 * keys still produce the wrong script. So the app folds what was typed to the
 * script the field demands, key by key, using the official Windows Arabic (101)
 * positional layout: the key printed "Q" types ض in Arabic and "q" in English,
 * so ض is folded back to "q", and "q" folded to ض — exactly what the other
 * layout would have produced.
 *
 * Conversion applies to what the user types (the characters added since the
 * last edit), never to content already sitting in the box, so an older report
 * written in Arabic is never silently rewritten when it is edited on Windows.
 *
 * Everything here is pure, so the editor, the sheet cells and the tests agree
 * on one mapping.
 */
import type { FormatSpan, RichText } from './richText';

/** The entry language a field is fixed to. */
export type EntryLanguage = 'en' | 'ar';

/**
 * Windows Arabic (101) base layer: the Arabic character each QWERTY key types.
 * (Verified against the layout Windows ships: ` ذ — ض ص ث ق ف غ ع ه خ ح ج د —
 * ش س ي ب ل ا ت ن م ك ط — ئ ء ؤ ر لا ى ة — و ز ظ. The B key types the لا
 * ligature; و sits on the comma key; ة on M; ظ on the slash key.)
 */
const LATIN_TO_ARABIC: Record<string, string> = {
  '`': 'ذ',
  q: 'ض',
  w: 'ص',
  e: 'ث',
  r: 'ق',
  t: 'ف',
  y: 'غ',
  u: 'ع',
  i: 'ه',
  o: 'خ',
  p: 'ح',
  '[': 'ج',
  ']': 'د',
  a: 'ش',
  s: 'س',
  d: 'ي',
  f: 'ب',
  g: 'ل',
  h: 'ا',
  j: 'ت',
  k: 'ن',
  l: 'م',
  ';': 'ك',
  "'": 'ط',
  z: 'ئ',
  x: 'ء',
  c: 'ؤ',
  v: 'ر',
  b: 'لا',
  n: 'ى',
  m: 'ة',
  ',': 'و',
  '.': 'ز',
  '/': 'ظ',
};

/** The base layer reversed: Arabic character → the QWERTY key that types it. */
const ARABIC_TO_LATIN: Record<string, string> = Object.fromEntries(
  Object.entries(LATIN_TO_ARABIC).map(([key, char]) => [char, key]),
);

/**
 * Shift layer, Arabic character → what the same shifted key types in English.
 *
 * The hamza carriers and the two lam ligatures map to the capital of their key
 * (Shift+H types أ in Arabic and H in English), the harakat map to the letter
 * of the key they share (English has no vowel marks), and the Arabic
 * punctuation maps to its key's English shift symbol. Arabic-Indic digits and
 * the Arabic decimal marker fold to their Latin forms.
 */
const ARABIC_SHIFT_TO_LATIN: Record<string, string> = {
  أ: 'H',
  إ: 'Y',
  آ: 'N',
  'َ': 'Q',
  'ً': 'W',
  'ُ': 'E',
  'ٌ': 'R',
  'ِ': 'A',
  'ٍ': 'S',
  'ْ': 'X',
  'ّ': '~',
  ـ: 'J',
  '؛': 'P',
  '،': 'K',
  '‘': 'U',
  '’': 'M',
  '÷': 'I',
  '×': 'O',
  '<': '{',
  '>': '}',
  '[': 'F',
  ']': 'D',
  '{': 'V',
  '}': 'C',
  '~': 'Z',
  '/': 'L',
  '؟': '?',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '٫': '.',
  '٬': '',
};

/**
 * One keypress, two characters: the B key types لا, Shift+T لإ, Shift+G لأ and
 * Shift+B لآ. Checked before single characters, so pressing B with an Arabic
 * keyboard still lands as "b" in an English field.
 */
const ARABIC_PAIRS_TO_LATIN: Record<string, string> = {
  لا: 'b',
  لإ: 'T',
  لأ: 'G',
  لآ: 'B',
};

/** Result of folding a whole string, with every old offset's new position. */
export interface EntryConversion {
  readonly text: string;
  /** `map[oldOffset]` is the offset in `text` (defined for 0..oldLength). */
  readonly map: readonly number[];
}

/**
 * Whether the folded Latin letter comes out capital.
 *
 * English keyboards apply the Shift/CapsLock rule as XOR: either alone gives a
 * capital, both together give a lower-case letter. The Arabic (101) layout
 * ignores CapsLock entirely, so the editor reads the modifier state of the
 * keystroke and applies the English rule to what it folds — otherwise CapsLock
 * alone would never produce capitals in the English-fixed narratives.
 */
export function capitaliseFor(shift: boolean, capsLock: boolean): boolean {
  return shift !== capsLock;
}

/**
 * Folds `text` to the script the field demands.
 *
 * `entry: 'en'` converts Arabic-layout output to what the English layout would
 * have typed; `entry: 'ar'` converts Latin letters to their Arabic (101) keys.
 * Characters the mapping does not cover (digits, spaces, other punctuation)
 * pass through untouched, so numbers stay Latin in both directions.
 */
export function convertEntryKeys(text: string, entry: EntryLanguage): EntryConversion {
  return entry === 'en' ? toLatinKeys(text) : toArabicKeys(text);
}

/** Arabic keyboard output → English layout output (length may shrink: لا → b). */
function toLatinKeys(text: string): EntryConversion {
  let out = '';
  const map: number[] = [];
  let index = 0;
  while (index < text.length) {
    map[index] = out.length;
    const char = text.charAt(index);
    const pair = char === 'ل' ? ARABIC_PAIRS_TO_LATIN[text.slice(index, index + 2)] : undefined;
    if (pair !== undefined) {
      out += pair;
      index += 2;
      map[index - 1] = out.length;
      map[index] = out.length;
      continue;
    }
    const single = ARABIC_TO_LATIN[char] ?? ARABIC_SHIFT_TO_LATIN[char];
    // Unmapped characters (digits, spaces, Latin letters) pass through as-is.
    if (single === undefined) out += char;
    else if (single !== '') out += single;
    index += 1;
    map[index] = out.length;
  }
  map[text.length] = out.length;
  return { text: out, map };
}

/** English keyboard output → Arabic (101) letters (b grows to the لا ligature). */
function toArabicKeys(text: string): EntryConversion {
  let out = '';
  const map: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    map[index] = out.length;
    // Capitals have no Arabic case: A and a are the same physical key.
    const char = text.charAt(index);
    const mapped = LATIN_TO_ARABIC[char.toLowerCase()];
    out += mapped ?? char;
    map[index + 1] = out.length;
  }
  map[text.length] = out.length;
  return { text: out, map };
}

export interface TypedKeyConversion {
  readonly rich: RichText;
  /** Maps a caret offset of the unconverted text onto the converted text. */
  readonly mapCaret: (offset: number) => number;
}

/**
 * Folds only the characters added since `previous` — the difference between
 * the last synced text and what is in the editor now.
 *
 * Content that was already in the box (an older report, a name typed before
 * the policy existed) is never rewritten; only the newly typed/pasted region
 * is folded. Format spans are kept in sync with the shifted text.
 *
 * `capitalise` carries the Shift/CapsLock state of the keystroke: the Arabic
 * (101) layout ignores CapsLock, so its base letters arrive unshifted and the
 * folded Latin letter must be capitalised here for the clinician to get
 * capital English letters (LV, US, …). Only a single keystroke is capitalised —
 * a longer region is a paste and keeps its own casing.
 */
export function convertTypedKeys(
  current: RichText,
  previous: string,
  entry: EntryLanguage,
  options?: { readonly capitalise?: boolean },
): TypedKeyConversion {
  const text = current.text;
  let start = 0;
  while (start < previous.length && start < text.length && previous[start] === text[start]) start += 1;
  let end = 0;
  while (
    end < previous.length - start &&
    end < text.length - start &&
    previous[previous.length - 1 - end] === text[text.length - 1 - end]
  ) {
    end += 1;
  }
  const regionStart = start;
  const regionEnd = text.length - end;
  const unchanged = (): TypedKeyConversion => ({ rich: current, mapCaret: (offset) => offset });
  if (regionEnd <= regionStart) return unchanged();

  const region = text.slice(regionStart, regionEnd);
  const conversion = convertEntryKeys(region, entry);
  let folded = conversion.text;
  if (options?.capitalise && region.length <= 2)
    folded = folded.replace(/[a-z]/g, (char) => char.toUpperCase());
  if (folded === region) return unchanged();

  const converted = text.slice(0, regionStart) + folded + text.slice(regionEnd);
  const delta = folded.length - region.length;
  // A boundary inside the folded region follows the region's own offset map.
  const mapCaret = (offset: number): number => {
    if (offset <= regionStart) return offset;
    if (offset >= regionEnd) return offset + delta;
    return regionStart + (conversion.map[Math.min(offset - regionStart, folded.length)] ?? 0);
  };
  const spans = current.spans
    .map((span: FormatSpan) => ({ ...span, start: mapCaret(span.start), end: mapCaret(span.end) }))
    .filter((span) => span.end > span.start);
  return { rich: { text: converted, spans }, mapCaret };
}
