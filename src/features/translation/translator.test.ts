import { afterEach, describe, expect, it, vi } from "vitest";

import { buildSystemPrompt } from "./prompt.ts";
import { SAMPLE_LEXICON } from "./sample-lexicon.ts";
import type { CompletionResult, TranslationRequest } from "./translator.server.ts";
import { TRANSLATION_MODEL, buildTranslationRequest, translateText } from "./translator.server.ts";

function respondWith(result: CompletionResult) {
  return vi.fn(async (_request: TranslationRequest) => result);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("buildTranslationRequest", () => {
  it("asks OpenRouter for strict structured output with reasoning off", () => {
    const request = buildTranslationRequest("Where is the doctor?", SAMPLE_LEXICON);

    expect(request.model).toBe(TRANSLATION_MODEL);
    expect(request.provider).toEqual({ require_parameters: true });
    expect(request.reasoning).toEqual({ effort: "none" });
    expect(request.response_format).toMatchObject({
      type: "json_schema",
      json_schema: { name: "isl_sign_order", strict: true },
    });
    expect(request.messages).toEqual([
      { role: "system", content: buildSystemPrompt(SAMPLE_LEXICON) },
      { role: "user", content: "Where is the doctor?" },
    ]);
  });

  it("keeps the system prompt identical across requests for prefix caching", () => {
    const first = buildTranslationRequest("Hello", SAMPLE_LEXICON).messages[0];
    const second = buildTranslationRequest("Thank you", SAMPLE_LEXICON).messages[0];

    expect(first).toEqual(second);
  });

  it("lists every lexicon id in the system prompt", () => {
    const prompt = buildSystemPrompt(SAMPLE_LEXICON);

    expect(prompt).toContain("thank-you: thank you, thanks");

    for (const entry of SAMPLE_LEXICON) {
      expect(prompt).toContain(`\n${entry.id}: `);
    }
  });
});

describe("translateText", () => {
  it("returns the post-processed LLM translation", async () => {
    const createCompletion = respondWith({
      finishReason: "stop",
      content: JSON.stringify({
        english: "Where is the doctor?",
        tokens: [
          { kind: "sign", value: "doctor" },
          { kind: "sign", value: "where" },
        ],
        nonManual: "question",
      }),
    });

    const translation = await translateText("डॉक्टर कहाँ है?", SAMPLE_LEXICON, createCompletion);

    expect(createCompletion).toHaveBeenCalledTimes(1);
    expect(translation).toEqual({
      tokens: [
        { kind: "sign", id: "doctor" },
        { kind: "sign", id: "where" },
      ],
      nonManual: "question",
      english: "Where is the doctor?",
      source: "llm",
    });
  });

  it("falls back when the request throws", async () => {
    const translation = await translateText("Thank you", SAMPLE_LEXICON, async () => {
      throw new Error("network down");
    });

    expect(translation).toEqual({
      tokens: [{ kind: "sign", id: "thank-you" }],
      nonManual: "none",
      english: "Thank you",
      source: "fallback",
      fallbackReason: "OpenRouter request failed: network down",
    });
  });

  it("falls back on off-schema or truncated output", async () => {
    const offSchema = await translateText(
      "Hello",
      SAMPLE_LEXICON,
      respondWith({ finishReason: "stop", content: '{"tokens":"hello"}' }),
    );
    const truncated = await translateText(
      "Hello",
      SAMPLE_LEXICON,
      respondWith({ finishReason: "length", content: '{"english":"Hel' }),
    );

    expect(offSchema).toMatchObject({
      source: "fallback",
      fallbackReason: "model output did not match the schema",
    });
    expect(truncated).toMatchObject({
      source: "fallback",
      fallbackReason: "incomplete completion (length)",
    });
    expect(truncated.tokens).toEqual([{ kind: "sign", id: "hello" }]);
  });

  it("uses the fallback without calling OpenRouter when no key is set", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");

    const translation = await translateText("Hello friend", SAMPLE_LEXICON);

    expect(translation).toEqual({
      tokens: [
        { kind: "sign", id: "hello" },
        { kind: "sign", id: "friend" },
      ],
      nonManual: "none",
      english: "Hello friend",
      source: "fallback",
      fallbackReason: "OPENROUTER_API_KEY is not set",
    });
  });

  it("skips the model for empty text", async () => {
    const createCompletion = respondWith({ finishReason: "stop", content: null });

    const translation = await translateText("  ", SAMPLE_LEXICON, createCompletion);

    expect(createCompletion).not.toHaveBeenCalled();
    expect(translation.tokens).toEqual([]);
  });
});
