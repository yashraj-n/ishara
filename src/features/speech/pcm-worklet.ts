/**
 * AudioWorklet processor: microphone frames -> 16 kHz mono int16 packets of exactly one second.
 * Loaded with `audioWorklet.addModule()` via Vite's `?worker&url`, so it is bundled on its own and
 * must only import dependency-free modules.
 */
import { createChunker } from "./chunker.ts";
import { float32ToInt16 } from "./pcm.ts";
import { createResampler, mixToMono } from "./resample.ts";
import { rms } from "./rms.ts";
import type { WorkletMessage } from "./worklet-protocol.ts";
import {
  LEVEL_FRAME_SAMPLES,
  PACKET_SAMPLES,
  PCM_WORKLET_NAME,
  TARGET_SAMPLE_RATE,
  isFlushRequest,
} from "./worklet-protocol.ts";

// AudioWorkletGlobalScope members, which TypeScript's DOM lib does not declare.
declare const sampleRate: number;

interface PcmProcessorOptions {
  readonly processorOptions?: { readonly frameSamples?: number };
}

declare abstract class AudioWorkletProcessor {
  constructor(options?: PcmProcessorOptions);
  readonly port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processorCtor: new (options?: PcmProcessorOptions) => AudioWorkletProcessor,
): void;

class PcmProcessor extends AudioWorkletProcessor {
  private readonly resampler = createResampler(sampleRate, TARGET_SAMPLE_RATE);
  private readonly chunker: ReturnType<typeof createChunker>;
  private readonly levelFrame = new Float32Array(LEVEL_FRAME_SAMPLES);
  private levelFilled = 0;

  constructor(options?: PcmProcessorOptions) {
    super(options);
    this.chunker = createChunker(options?.processorOptions?.frameSamples ?? PACKET_SAMPLES);
    this.port.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (isFlushRequest(event.data)) {
        const samples = this.chunker.flush();
        this.post({ type: "flushed", samples }, samples === null ? [] : [samples.buffer]);
      }
    });
    this.port.start();
  }

  process(inputs: ReadonlyArray<ReadonlyArray<Float32Array>>): boolean {
    const channels = inputs[0];

    if (channels === undefined || channels.length === 0) {
      return true;
    }

    const samples = this.resampler.push(mixToMono(channels));

    this.trackLevel(samples);

    for (const chunk of this.chunker.push(float32ToInt16(samples))) {
      this.post({ type: "chunk", samples: chunk }, [chunk.buffer]);
    }

    return true;
  }

  private trackLevel(samples: Float32Array) {
    for (let offset = 0; offset < samples.length;) {
      const count = Math.min(LEVEL_FRAME_SAMPLES - this.levelFilled, samples.length - offset);
      this.levelFrame.set(samples.subarray(offset, offset + count), this.levelFilled);
      this.levelFilled += count;
      offset += count;

      if (this.levelFilled === LEVEL_FRAME_SAMPLES) {
        this.post({ type: "level", rms: rms(this.levelFrame) });
        this.levelFilled = 0;
      }
    }
  }

  private post(message: WorkletMessage, transfer: Array<Transferable> = []) {
    this.port.postMessage(message, transfer);
  }
}

registerProcessor(PCM_WORKLET_NAME, PcmProcessor);
