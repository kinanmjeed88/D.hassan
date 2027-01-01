/**
 * Numeral normalisation for the fields that must always read in English digits.
 *
 * Arabic and Persian keyboards produce ٠١٢٣ / ۰۱۲۳ and the Arabic decimal marker
 * ٫. Clinical values, ages and measurements are stored and printed in Latin
 * digits no matter which layout typed them, so the entry fields fold those
 * glyphs back as they are typed. Pure and length-preserving for Latin input.
 */

/** Arabic-Indic digits ٠–٩ → 0–9. */
const ARABIC_INDIC_DIGITS = /[\u0660-\u0669]/g;
/** Persian digits ۰–۹ → 0–9. */
const PERSIAN_DIGITS = /[\u06F0-\u06F9]/g;
/** Arabic decimal marker ٫ → '.'; the thousands separator ٬ is dropped. */
const ARABIC_DECIMAL_MARKER = /\u066B/g;
const ARABIC_THOUSANDS_SEPARATOR = /\u066C/g;

export function toLatinDigits(input: string): string {
  return input
    .replace(ARABIC_INDIC_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(PERSIAN_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(ARABIC_DECIMAL_MARKER, '.')
    .replace(ARABIC_THOUSANDS_SEPARATOR, '');
}
