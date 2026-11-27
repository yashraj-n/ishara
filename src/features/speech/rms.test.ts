import { describe, expect, it } from "vitest";

import { rms, rmsInt16 } from "./rms.ts";

describe("rms", () => {
  it("is 0 for silence and empty input", () => {
    expect(rms(new Float32Array(10))).toBe(0);
    expect(rms(new Float32Array(0))).toBe(0);
  });

  it("is the amplitude for a square wave", () => {
    expect(rms(Float32Array.from([0.5, -0.5, 0.5, -0.5]))).toBeCloseTo(0.5);
  });

  it("is amplitude / sqrt(2) for a sine", () => {
    const sine = Float32Array.from({ length: 1600 }, (_, index) =>
      Math.sin((2 * Math.PI * index) / 160),
    );

    expect(rms(sine)).toBeCloseTo(Math.SQRT1_2, 3);
  });
});

describe("rmsInt16", () => {
  it("scales 16-bit samples to [0, 1]", () => {
    expect(rmsInt16(Int16Array.from([-32_768, -32_768]))).toBe(1);
    expect(rmsInt16(Int16Array.from([16_384, -16_384]))).toBeCloseTo(0.5);
    expect(rmsInt16(new Int16Array(0))).toBe(0);
  });
});
