import { useCallback, useEffect, useRef, useState } from "react";

import type { DictationStatus, RecordingSession } from "./recording-session.ts";
import { startRecording } from "./recording-session.ts";
import type { SilenceOptions } from "./silence.ts";
import { DEFAULT_SILENCE_OPTIONS } from "./silence.ts";
import { transcribeSpeech } from "./transcribe.functions.ts";

export type { DictationStatus } from "./recording-session.ts";

export interface UseDictationOptions {
  /** Called once per utterance with the transcript. */
  readonly onFinal?: (text: string) => void;
  /**
   * End the utterance after speech followed by silence (RMS based). `true` uses
   * `DEFAULT_SILENCE_OPTIONS`; an object overrides parts of it. Off by default (push-to-talk).
   */
  readonly autoStop?: boolean | Partial<SilenceOptions>;
  /** Microphone RMS level (0-1), about 20 times a second while recording. */
  readonly onLevel?: (rms: number) => void;
}

export interface Dictation {
  readonly status: DictationStatus;
  readonly error: string | null;
  /** Start recording. Call from a click or key handler. No-op while recording. */
  readonly start: () => void;
  /** Stop recording and transcribe (the transcript arrives through `onFinal`). */
  readonly stop: () => void;
}

function resolveAutoStop(autoStop: UseDictationOptions["autoStop"]): SilenceOptions | undefined {
  if (autoStop === undefined || autoStop === false) {
    return undefined;
  }

  return autoStop === true ? DEFAULT_SILENCE_OPTIONS : { ...DEFAULT_SILENCE_OPTIONS, ...autoStop };
}

async function transcribe(wavBase64: string): Promise<string> {
  const { text } = await transcribeSpeech({ data: { wavBase64 } });

  return text;
}

/**
 * Push-to-talk dictation: records one utterance, then transcribes it through OpenRouter.
 * Browser only: render the calling component inside `<ClientOnly>`. Options are read when
 * `start()` is called, callbacks on every event.
 */
export function useDictation(options: UseDictationOptions = {}): Dictation {
  const [status, setStatus] = useState<DictationStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useRef(options);
  const sessionRef = useRef<RecordingSession | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(
    () => () => {
      sessionRef.current?.cancel();
      sessionRef.current = null;
    },
    [],
  );

  const start = useCallback(() => {
    if (sessionRef.current !== null) {
      return;
    }

    setError(null);
    setStatus("connecting");

    // Handlers only fire asynchronously, after `session` is initialized.
    const session = startRecording(
      {
        onStatus: (next) => {
          setStatus(next);

          if ((next === "idle" || next === "error") && sessionRef.current === session) {
            sessionRef.current = null;
          }
        },
        onFinal: (text) => {
          optionsRef.current.onFinal?.(text);
        },
        onError: setError,
        onLevel: (rms) => {
          optionsRef.current.onLevel?.(rms);
        },
      },
      { transcribe, autoStop: resolveAutoStop(optionsRef.current.autoStop) },
    );

    sessionRef.current = session;
  }, []);

  const stop = useCallback(() => {
    sessionRef.current?.stop();
  }, []);

  return { status, error, start, stop };
}
