import type { LexiconIndex } from "./lexicon.ts";
import { indexLexicon, normalizeFingerspell, normalizePhrase } from "./lexicon.ts";
import type { SignLexiconEntry, SignToken, Translation } from "./types.ts";

/** Articles and copula: ISL has no sign for them. */
const STOPWORDS: ReadonlySet<string> = new Set([
  "a",
  "an",
  "the",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
]);

/** Longest lexicon phrase starting at `start`, or undefined. */
function matchPhrase(
  words: ReadonlyArray<string>,
  start: number,
  index: LexiconIndex,
): { readonly id: string; readonly length: number } | undefined {
  const longest = Math.min(index.maxPhraseWords, words.length - start);

  for (let length = longest; length > 0; length -= 1) {
    const id = index.phrases.get(words.slice(start, start + length).join(" "));

    if (id !== undefined) {
      return { id, length };
    }
  }

  return undefined;
}

/**
 * Rule-based English -> sign mapping used when the LLM is unavailable. Keeps English word order,
 * greedily matches the longest lexicon phrase, drops articles and copula, and fingerspells
 * everything else.
 */
export function fallbackTranslate(
  text: string,
  lexicon: ReadonlyArray<SignLexiconEntry>,
): Translation {
  const index = indexLexicon(lexicon);
  const normalized = normalizePhrase(text);
  const words = normalized === "" ? [] : normalized.split(" ");
  const tokens: Array<SignToken> = [];

  for (let position = 0; position < words.length;) {
    const match = matchPhrase(words, position, index);

    if (match !== undefined) {
      tokens.push({ kind: "sign", id: match.id });
      position += match.length;
      continue;
    }

    const word = words[position] ?? "";
    position += 1;

    if (STOPWORDS.has(word)) {
      continue;
    }

    const letters = normalizeFingerspell(word);

    if (letters !== "") {
      tokens.push({ kind: "fingerspell", text: letters });
    }
  }

  const trimmed = text.trim();

  return {
    tokens,
    nonManual: trimmed.endsWith("?") ? "question" : "none",
    english: trimmed,
    source: "fallback",
  };
}
