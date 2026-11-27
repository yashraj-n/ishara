import { describe, expect, it } from "vitest";

import { normalizeFingerspell } from "./lexicon.ts";
import type { ModelOutput } from "./model-output.ts";
import { MODEL_OUTPUT_JSON_SCHEMA, parseModelOutput, toTranslation } from "./model-output.ts";
import { SAMPLE_LEXICON } from "./sample-lexicon.ts";

function output(tokens: ModelOutput["tokens"], nonManual: ModelOutput["nonManual"] = "none") {
  return { english: " What is your name? ", tokens, nonManual };
}

describe("normalizeFingerspell", () => {
  it("keeps uppercase A-Z only", () => {
    expect(normalizeFingerspell("r-a-v-i")).toBe("RAVI");
    expect(normalizeFingerspell("New Delhi 2")).toBe("NEWDELHI");
  });

  it("folds accents", () => {
    expect(normalizeFingerspell("José")).toBe("JOSE");
  });

  it("drops non-Latin scripts", () => {
    expect(normalizeFingerspell("नमस्ते")).toBe("");
  });
});

describe("toTranslation", () => {
  it("keeps known sign ids and the model's non-manual marker", () => {
    const translation = toTranslation(
      output(
        [
          { kind: "sign", value: "you" },
          { kind: "sign", value: "name" },
          { kind: "sign", value: "what" },
        ],
        "question",
      ),
      SAMPLE_LEXICON,
    );

    expect(translation).toEqual({
      tokens: [
        { kind: "sign", id: "you" },
        { kind: "sign", id: "name" },
        { kind: "sign", id: "what" },
      ],
      nonManual: "question",
      english: "What is your name?",
      source: "llm",
    });
  });

  it("matches ids case-insensitively and falls back to English phrases", () => {
    const translation = toTranslation(
      output([
        { kind: "sign", value: "THANK-YOU" },
        { kind: "sign", value: "thank you" },
        { kind: "sign", value: "Thanks" },
      ]),
      SAMPLE_LEXICON,
    );

    expect(translation.tokens).toEqual([
      { kind: "sign", id: "thank-you" },
      { kind: "sign", id: "thank-you" },
      { kind: "sign", id: "thank-you" },
    ]);
  });

  it("fingerspells sign ids that are not in the lexicon", () => {
    const translation = toTranslation(
      output([
        { kind: "sign", value: "hospital" },
        { kind: "sign", value: "doctor" },
      ]),
      SAMPLE_LEXICON,
    );

    expect(translation.tokens).toEqual([
      { kind: "fingerspell", text: "HOSPITAL" },
      { kind: "sign", id: "doctor" },
    ]);
  });

  it("normalizes fingerspelling and drops empty tokens", () => {
    const translation = toTranslation(
      output([
        { kind: "fingerspell", value: "r-a-v-i" },
        { kind: "fingerspell", value: "123" },
        { kind: "fingerspell", value: "" },
        { kind: "sign", value: "!!" },
        { kind: "fingerspell", value: "Pune." },
      ]),
      SAMPLE_LEXICON,
    );

    expect(translation.tokens).toEqual([
      { kind: "fingerspell", text: "RAVI" },
      { kind: "fingerspell", text: "PUNE" },
    ]);
  });
});

describe("parseModelOutput", () => {
  it("accepts schema-valid JSON", () => {
    const parsed = parseModelOutput(
      JSON.stringify({
        english: "Hello",
        tokens: [{ kind: "sign", value: "hello" }],
        nonManual: "none",
      }),
    );

    expect(parsed?.tokens).toEqual([{ kind: "sign", value: "hello" }]);
  });

  it("rejects invalid JSON and off-schema output", () => {
    expect(parseModelOutput("not json")).toBeUndefined();
    expect(parseModelOutput(JSON.stringify({ english: "Hi", tokens: [] }))).toBeUndefined();
    expect(
      parseModelOutput(
        JSON.stringify({
          english: "Hi",
          tokens: [{ kind: "word", value: "hi" }],
          nonManual: "none",
        }),
      ),
    ).toBeUndefined();
  });
});

describe("MODEL_OUTPUT_JSON_SCHEMA", () => {
  it("is strict-mode compatible: every property required, no extra properties", () => {
    expect(MODEL_OUTPUT_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(new Set(MODEL_OUTPUT_JSON_SCHEMA.required)).toEqual(
      new Set(Object.keys(MODEL_OUTPUT_JSON_SCHEMA.properties)),
    );

    const item = MODEL_OUTPUT_JSON_SCHEMA.properties.tokens.items;

    expect(item.additionalProperties).toBe(false);
    expect(new Set(item.required)).toEqual(new Set(Object.keys(item.properties)));
  });
});
