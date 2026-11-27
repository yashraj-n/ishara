import OpenAI from "openai";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";

import { fallbackTranslate } from "./fallback.ts";
import { MODEL_OUTPUT_JSON_SCHEMA, parseModelOutput, toTranslation } from "./model-output.ts";
import { buildSystemPrompt } from "./prompt.ts";
import type { SignLexiconEntry, Translation } from "./types.ts";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const TRANSLATION_MODEL = "deepseek/deepseek-v4.1-flash";

/** OpenRouter-only request fields the OpenAI SDK does not type. */
interface OpenRouterExtras {
  /** https://openrouter.ai/docs/guides/routing/provider-selection */
  readonly provider: { readonly require_parameters: boolean };
  /** https://openrouter.ai/docs/guides/best-practices/reasoning-tokens */
  readonly reasoning: { readonly effort: "none" };
}

export type TranslationRequest = ChatCompletionCreateParamsNonStreaming & OpenRouterExtras;

export interface CompletionResult {
  readonly content: string | null;
  readonly finishReason: string | null;
}

/** Sends one chat completion. Swapped out in tests so they never hit the network. */
export type CreateCompletion = (request: TranslationRequest) => Promise<CompletionResult>;

export function buildTranslationRequest(
  text: string,
  lexicon: ReadonlyArray<SignLexiconEntry>,
): TranslationRequest {
  return {
    model: TRANSLATION_MODEL,
    messages: [
      { role: "system", content: buildSystemPrompt(lexicon) },
      { role: "user", content: text },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "isl_sign_order", strict: true, schema: MODEL_OUTPUT_JSON_SCHEMA },
    },
    temperature: 0.1,
    max_tokens: 600,
    provider: { require_parameters: true },
    reasoning: { effort: "none" },
  };
}

let cachedClient: { readonly apiKey: string; readonly client: OpenAI } | undefined;

function openRouterClient(apiKey: string): OpenAI {
  if (cachedClient?.apiKey !== apiKey) {
    cachedClient = {
      apiKey,
      client: new OpenAI({
        apiKey,
        baseURL: OPENROUTER_BASE_URL,
        timeout: 10_000,
        maxRetries: 1,
      }),
    };
  }

  return cachedClient.client;
}

function defaultCreateCompletion(): CreateCompletion | undefined {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();

  if (apiKey === undefined || apiKey === "") {
    return undefined;
  }

  const client = openRouterClient(apiKey);

  return async (request) => {
    const completion = await client.chat.completions.create(request);
    const choice = completion.choices[0];

    return {
      content: choice?.message.content ?? null,
      finishReason: choice?.finish_reason ?? null,
    };
  };
}

function describeError(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String(error.message);
  }

  return String(error);
}

/**
 * Translates any-language text into ISL sign order with DeepSeek on OpenRouter. Falls back to the
 * rule-based mapping when there is no API key, the request fails, or the output is off-schema.
 */
export async function translateText(
  text: string,
  lexicon: ReadonlyArray<SignLexiconEntry>,
  createCompletion: CreateCompletion | undefined = defaultCreateCompletion(),
): Promise<Translation> {
  const trimmed = text.trim();

  if (trimmed === "") {
    return { tokens: [], nonManual: "none", english: "", source: "fallback" };
  }

  const fallback = (reason: string): Translation => ({
    ...fallbackTranslate(trimmed, lexicon),
    fallbackReason: reason,
  });

  if (createCompletion === undefined) {
    return fallback("OPENROUTER_API_KEY is not set");
  }

  try {
    const result = await createCompletion(buildTranslationRequest(trimmed, lexicon));

    if (result.finishReason === "length" || result.content === null) {
      return fallback(`incomplete completion (${result.finishReason ?? "no content"})`);
    }

    const output = parseModelOutput(result.content);

    return output === undefined
      ? fallback("model output did not match the schema")
      : toTranslation(output, lexicon);
  } catch (error) {
    return fallback(`OpenRouter request failed: ${describeError(error)}`);
  }
}
