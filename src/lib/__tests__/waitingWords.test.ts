import { describe, expect, it } from 'vitest';
import {
  AURORA_WAITING_WORDS,
  WAITING_SPINNER_GLYPHS,
  formatWaitingPhrase,
  pickRandomWaitingWord,
} from '../waitingWords';

describe('AuroraAI waiting words helpers', () => {
  it('provides at least 25 unique entries with no model names', () => {
    expect(AURORA_WAITING_WORDS.length).toBeGreaterThanOrEqual(25);
    const unique = new Set(AURORA_WAITING_WORDS);
    expect(unique.size).toBe(AURORA_WAITING_WORDS.length);

    for (const word of AURORA_WAITING_WORDS) {
      const lower = word.toLowerCase();
      expect(lower).not.toContain('gemini');
      expect(lower).not.toContain('hydrogen');
      expect(lower).not.toContain('helium');
    }
  });

  it('never returns the excluded word across boundary rng values', () => {
    const exclude = AURORA_WAITING_WORDS[0];
    const boundaryValues = [0, 0.5, 0.999999];

    for (const val of boundaryValues) {
      const picked = pickRandomWaitingWord(exclude, () => val);
      expect(picked).not.toBe(exclude);
      expect(AURORA_WAITING_WORDS).toContain(picked);
    }

    const noExclude = pickRandomWaitingWord(undefined, () => 0);
    expect(noExclude).toBe(AURORA_WAITING_WORDS[0]);
  });

  it('formats waiting phrases with an ellipsis and defines spinner glyphs', () => {
    expect(formatWaitingPhrase('Spelunking')).toBe('Spelunking…');
    expect(WAITING_SPINNER_GLYPHS.length).toBeGreaterThan(0);
  });
});
