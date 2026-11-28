/**
 * Splits a live (still growing) transcript into short chunks that are translated and signed while
 * the person keeps talking. Works on words of any language or script: each chunk goes to the LLM
 * translator, so Marathi, Hindi, Tamil, code-mixed speech and so on all sign live.
 *
 * Speech recognisers revise the last word or two of a partial transcript as more audio arrives,
 * so the newest `holdbackWords` words are never sent until a later partial (or the final) settles
 * them. Words already sent are never sent again, even if a later partial rewrites them.
 */
export interface LiveChunker {
  /** Feed the latest partial transcript of the current sentence; returns chunks ready to sign. */
  push(partial: string, now: number): Array<string>;
  /** The sentence is final: returns what was not sent yet (or null) and resets for the next one. */
  finish(final: string): string | null;
}

export interface LiveChunkerOptions {
  /** Send once this many settled words are waiting. */
  readonly chunkWords: number;
  /** Newest words held back because the recogniser may still revise them. */
  readonly holdbackWords: number;
  /** Send whatever has settled if nothing was sent for this long (slow speech). */
  readonly maxWaitMs: number;
}

export const DEFAULT_CHUNKER_OPTIONS: LiveChunkerOptions = {
  chunkWords: 3,
  holdbackWords: 1,
  maxWaitMs: 1200,
};

/** A word that ends a clause: Latin, Devanagari danda, Arabic-script (Urdu) punctuation. */
const CLAUSE_END = /[,.!?;:।॥،؟]$/u;

function splitWords(text: string): Array<string> {
  return text.split(/\s+/u).filter((word) => word !== "");
}

export function createLiveChunker(
  options: LiveChunkerOptions = DEFAULT_CHUNKER_OPTIONS,
): LiveChunker {
  let sent = 0;
  let lastSentAt: number | null = null;

  return {
    push(partial, now) {
      lastSentAt ??= now;

      const words = splitWords(partial);
      const settledEnd = words.length - options.holdbackWords;
      const chunks: Array<string> = [];

      while (sent < settledEnd) {
        const waiting = words.slice(sent, settledEnd);
        const clauseEnd = waiting.findIndex((word) => CLAUSE_END.test(word));
        const ready = waiting.length >= options.chunkWords || now - lastSentAt >= options.maxWaitMs;

        if (clauseEnd === -1 && !ready) {
          break;
        }

        const take = clauseEnd === -1 ? waiting.length : clauseEnd + 1;

        chunks.push(waiting.slice(0, take).join(" "));
        sent += take;
        lastSentAt = now;
      }

      return chunks;
    },
    finish(final) {
      const rest = splitWords(final).slice(sent);

      sent = 0;
      lastSentAt = null;

      return rest.length === 0 ? null : rest.join(" ");
    },
  };
}
