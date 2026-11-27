export interface Resampler {
  /** Feeds input samples and returns every output sample that is now complete. */
  push(input: Float32Array): Float32Array;
}

/**
 * Streaming mono resampler for audio arriving in small blocks (an AudioWorklet delivers 128
 * frames at a time, which rarely divides evenly by the rate ratio). Downsampling averages the
 * input samples under each output sample, a box filter that removes most aliasing for speech.
 * Upsampling interpolates linearly. Leftover input carries over to the next call.
 */
export function createResampler(inputRate: number, outputRate: number): Resampler {
  if (!(inputRate > 0) || !(outputRate > 0)) {
    throw new RangeError(`Invalid sample rates ${inputRate} -> ${outputRate}`);
  }

  if (inputRate === outputRate) {
    return { push: (input) => input.slice() };
  }

  const step = inputRate / outputRate;
  let pending = new Float32Array(0);
  /** Fractional index into `pending` where the next output sample starts. */
  let position = 0;

  return {
    push(input) {
      const buffer = new Float32Array(pending.length + input.length);
      buffer.set(pending);
      buffer.set(input, pending.length);

      const output: Array<number> = [];

      if (step > 1) {
        while (position + step <= buffer.length) {
          const start = Math.floor(position);
          const end = Math.floor(position + step);
          let sum = 0;

          for (let index = start; index < end; index += 1) {
            sum += buffer[index] ?? 0;
          }

          output.push(sum / (end - start));
          position += step;
        }
      } else {
        while (Math.floor(position) + 1 < buffer.length) {
          const index = Math.floor(position);
          const fraction = position - index;
          const a = buffer[index] ?? 0;
          const b = buffer[index + 1] ?? 0;

          output.push(a + (b - a) * fraction);
          position += step;
        }
      }

      const consumed = Math.min(Math.floor(position), buffer.length);
      pending = buffer.slice(consumed);
      position -= consumed;

      return Float32Array.from(output);
    },
  };
}

/** Averages all channels of one render quantum into a single mono channel. */
export function mixToMono(channels: ReadonlyArray<Float32Array>): Float32Array {
  const first = channels[0];

  if (first === undefined) {
    return new Float32Array(0);
  }

  if (channels.length === 1) {
    return first.slice();
  }

  const mono = new Float32Array(first.length);

  for (const channel of channels) {
    for (let index = 0; index < mono.length; index += 1) {
      mono[index] = (mono[index] ?? 0) + (channel[index] ?? 0) / channels.length;
    }
  }

  return mono;
}
