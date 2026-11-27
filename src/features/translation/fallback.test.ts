import { describe, expect, it } from "vitest";

import { fallbackTranslate } from "./fallback.ts";
import { SAMPLE_LEXICON } from "./sample-lexicon.ts";
import type { SignLexiconEntry } from "./types.ts";

describe("fallbackTranslate", () => {
  it("drops articles and copula and maps lexicon words", () => {
    expect(fallbackTranslate("What is your name?", SAMPLE_LEXICON)).toEqual({
      tokens: [
        { kind: "sign", id: "what" },
        { kind: "sign", id: "you" },
        { kind: "sign", id: "name" },
      ],
      nonManual: "question",
      english: "What is your name?",
      source: "fallback",
    });
  });

  it("matches multi-word phrases greedily before single words", () => {
    const lexicon: ReadonlyArray<SignLexiconEntry> = [
      { id: "thank", gloss: "THANK", english: ["thank"] },
      { id: "you", gloss: "YOU", english: ["you"] },
      { id: "thank-you", gloss: "THANK-YOU", english: ["thank you"] },
      { id: "how-are-you", gloss: "HOW-ARE-YOU", english: ["how are you"] },
    ];

    expect(fallbackTranslate("Thank you! How are you?", lexicon).tokens).toEqual([
      { kind: "sign", id: "thank-you" },
      { kind: "sign", id: "how-are-you" },
    ]);
  });

  it("fingerspells words without a sign", () => {
    expect(fallbackTranslate("My friend Ravi is a doctor.", SAMPLE_LEXICON).tokens).toEqual([
      { kind: "sign", id: "me" },
      { kind: "sign", id: "friend" },
      { kind: "fingerspell", text: "RAVI" },
      { kind: "sign", id: "doctor" },
    ]);
  });

  it("handles apostrophes and punctuation", () => {
    expect(fallbackTranslate("I don't understand, sorry.", SAMPLE_LEXICON)).toMatchObject({
      tokens: [
        { kind: "sign", id: "me" },
        { kind: "sign", id: "no" },
        { kind: "sign", id: "understand" },
        { kind: "sign", id: "sorry" },
      ],
      nonManual: "none",
    });
  });

  it("drops words that have no A-Z letters to fingerspell", () => {
    expect(fallbackTranslate("नमस्ते 42", SAMPLE_LEXICON).tokens).toEqual([]);
  });

  it("returns no tokens for empty input", () => {
    expect(fallbackTranslate("   ", SAMPLE_LEXICON)).toEqual({
      tokens: [],
      nonManual: "none",
      english: "",
      source: "fallback",
    });
  });
});
