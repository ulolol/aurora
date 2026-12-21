export const AURORA_WAITING_WORDS = [
  'Combobulating',
  'Discombobulating',
  'Spelunking',
  'Flibbertigibbeting',
  'Transmogrifying',
  'Percolating',
  'Ruminating',
  'Cogitating',
  'Boondoggling',
  'Bamboozling',
  'Finagling',
  'Noodling',
  'Galumphing',
  'Kerfuffling',
  'Smooshing',
  'Flummoxing',
  'Lollygagging',
  'Skedaddling',
  'Shenaniganizing',
  'Dillydallying',
  'Reticulating',
  'Pontificating',
  'Concocting',
  'Marinating',
  'Fermenting',
  'Conjuring',
  'Befuddling',
  'Wibbling',
  'Moseying',
  'Tinkering',
  'Simmering',
  'Pondering',
  'Brewing',
  'Whirring',
  'Crystallizing',
  'Nebulizing',
  'Constellating',
  'Aurorafying',
  'Stargazing',
  'Photonsmithing',
  'Squirreling',
  'Woolgathering',
] as const;

export const WAITING_SPINNER_GLYPHS = ['✦', '✶', '✳', '✢', '✧', '✴'] as const;
export const WAITING_WORD_INTERVAL_MS = 2400;
export const WAITING_GLYPH_INTERVAL_MS = 180;

export function pickRandomWaitingWord(
  exclude?: string,
  rng: () => number = Math.random
): string {
  const pool =
    exclude && AURORA_WAITING_WORDS.length > 1
      ? AURORA_WAITING_WORDS.filter((word) => word !== exclude)
      : AURORA_WAITING_WORDS;
  const r = Math.min(Math.max(rng(), 0), 0.999999999);
  return pool[Math.floor(r * pool.length)];
}

export function formatWaitingPhrase(word: string): string {
  return `${word}…`;
}
