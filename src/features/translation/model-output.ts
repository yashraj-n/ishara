import { z } from "zod";

import { indexLexicon, normalizeFingerspell, normalizePhrase } from "./lexicon.ts";
import type { SignLexiconEntry, SignToken, Translation } from "./types.ts";

/**
 * What the model returns. Tokens are a flat `{ kind, value }` object rather than a union so the
 * strict JSON schema stays within what every structured-output provider supports.
 */
export const modelOutputSchema = z.object({
  english: z.string(),
  tokens: z.array(
    z.object({
      kind: z.enum(["sign", "fingerspell"]),
      value: z.string(),
    }),
  ),
  nonManual: z.enum(["question", "negation", "none"]),
});

export type ModelOutput = z.infer<typeof modelOutputSchema>;

/** JSON schema sent as `response_format.json_schema.schema`. Mirrors `modelOutputSchema`. */
export const MODEL_OUTPUT_JSON_SCHEMA = {
  type: "object",
  properties: {
    english: {
      type: "string",
      description: "The utterance translated into plain English.",
    },
    tokens: {
      type: "array",
      description: "Signs in Indian Sign Language order.",
      items: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["sign", "fingerspell"],
            description: "`sign` for a lexicon sign id, `fingerspell` for letters.",
          },
          value: {
            type: "string",
            description: "A lexicon sign id, or uppercase A-Z letters to fingerspell.",
          },
        },
        required: ["kind", "value"],
        additionalProperties: false,
      },
    },
    nonManual: {
      type: "string",
      enum: ["question", "negation", "none"],
      description: "Facial grammar for the whole utterance.",
    },
  },
  required: ["english", "tokens", "nonManual"],
  additionalProperties: false,
} as const;

/**
 * Turns validated model output into a `Translation`. Sign ids are matched case-insensitively,
 * then against the lexicon's English phrases (the model sometimes writes `thank you` for
 * `thank-you`). Anything still unknown is fingerspelled. Fingerspelling is reduced to A-Z and
 * empty tokens are dropped.
 */
export function toTranslation(
  output: ModelOutput,
  lexicon: ReadonlyArray<SignLexiconEntry>,
): Translation {
  const index = indexLexicon(lexicon);
  const tokens: Array<SignToken> = [];

  for (const token of output.tokens) {
    if (token.kind === "sign") {
      const id =
        index.ids.get(token.value.trim().toLowerCase()) ??
        index.phrases.get(normalizePhrase(token.value));

      if (id !== undefined) {
        tokens.push({ kind: "sign", id });
        continue;
      }
    }

    const letters = normalizeFingerspell(token.value);

    if (letters !== "") {
      tokens.push({ kind: "fingerspell", text: letters });
    }
  }

  return {
    tokens,
    nonManual: output.nonManual,
    english: output.english.trim(),
    source: "llm",
  };
}

/** Parses the raw completion text. Returns undefined when it is not valid JSON or off-schema. */
export function parseModelOutput(content: string): ModelOutput | undefined {
  let json: unknown;

  try {
    json = JSON.parse(content);
  } catch {
    return undefined;
  }

  const result = modelOutputSchema.safeParse(json);

  return result.success ? result.data : undefined;
}
