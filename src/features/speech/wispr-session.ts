import { bytesToBase64 } from "./base64.ts";
import pcmWorkletUrl from "./pcm-worklet.ts?worker&url";
import { int16ToLittleEndianBytes } from "./pcm.ts";
import type { WisprSessionContext } from "./protocol.ts";
import {
  appendMessage,
  authMessage,
  clientWebSocketUrl,
  commitMessage,
  parseServerMessage,
} from "./protocol.ts";
import { rmsInt16 } from "./rms.ts";
import type { SilenceOptions } from "./silence.ts";
import { createSilenceDetector } from "./silence.ts";
import { LEVEL_FRAME_MS, PCM_WORKLET_NAME, parseWorkletMessage } from "./worklet-protocol.ts";

export type DictationStatus = "idle" | "connecting" | "listening" | "finishing" | "error";

export interface WisprSessionHandlers {
  readonly onStatus: (status: DictationStatus) => void;
  readonly onPartial: (text: string) => void;
  /** The committed transcript. Not called when nothing was said. */
  readonly onFinal: (text: string) => void;
  readonly onError: (message: string) => void;
  readonly onLevel: (rms: number) => void;
}

export interface WisprSessionOptions extends WisprSessionContext {
  /** Resolves to a Wispr client JWT. */
  readonly getToken: () => Promise<string>;
  /** End the utterance automatically after speech followed by silence. Off when undefined. */
  readonly autoStop?: SilenceOptions;
}

export interface WisprSession {
  /** Stop recording, commit the audio and wait for the final transcript. */
  stop(): void;
  /** Tear everything down without waiting for a transcript or calling handlers. */
  cancel(): void;
}

/** Wispr accepts at most 6 minutes per session; stop a little before that. */
const MAX_PACKETS = 5 * 60;
const FLUSH_TIMEOUT_MS = 1000;
const FINAL_TIMEOUT_MS = 20_000;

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
 * One push-to-talk utterance: microphone -> AudioWorklet (16 kHz int16, 1 s packets) -> Wispr
 * client WebSocket. Call from a user gesture so the AudioContext may start. Audio recorded before
 * the socket authenticates is queued and sent once it does.
 */
export function startWisprSession(
  handlers: WisprSessionHandlers,
  options: WisprSessionOptions,
): WisprSession {
  let phase: "starting" | "recording" | "finishing" | "closed" = "starting";
  let stopRequested = false;
  let audio: AudioGraph | undefined;
  let socket: WebSocket | undefined;
  let authed = false;
  let pendingPackets: Array<string> = [];
  let pendingVolumes: Array<number> = [];
  let sentPackets = 0;
  let recordedPackets = 0;
  let commitWhenAuthed = false;
  let committed = false;
  let lastText = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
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

  function closeSocket() {
    if (socket !== undefined) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;

      if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
        socket.close(1000);
      }

      socket = undefined;
    }
  }

  function close() {
    phase = "closed";
    clearTimer();
    teardownAudio();
    closeSocket();
  }

  function fail(message: string) {
    if (phase === "closed") {
      return;
    }

    close();
    handlers.onError(message);
    handlers.onStatus("error");
  }

  function finish(text: string) {
    if (phase === "closed") {
      return;
    }

    close();

    const transcript = text.trim();

    if (transcript !== "") {
      handlers.onFinal(transcript);
    }

    handlers.onStatus("idle");
  }

  function sendPending() {
    if (!authed || socket?.readyState !== WebSocket.OPEN || pendingPackets.length === 0) {
      return;
    }

    socket.send(appendMessage(sentPackets, pendingPackets, pendingVolumes));
    sentPackets += pendingPackets.length;
    pendingPackets = [];
    pendingVolumes = [];
  }

  function commit() {
    sendPending();
    socket?.send(commitMessage(recordedPackets));
    committed = true;
  }

  function addPacket(samples: Int16Array) {
    pendingPackets.push(bytesToBase64(int16ToLittleEndianBytes(samples)));
    pendingVolumes.push(rmsInt16(samples));
    recordedPackets += 1;
    sendPending();

    if (recordedPackets >= MAX_PACKETS) {
      stop();
    }
  }

  /** After the last packet is recorded: commit now, or once the socket authenticates. */
  function upload() {
    teardownAudio();

    if (recordedPackets === 0) {
      finish("");

      return;
    }

    clearTimer();
    timer = setTimeout(() => {
      if (lastText === "") {
        fail("Timed out waiting for Wispr's transcript");
      } else {
        finish(lastText);
      }
    }, FINAL_TIMEOUT_MS);

    if (authed) {
      commit();
    } else {
      commitWhenAuthed = true;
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
    timer = setTimeout(upload, FLUSH_TIMEOUT_MS);
    audio.node.port.postMessage({ type: "flush" });
  }

  function onWorkletMessage(event: MessageEvent<unknown>) {
    const message = parseWorkletMessage(event.data);

    if (message === undefined) {
      return;
    }

    switch (message.type) {
      case "chunk":
        if (phase === "recording" || phase === "finishing") {
          addPacket(message.samples);
        }
        break;
      case "flushed":
        if (phase === "finishing") {
          if (message.samples !== null) {
            addPacket(message.samples);
          }

          clearTimer();
          upload();
        }
        break;
      case "level":
        handlers.onLevel(message.rms);

        if (phase === "recording" && silence?.push(message.rms, LEVEL_FRAME_MS) === true) {
          stop();
        }
        break;
    }
  }

  function onSocketMessage(event: MessageEvent<unknown>) {
    if (typeof event.data !== "string") {
      return;
    }

    const message = parseServerMessage(event.data);

    switch (message.type) {
      case "auth":
        authed = true;
        sendPending();

        if (commitWhenAuthed && !committed) {
          commit();
        }
        break;
      case "text":
        if (message.final) {
          finish(message.text);
        } else {
          lastText = message.text;
          handlers.onPartial(message.text);
        }
        break;
      case "error":
        fail(`Wispr: ${message.message}`);
        break;
      case "info":
      case "unknown":
        break;
    }
  }

  function openSocket(token: string) {
    const ws = new WebSocket(clientWebSocketUrl(token));
    socket = ws;
    ws.onopen = () => {
      ws.send(authMessage(token, options));
    };
    ws.onmessage = onSocketMessage;
    ws.onclose = (event) => {
      if (committed && lastText !== "") {
        finish(lastText);
      } else {
        const reason = event.reason === "" ? "" : `: ${event.reason}`;
        fail(`Wispr connection closed (${event.code})${reason}`);
      }
    };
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

    const failure =
      microphone.status === "rejected"
        ? `Microphone unavailable: ${describeError(microphone.reason)}`
        : worklet.status === "rejected"
          ? `Audio worklet failed to load: ${describeError(worklet.reason)}`
          : resumed.status === "rejected"
            ? `Audio could not start: ${describeError(resumed.reason)}`
            : undefined;

    if (microphone.status === "rejected") {
      fail(failure ?? "Microphone unavailable");

      return;
    }

    const stream = microphone.value;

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

  options
    .getToken()
    .then((token) => {
      if (phase !== "closed") {
        openSocket(token);
      }
    })
    .catch((error: unknown) => {
      fail(`Could not get a Wispr token: ${describeError(error)}`);
    });

  startAudio().catch((error: unknown) => {
    fail(`Audio could not start: ${describeError(error)}`);
  });

  return {
    stop,
    cancel: close,
  };
}
