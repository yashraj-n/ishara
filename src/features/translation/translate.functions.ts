import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { ensureSessionId } from "@/features/auth/auth.server.ts";
import { requireUser } from "@/features/auth/middleware.ts";
import { recordEvent } from "@/features/telemetry/collect.server.ts";

import { translateText } from "./translator.server.ts";
import type { Translation } from "./types.ts";

function describeTokens(translation: Translation): string {
  return translation.tokens
    .map((token) => (token.kind === "sign" ? token.id.toUpperCase() : `[${token.text}]`))
    .join(" ");
}

const lexiconEntrySchema = z.object({
  id: z.string().min(1).max(64),
  gloss: z.string().max(64),
  english: z.array(z.string().max(80)).max(32).readonly(),
});

export const translateInputSchema = z.object({
  text: z.string().max(2000),
  lexicon: z.array(lexiconEntrySchema).max(2000).readonly(),
});

export type TranslateInput = z.infer<typeof translateInputSchema>;

/**
 * Text (any language) -> ISL sign order. Call from the browser with
 * `translateToSigns({ data: { text, lexicon } })`.
 */
export const translateToSigns = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(translateInputSchema)
  .handler(async ({ data }): Promise<Translation> => {
    const sessionId = ensureSessionId();
    const translation = await translateText(data.text, data.lexicon);

    recordEvent(sessionId, {
      at: Date.now(),
      type: "translate",
      detail: `"${data.text}" -> ${describeTokens(translation)}`,
    });

    return translation;
  });
