/** One sign the avatar knows, plus the English words and phrases that map to it. */
export interface SignLexiconEntry {
  /** Stable id the avatar uses to look up the sign clip, e.g. `thank-you`. */
  readonly id: string;
  /** Caption shown while the sign plays, e.g. `THANK-YOU`. */
  readonly gloss: string;
  /** Lowercase English words or phrases this sign covers, e.g. `["thank you", "thanks"]`. */
  readonly english: ReadonlyArray<string>;
}

export type SignToken =
  | { readonly kind: "sign"; readonly id: string }
  /** Uppercase A-Z letters only, e.g. `RAVI`. */
  | { readonly kind: "fingerspell"; readonly text: string };

/** Facial grammar to hold over the whole utterance. */
export type NonManual = "question" | "negation" | "none";

export interface Translation {
  /** Signs in ISL order. */
  readonly tokens: ReadonlyArray<SignToken>;
  readonly nonManual: NonManual;
  /** English meaning of the utterance (the model's translation, or the input for the fallback). */
  readonly english: string;
  /** `llm` when DeepSeek produced the order, `fallback` for the rule-based mapping. */
  readonly source: "llm" | "fallback";
  /** Why the LLM was not used, when `source` is `fallback`. For debugging only. */
  readonly fallbackReason?: string;
}
