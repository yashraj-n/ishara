import { useCallback, useEffect, useRef, useState } from "react";

import { captureTabAudio } from "@/features/meeting/tab-audio.ts";

import type { DictationStatus, RecordingSession } from "./recording-session.ts";
import { startRecording } from "./recording-session.ts";
import { DEFAULT_SILENCE_OPTIONS } from "./silence.ts";
import type { StreamSession } from "./stream-session.ts";
import { startStreaming } from "./stream-session.ts";
import { sttStreamingAvailable } from "./stt.functions.ts";
import { transcribeSpeech } from "./transcribe.functions.ts";

export type { DictationStatus } from "./recording-session.ts";

/** Where the speech comes from: the person's microphone, or a shared meeting tab (Meeting mode). */
export type AudioSource = "microphone" | "tab";

export interface UseLiveDictationOptions {
  /** A completed sentence. In streaming mode this fires per sentence while you keep talking. */
  readonly onFinal?: (text: string) => void;
  /** Live interim transcript (streaming mode only), updated continuously as you speak. */
  readonly onPartial?: (text: string) => void;
  /** Microphone level (0-1), ~20x/second while listening. */
  readonly onLevel?: (rms: number) => void;
}

export interface LiveDictation {
  readonly status: DictationStatus;
  /** Live interim transcript (streaming mode only); cleared on each final. */
  readonly partialText: string;
  readonly error: string | null;
  /** True once realtime streaming is confirmed available. */
  readonly streaming: boolean;
  /** The source being listened to, or null when idle. */
  readonly source: AudioSource | null;
  /** Starts listening; call from a click (a shared tab needs the browser's picker). */
  readonly start: (source?: AudioSource) => void;
  readonly stop: () => void;
}

async function transcribe(wavBase64: string): Promise<string> {
  const { text } = await transcribeSpeech({ data: { wavBase64 } });

  return text;
}

/**
 * Microphone dictation that prefers realtime streaming (Sarvam) and falls back to batch
 * transcription (OpenRouter) when streaming is not configured. Browser only: render inside
 * `<ClientOnly>`.
 */
export function useLiveDictation(options: UseLiveDictationOptions = {}): LiveDictation {
  const [status, setStatus] = useState<DictationStatus>("idle");
  const [partialText, setPartialText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [source, setSource] = useState<AudioSource | null>(null);

  const optionsRef = useRef(options);
  const streamRef = useRef<StreamSession | null>(null);
  const batchRef = useRef<RecordingSession | null>(null);
  const streamingRef = useRef(false);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    let active = true;

    sttStreamingAvailable().then(
      (result) => {
        if (active) {
          streamingRef.current = result.available;
          setStreaming(result.available);
        }
      },
      () => undefined,
    );

    return () => {
      active = false;
      streamRef.current?.cancel();
      batchRef.current?.cancel();
    };
  }, []);

  const startBatch = useCallback(() => {
    setStatus("connecting");

    const session = startRecording(
      {
        onStatus: (next) => {
          setStatus(next);

          if ((next === "idle" || next === "error") && batchRef.current === session) {
            batchRef.current = null;
            setSource(null);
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
      { transcribe, autoStop: DEFAULT_SILENCE_OPTIONS },
    );

    batchRef.current = session;
  }, []);

  const start = useCallback(
    (from: AudioSource = "microphone") => {
      if (streamRef.current !== null || batchRef.current !== null) {
        return;
      }

      setError(null);
      setPartialText("");

      if (!streamingRef.current) {
        if (from === "tab") {
          setError("Meeting mode needs realtime speech: set SARVAM_API_KEY on the server.");

          return;
        }

        setSource("microphone");
        startBatch();

        return;
      }

      setSource(from);

      const session = startStreaming(
        {
          onStatus: (next) => {
            setStatus(next);

            if ((next === "idle" || next === "error") && streamRef.current === session) {
              streamRef.current = null;
              setSource(null);
            }
          },
          onPartial: (text) => {
            setPartialText(text);
            optionsRef.current.onPartial?.(text);
          },
          onFinal: (text) => {
            setPartialText("");
            optionsRef.current.onFinal?.(text);
          },
          onLevel: (rms) => {
            optionsRef.current.onLevel?.(rms);
          },
          onError: setError,
          onUnavailable: () => {
            // The server has no key after all; drop to batch for this and future attempts.
            streamingRef.current = false;
            setStreaming(false);
            streamRef.current = null;

            if (from === "tab") {
              setSource(null);
              setStatus("error");
              setError("Meeting mode needs realtime speech: set SARVAM_API_KEY on the server.");
            } else {
              startBatch();
            }
          },
        },
        from === "tab" ? { openAudio: captureTabAudio, sourceName: "Tab audio" } : {},
      );

      streamRef.current = session;
    },
    [startBatch],
  );

  const stop = useCallback(() => {
    streamRef.current?.stop();
    batchRef.current?.stop();
  }, []);

  return { status, partialText, error, streaming, source, start, stop };
}
