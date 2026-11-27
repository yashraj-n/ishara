import type { SignLexiconEntry } from "./types.ts";

/** Lowercase, drop apostrophes ("don't" -> "dont"), turn other punctuation into spaces. */
export function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(/['’`]/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Uppercase A-Z only, with accents folded ("José" -> "JOSE"). */
export function normalizeFingerspell(text: string): string {
  return text
    .normalize("NFD")
    .toUpperCase()
    .replaceAll(/[^A-Z]/gu, "");
}

export interface LexiconIndex {
  /** Lowercase sign id -> canonical id. */
  readonly ids: ReadonlyMap<string, string>;
  /** Normalized English phrase -> sign id. The first entry to claim a phrase wins. */
  readonly phrases: ReadonlyMap<string, string>;
  /** Longest phrase length in words, for greedy matching. */
  readonly maxPhraseWords: number;
}

export function indexLexicon(lexicon: ReadonlyArray<SignLexiconEntry>): LexiconIndex {
  const ids = new Map<string, string>();
  const phrases = new Map<string, string>();
  let maxPhraseWords = 1;

  for (const entry of lexicon) {
    const id = entry.id.trim();

    if (id === "" || ids.has(id.toLowerCase())) {
      continue;
    }

    ids.set(id.toLowerCase(), id);

    for (const english of entry.english) {
      const phrase = normalizePhrase(english);

      if (phrase === "" || phrases.has(phrase)) {
        continue;
      }

      phrases.set(phrase, id);
      maxPhraseWords = Math.max(maxPhraseWords, phrase.split(" ").length);
    }
  }

  return { ids, phrases, maxPhraseWords };
}
