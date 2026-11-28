import { z } from "zod";

import { bytesToBase64 } from "./base64.ts";
import pcmWorkletUrl from "./pcm-worklet.ts?worker&url";
import { int16ToLittleEndianBytes } from "./pcm.ts";
import { parseWorkletMessage } from "./worklet-protocol.ts";
import { PCM_WORKLET_NAME, STREAM_FRAME_SAMPLES } from "./worklet-protocol.ts";

export type StreamStatus = "idle" | "connecting" | "listening" | "finishing" | "error";

export interface StreamHandlers {
  readonly onStatus: (status: StreamStatus) => void;
  /** Live interim transcript of the current utterance; replaced as it grows, cleared on final. */
  readonly onPartial: (text: string) => void;
  /** A completed sentence (Sarvam decided the utterance ended). */
  readonly onFinal: (text: string) => void;
  readonly onLevel: (rms: number) => void;
  readonly onError: (message: string) => void;
  /** Streaming is not available (no key / upstream refused); the caller should use batch instead. */
  readonly onUnavailable: () => void;
}

export interface StreamOptions {
  /**
   * Opens the audio to transcribe. Defaults to the microphone; Meeting mode passes a shared tab.
   * Called synchronously, so a picker that needs the user gesture still gets it.
   */
  readonly openAudio?: () => Promise<MediaStream>;
  /** Names the audio source in error messages. */
  readonly sourceName?: string;
}

function openMicrophone(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: { ideal: 1 },
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
}

export interface StreamSession {
  /** Stop listening; waits briefly for the last final transcript, then closes. */
  stop(): void;
  /** Tear down immediately without further callbacks. */
  cancel(): void;
}

/** Matches server/stt-relay.ts STT_PATH and STT_UNAVAILABLE_CODE. */
const STT_PATH = "/api/stt";
const UNAVAILABLE_CODE = 4401;
const FINAL_GRACE_MS = 2500;
const MAX_PENDING_FRAMES = 50;

interface AudioGraph {
  readonly stream: MediaStream;
  readonly source: MediaStreamAudioSourceNode;
  readonly node: AudioWorkletNode;
}

const messageSchema = z.object({
  event: z.string().optional(),
  text: z.string().optional(),
  message: z.string().optional(),
  is_fatal: z.boolean().optional(),
});

type SarvamMessage = z.infer<typeof messageSchema>;

type OutboundFrame =
  | { readonly event: "audio_input"; readonly audio: string }
  | { readonly event: "end" };

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function socketUrl(): string {
  const secure = window.location.protocol === "https:";

  return `${secure ? "wss:" : "ws:"}//${window.location.host}${STT_PATH}`;
}

function parseMessage(data: string): SarvamMessage | null {
  try {
    const raw: unknown = JSON.parse(data);
    const parsed = messageSchema.safeParse(raw);

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Streams microphone audio to Sarvam realtime STT through our server proxy. Emits live partial
 * transcripts and a final per spoken sentence (Sarvam segments by voice activity), so the caller
 * can translate and sign each sentence while the person keeps talking. Call from a user gesture.
 */
export function startStreaming(
  handlers: StreamHandlers,
  { openAudio = openMicrophone, sourceName = "Microphone" }: StreamOptions = {},
): StreamSession {
  let phase: "starting" | "listening" | "finishing" | "closed" = "starting";
  let audio: AudioGraph | undefined;
  let socketOpen = false;
  const pending: Array<string> = [];
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  let lastPartial = "";

  let context: AudioContext;

  try {
    context = new AudioContext({ latencyHint: "interactive" });
  } catch (error) {
    queueMicrotask(() => {
      handlers.onError(`Audio is not available: ${describeError(error)}`);
      handlers.onStatus("error");
    });

    return { stop: () => undefined, cancel: () => undefined };
  }

  const socket = new WebSocket(socketUrl());

  function teardownAudio(): void {
    if (audio !== undefined) {
      audio.node.port.onmessage = null;
      audio.node.disconnect();
      audio.source.disconnect();

      for (const track of audio.stream.getTracks()) {
        track.stop();
      }

      audio = undefined;
    }

    if (context.state !== "closed") {
      context.close().catch(() => undefined);
    }
  }

  function close(): void {
    phase = "closed";

    if (graceTimer !== undefined) {
      clearTimeout(graceTimer);
      graceTimer = undefined;
    }

    teardownAudio();

    if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
      socket.close(1000);
    }
  }

  /** Hands out the last partial as a final when the stream ends without one. */
  function flushPartial(): void {
    const text = lastPartial.trim();

    lastPartial = "";

    if (text !== "") {
      handlers.onFinal(text);
    }
  }

  function send(message: OutboundFrame): void {
    const text = JSON.stringify(message);

    if (socketOpen) {
      socket.send(text);
    } else if (pending.length < MAX_PENDING_FRAMES) {
      pending.push(text);
    }
  }

  function onWorkletMessage(event: MessageEvent<unknown>): void {
    const message = parseWorkletMessage(event.data);

    if (message === undefined) {
      return;
    }

    if (message.type === "chunk") {
      send({
        event: "audio_input",
        audio: bytesToBase64(int16ToLittleEndianBytes(message.samples)),
      });
    } else if (message.type === "level") {
      handlers.onLevel(message.rms);
    }
  }

  socket.onopen = () => {
    socketOpen = true;

    for (const text of pending) {
      socket.send(text);
    }

    pending.length = 0;

    if (phase === "starting") {
      phase = "listening";
      handlers.onStatus("listening");
    }
  };

  socket.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data !== "string" || phase === "closed") {
      return;
    }

    const message = parseMessage(event.data);

    if (message === null) {
      return;
    }

    if (message.event === "transcript.partial") {
      lastPartial = message.text ?? "";
      handlers.onPartial(lastPartial);
    } else if (message.event === "transcript.final") {
      lastPartial = "";
      handlers.onPartial("");

      const text = (message.text ?? "").trim();

      if (text !== "") {
        handlers.onFinal(text);
      }

      if (phase === "finishing") {
        close();
        handlers.onStatus("idle");
      }
    } else if (message.event === "session.end") {
      if (phase === "finishing") {
        close();
        flushPartial();
        handlers.onStatus("idle");
      }
    } else if (message.event === "error" && message.is_fatal === true) {
      close();
      flushPartial();
      handlers.onError(`Transcription error: ${message.message ?? "unknown"}`);
      handlers.onStatus("error");
    }
  };

  socket.onclose = (event: CloseEvent) => {
    if (phase === "closed") {
      return;
    }

    teardownAudio();

    if (event.code === UNAVAILABLE_CODE) {
      phase = "closed";
      handlers.onUnavailable();
    } else if (phase === "finishing") {
      phase = "closed";
      flushPartial();
      handlers.onStatus("idle");
    } else {
      phase = "closed";
      flushPartial();
      handlers.onError("Transcription connection closed.");
      handlers.onStatus("error");
    }
  };

  socket.onerror = () => {
    // A failed connection surfaces as onclose; nothing to do here.
  };

  async function startAudio(): Promise<void> {
    const [microphone, worklet, resumed] = await Promise.allSettled([
      openAudio(),
      context.audioWorklet.addModule(pcmWorkletUrl),
      context.resume(),
    ]);

    if (microphone.status === "rejected") {
      close();
      handlers.onError(`${sourceName} unavailable: ${describeError(microphone.reason)}`);
      handlers.onStatus("error");

      return;
    }

    const stream = microphone.value;

    // Stopped or cancelled while the picker or permission prompt was open.
    const stopped = phase !== "starting" && phase !== "listening";

    if (stopped || worklet.status === "rejected" || resumed.status === "rejected") {
      for (const track of stream.getTracks()) {
        track.stop();
      }

      return;
    }

    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, PCM_WORKLET_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: "explicit",
      channelInterpretation: "speakers",
      processorOptions: { frameSamples: STREAM_FRAME_SAMPLES },
    });

    node.port.onmessage = onWorkletMessage;
    source.connect(node).connect(context.destination);
    audio = { stream, source, node };

    // The source went away (e.g. "Stop sharing" on a shared tab): finish like a stop.
    for (const track of stream.getTracks()) {
      track.addEventListener("ended", stop, { once: true });
    }
  }

  handlers.onStatus("connecting");
  startAudio().catch((error: unknown) => {
    close();
    handlers.onError(`Audio could not start: ${describeError(error)}`);
    handlers.onStatus("error");
  });

  function stop(): void {
    if (phase !== "listening" && phase !== "starting") {
      return;
    }

    phase = "finishing";
    handlers.onStatus("finishing");
    teardownAudio();
    send({ event: "end" });
    // Close even if the final never arrives.
    graceTimer = setTimeout(() => {
      flushPartial();
      close();
      handlers.onStatus("idle");
    }, FINAL_GRACE_MS);
  }

  return { stop, cancel: close };
}
