import { describe, expect, it } from 'vitest';
import {
  MIN_LEARNED_WORD_LENGTH,
  SUGGESTION_MIN_PREFIX,
  committedWords,
  countDelta,
  normaliseWord,
  partialWordBefore,
  suggestWords,
  wordsOf,
  type LexiconEntry,
} from '@/core/lexicon';

const entry = (word: string, count: number): LexiconEntry => ({ word, count, lastUsed: 1 });

describe('lexicon', () => {
  it('extracts Arabic and Latin words alike', () => {
    expect(wordsOf('Normal LV size ووظيفة انقباضية طبيعية')).toEqual([
      'Normal',
      'LV',
      'size',
      'ووظيفة',
      'انقباضية',
      'طبيعية',
    ]);
    expect(wordsOf("non-obstructive mild's")).toEqual(['non-obstructive', "mild's"]);
    expect(normaliseWord(' Regurgitation ')).toBe('regurgitation');
  });

  it('commits only words a separator has closed', () => {
    // The fragment under the caret is still being typed: not counted yet.
    expect(committedWords('normal lv size and')).toEqual(['normal', 'lv', 'size']);
    expect(committedWords('normal lv size and regurg')).toEqual(['normal', 'lv', 'size', 'and']);
    // Closing the word with a space commits it.
    expect(committedWords('normal lv size and regurg ')).toEqual(['normal', 'lv', 'size', 'and', 'regurg']);
    expect(committedWords('Severe')).toEqual([]);
    // One-letter noise is never worth remembering.
    expect(MIN_LEARNED_WORD_LENGTH).toBe(2);
    expect(committedWords('a bc d')).toEqual(['bc']);
  });

  it('reports only the words that were newly used', () => {
    expect(countDelta([], ['normal', 'normal', 'lv'])).toEqual(['normal', 'normal', 'lv']);
    expect(countDelta(['normal', 'lv'], ['normal', 'lv'])).toEqual([]);
    // A deleted word typed again counts again — it was used again.
    expect(countDelta(['normal'], ['normal', 'normal'])).toEqual(['normal']);
  });

  it('offers frequent learned words after three typed letters', () => {
    const entries = [entry('regurgitation', 3), entry('regional', 9), entry('regular', 1), entry('rv', 50)];
    const suggestions = suggestWords(entries, 'reg');
    expect(suggestions.map((item) => item.word)).toEqual(['regional', 'regurgitation', 'regular']);
    // Ranked by how often the clinician actually used the word.
    expect(suggestWords([...entries, entry('regionals', 40)], 'REG')[0]!.word).toBe('regionals');
    // Fewer than three letters: no bar at all.
    expect(SUGGESTION_MIN_PREFIX).toBe(3);
    expect(suggestWords(entries, 're')).toEqual([]);
    // The exact word itself is never suggested.
    expect(suggestWords(entries, 'regional')).toEqual([]);
  });

  it('finds the partially typed word left of the caret', () => {
    expect(partialWordBefore('normal regurg', 13)).toEqual({ start: 7, end: 13, word: 'regurg' });
    expect(partialWordBefore('normal ', 7)).toEqual({ start: 7, end: 7, word: '' });
    // Arabic fragments are found by the same rule.
    expect(partialWordBefore('وظيفة طبيع', 10)).toEqual({ start: 6, end: 10, word: 'طبيع' });
  });
});
