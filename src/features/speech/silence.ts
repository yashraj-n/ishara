export interface SilenceOptions {
  /** RMS level (0-1) above which a frame counts as speech. */
  readonly threshold: number;
  /** Speech needed before silence can end the utterance, in milliseconds. */
  readonly minSpeechMs: number;
  /** Continuous silence after speech that ends the utterance, in milliseconds. */
  readonly silenceMs: number;
}

export const DEFAULT_SILENCE_OPTIONS: SilenceOptions = {
  threshold: 0.015,
  minSpeechMs: 250,
  silenceMs: 1200,
};

export interface SilenceDetector {
  /** Feeds one level frame. Returns true once, when the utterance has ended. */
  push(level: number, frameMs: number): boolean;
}

/** End-of-utterance detection from RMS level frames: speech first, then a run of silence. */
export function createSilenceDetector(
  options: SilenceOptions = DEFAULT_SILENCE_OPTIONS,
): SilenceDetector {
  let speechMs = 0;
  let silenceMs = 0;
  let ended = false;

  return {
    push(level, frameMs) {
      if (ended) {
        return false;
      }

      if (level >= options.threshold) {
        speechMs += frameMs;
        silenceMs = 0;

        return false;
      }

      if (speechMs < options.minSpeechMs) {
        return false;
      }

      silenceMs += frameMs;
      ended = silenceMs >= options.silenceMs;

      return ended;
    },
  };
}
