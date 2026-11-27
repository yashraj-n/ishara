import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { translateText } from "./translator.server.ts";
import type { Translation } from "./types.ts";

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
  .validator(translateInputSchema)
  .handler(async ({ data }): Promise<Translation> => translateText(data.text, data.lexicon));
