import { describe, expect, it } from "vitest";

import { createResampler, mixToMono } from "./resample.ts";

function sine(frequency: number, rate: number, seconds: number): Float32Array {
  return Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, index) => Math.sin((2 * Math.PI * frequency * index) / rate) * 0.5,
  );
}

/** Splits like an AudioWorklet does: 128 frames per render quantum. */
function quanta(samples: Float32Array, size = 128): Array<Float32Array> {
  const blocks: Array<Float32Array> = [];

  for (let offset = 0; offset < samples.length; offset += size) {
    blocks.push(samples.slice(offset, offset + size));
  }

  return blocks;
}

function concat(blocks: ReadonlyArray<Float32Array>): Float32Array {
  const total = blocks.reduce((sum, block) => sum + block.length, 0);
  const output = new Float32Array(total);
  let offset = 0;

  for (const block of blocks) {
    output.set(block, offset);
    offset += block.length;
  }

  return output;
}

describe("createResampler", () => {
  it("averages each group of samples for an integer ratio", () => {
    const resampler = createResampler(48_000, 16_000);

    expect([...resampler.push(Float32Array.from([0, 0.3, 0.6, 1, 1, 1, 0.5]))]).toEqual([
      expect.closeTo(0.3, 6),
      1,
    ]);
    // The leftover 0.5 combines with the next block.
    expect([...resampler.push(Float32Array.from([0.5, 0.5]))]).toEqual([0.5]);
  });

  it.each([48_000, 44_100, 22_050])(
    "produces 16 kHz output of the right length from %i Hz in 128-frame blocks",
    (inputRate) => {
      const resampler = createResampler(inputRate, 16_000);
      const output = concat(quanta(sine(220, inputRate, 1)).map((block) => resampler.push(block)));

      expect(Math.abs(output.length - 16_000)).toBeLessThanOrEqual(1);
    },
  );

  it("keeps a low tone's shape when downsampling", () => {
    const resampler = createResampler(48_000, 16_000);
    const output = concat(quanta(sine(200, 48_000, 0.1)).map((block) => resampler.push(block)));
    const expected = sine(200, 16_000, 0.1);

    for (let index = 0; index < output.length; index += 1) {
      expect(output[index]).toBeCloseTo(expected[index] ?? 0, 1);
    }
  });

  it("interpolates when upsampling", () => {
    const resampler = createResampler(8000, 16_000);

    expect([...resampler.push(Float32Array.from([0, 1, 0]))]).toEqual([0, 0.5, 1, 0.5]);
  });

  it("copies samples through at equal rates", () => {
    const input = Float32Array.from([0.1, 0.2]);
    const output = createResampler(16_000, 16_000).push(input);

    expect(output).toEqual(input);
    expect(output).not.toBe(input);
  });

  it("rejects invalid rates", () => {
    expect(() => createResampler(0, 16_000)).toThrow(RangeError);
  });
});

describe("mixToMono", () => {
  it("averages channels", () => {
    expect([...mixToMono([Float32Array.from([1, 0]), Float32Array.from([0, -1])])]).toEqual([
      0.5, -0.5,
    ]);
  });

  it("returns an empty buffer when there is no input", () => {
    expect(mixToMono([])).toHaveLength(0);
  });
});
