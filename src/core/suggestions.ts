/**
 * Word-prefix matching for the narrative editors.
 *
 * A suggestion is offered as soon as one letter of a word is typed: the editor
 * reads the fragment left of the caret and the fixed list answers with the
 * entries that begin with it. Everything here is pure, so the on-page editor,
 * the tests and any future surface agree on what is offered.
 */

/** Minimum characters typed before suggestions open (one letter is enough). */
export const SUGGESTION_MIN_PREFIX = 1;

/** Case-folded form used for matching (a no-op for Arabic). */
export function normaliseWord(word: string): string {
  return word.trim().toLowerCase();
}

/**
 * The word fragment immediately left of `caret`, together with its range.
 *
 * Returns an empty fragment when the caret does not sit inside a word, which
 * is the signal to hide the suggestion bar.
 */
export function partialWordBefore(text: string, caret: number): { start: number; end: number; word: string } {
  const limit = Math.max(0, Math.min(text.length, Math.trunc(caret)));
  const isWordChar = (char: string | undefined): boolean => !!char && /[\p{L}\p{M}\p{N}'’-]/u.test(char);
  let start = limit;
  while (start > 0 && isWordChar(text[start - 1])) start -= 1;
  return { start, end: limit, word: text.slice(start, limit) };
}

/**
 * Entries of `list` that begin with `prefix`, in the list's own order.
 *
 * The exact fragment itself is never suggested (typing "normal" must not offer
 * "normal"), and `limit` caps how many are shown at once.
 */
export function matchByPrefix(
  list: readonly string[],
  prefix: string,
  limit: number = list.length,
): string[] {
  const needle = normaliseWord(prefix);
  if (needle.length < SUGGESTION_MIN_PREFIX) return [];
  return list
    .filter((entry) => entry.length > needle.length && normaliseWord(entry).startsWith(needle))
    .slice(0, limit);
}
