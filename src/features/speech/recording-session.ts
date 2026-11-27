import { bytesToBase64 } from "./base64.ts";
import pcmWorkletUrl from "./pcm-worklet.ts?worker&url";
import type { SilenceOptions } from "./silence.ts";
import { DEFAULT_SILENCE_OPTIONS, createSilenceDetector } from "./silence.ts";
import { concatInt16, encodeWav } from "./wav.ts";
import {
  LEVEL_FRAME_MS,
  PACKET_SECONDS,
  PCM_WORKLET_NAME,
  TARGET_SAMPLE_RATE,
  parseWorkletMessage,
} from "./worklet-protocol.ts";

export type DictationStatus = "idle" | "connecting" | "listening" | "finishing" | "error";

export interface RecordingHandlers {
  readonly onStatus: (status: DictationStatus) => void;
  /** The transcript. Not called when nothing was said. */
  readonly onFinal: (text: string) => void;
  readonly onError: (message: string) => void;
  readonly onLevel: (rms: number) => void;
}

export interface RecordingOptions {
  /** Turns one utterance (base64 WAV, 16 kHz mono) into text. */
  readonly transcribe: (wavBase64: string) => Promise<string>;
  /** End the utterance automatically after speech followed by silence. Off when undefined. */
  readonly autoStop?: SilenceOptions;
}

export interface RecordingSession {
  /** Stop recording and transcribe what was said. */
  stop(): void;
  /** Tear everything down without transcribing or calling handlers. */
  cancel(): void;
}

/** Transcription providers time out after 60 s; stop recording before that. */
const MAX_PACKETS = Math.floor(55 / PACKET_SECONDS);
const FLUSH_TIMEOUT_MS = 1000;

interface AudioGraph {
  readonly stream: MediaStream;
  readonly source: MediaStreamAudioSourceNode;
  readonly node: AudioWorkletNode;
}

function describeError(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String(error.message);
  }

  return String(error);
}

/**
 * One push-to-talk utterance: microphone -> AudioWorklet (16 kHz int16) -> WAV -> `transcribe`.
 * Call from a user gesture so the AudioContext may start.
 */
export function startRecording(
  handlers: RecordingHandlers,
  options: RecordingOptions,
): RecordingSession {
  let phase: "starting" | "recording" | "finishing" | "transcribing" | "closed" = "starting";
  let stopRequested = false;
  let audio: AudioGraph | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heardSpeech = false;
  const packets: Array<Int16Array> = [];
  const silence =
    options.autoStop === undefined ? undefined : createSilenceDetector(options.autoStop);

  let context: AudioContext;

  try {
    // Created synchronously so it counts as started by the user gesture (Safari).
    context = new AudioContext({ latencyHint: "interactive" });
  } catch (error) {
    queueMicrotask(() => {
      handlers.onError(`Audio is not available: ${describeError(error)}`);
      handlers.onStatus("error");
    });

    return { stop: () => undefined, cancel: () => undefined };
  }

  function clearTimer() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function teardownAudio() {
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

  function close() {
    phase = "closed";
    clearTimer();
    teardownAudio();
  }

  function fail(message: string) {
    if (phase === "closed") {
      return;
    }

    close();
    handlers.onError(message);
    handlers.onStatus("error");
  }

  function transcribe() {
    clearTimer();
    teardownAudio();

    if (packets.length === 0 || !heardSpeech) {
      close();
      handlers.onStatus("idle");

      return;
    }

    phase = "transcribing";
    const wav = encodeWav(concatInt16(packets), TARGET_SAMPLE_RATE);

    options
      .transcribe(bytesToBase64(wav))
      .then((text) => {
        if (phase === "closed") {
          return;
        }

        close();
        const transcript = text.trim();

        if (transcript !== "") {
          handlers.onFinal(transcript);
        }

        handlers.onStatus("idle");
      })
      .catch((error: unknown) => {
        fail(describeError(error));
      });
  }

  function addPacket(samples: Int16Array) {
    packets.push(samples);

    if (packets.length >= MAX_PACKETS) {
      stop();
    }
  }

  function stop() {
    if (phase === "starting") {
      stopRequested = true;

      return;
    }

    if (phase !== "recording" || audio === undefined) {
      return;
    }

    phase = "finishing";
    handlers.onStatus("finishing");
    timer = setTimeout(transcribe, FLUSH_TIMEOUT_MS);
    audio.node.port.postMessage({ type: "flush" });
  }

  function onWorkletMessage(event: MessageEvent<unknown>) {
    const message = parseWorkletMessage(event.data);

    if (message === undefined) {
      return;
    }

    switch (message.type) {
      case "chunk": {
        if (phase === "recording" || phase === "finishing") {
          addPacket(message.samples);
        }

        break;
      }
      case "flushed": {
        if (phase === "finishing") {
          if (message.samples !== null) {
            addPacket(message.samples);
          }

          transcribe();
        }

        break;
      }
      case "level": {
        handlers.onLevel(message.rms);

        // Pure silence is never sent, so the transcriber can't invent words for it.
        if (message.rms >= (options.autoStop ?? DEFAULT_SILENCE_OPTIONS).threshold) {
          heardSpeech = true;
        }

        if (phase === "recording" && silence?.push(message.rms, LEVEL_FRAME_MS) === true) {
          stop();
        }

        break;
      }
    }
  }

  async function startAudio() {
    const [microphone, worklet, resumed] = await Promise.allSettled([
      navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 1 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      }),
      context.audioWorklet.addModule(pcmWorkletUrl),
      context.resume(),
    ]);

    if (microphone.status === "rejected") {
      fail(`Microphone unavailable: ${describeError(microphone.reason)}`);

      return;
    }

    const stream = microphone.value;
    const failure =
      worklet.status === "rejected"
        ? `Audio worklet failed to load: ${describeError(worklet.reason)}`
        : resumed.status === "rejected"
          ? `Audio could not start: ${describeError(resumed.reason)}`
          : undefined;

    if (phase === "closed" || failure !== undefined) {
      for (const track of stream.getTracks()) {
        track.stop();
      }

      if (failure !== undefined) {
        fail(failure);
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
    });

    node.port.onmessage = onWorkletMessage;
    // The node writes no output, so this only keeps it in the rendered graph.
    source.connect(node).connect(context.destination);
    audio = { stream, source, node };
    phase = "recording";
    handlers.onStatus("listening");

    if (stopRequested) {
      stop();
    }
  }

  startAudio().catch((error: unknown) => {
    fail(`Audio could not start: ${describeError(error)}`);
  });

  return { stop, cancel: close };
}
