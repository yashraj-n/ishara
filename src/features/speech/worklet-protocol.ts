/** Speech-to-text works on 16 kHz mono 16-bit PCM. */
export const TARGET_SAMPLE_RATE = 16_000;
/** The worklet hands audio to the main thread in one-second packets (batch transcription). */
export const PACKET_SAMPLES = 16_000;
/** Streaming frame: ~100 ms, under Sarvam's 500 ms per-frame cap, for low-latency live transcription. */
export const STREAM_FRAME_SAMPLES = 1600;
export const PACKET_SECONDS = PACKET_SAMPLES / TARGET_SAMPLE_RATE;
/** Level meter / silence detection frame. */
export const LEVEL_FRAME_SAMPLES = 800;
export const LEVEL_FRAME_MS = (LEVEL_FRAME_SAMPLES / TARGET_SAMPLE_RATE) * 1000;

export const PCM_WORKLET_NAME = "pcm-16k";

/** Longest utterance sent for transcription (providers time out after 60 s). */
export const MAX_AUDIO_SECONDS = 60;

/** Main thread -> worklet. */
export interface FlushRequest {
  readonly type: "flush";
}

/** Worklet -> main thread. */
export type WorkletMessage =
  /** A full packet of `PACKET_SAMPLES` int16 samples. */
  | { readonly type: "chunk"; readonly samples: Int16Array }
  /** RMS (0-1) of the last `LEVEL_FRAME_SAMPLES` samples at 16 kHz. */
  | { readonly type: "level"; readonly rms: number }
  /** Reply to `flush`: the zero-padded last packet, or null when nothing was buffered. */
  | { readonly type: "flushed"; readonly samples: Int16Array | null };

function isInt16Array(value: unknown): value is Int16Array {
  return Object.prototype.toString.call(value) === "[object Int16Array]";
}

export function isFlushRequest(value: unknown): value is FlushRequest {
  return typeof value === "object" && value !== null && "type" in value && value.type === "flush";
}

export function parseWorkletMessage(value: unknown): WorkletMessage | undefined {
  if (typeof value !== "object" || value === null || !("type" in value)) {
    return undefined;
  }

  if (value.type === "level" && "rms" in value && typeof value.rms === "number") {
    return { type: "level", rms: value.rms };
  }

  if (!("samples" in value)) {
    return undefined;
  }

  const { samples } = value;

  if (value.type === "chunk" && isInt16Array(samples)) {
    return { type: "chunk", samples };
  }

  if (value.type === "flushed" && (samples === null || isInt16Array(samples))) {
    return { type: "flushed", samples };
  }

  return undefined;
}
