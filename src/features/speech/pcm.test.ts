import { describe, expect, it } from "vitest";

import { float32ToInt16, int16ToLittleEndianBytes } from "./pcm.ts";

describe("float32ToInt16", () => {
  it("maps the full range and clamps overflow", () => {
    expect([...float32ToInt16(Float32Array.from([0, 1, -1, 0.5, -0.5, 2, -2]))]).toEqual([
      0, 32_767, -32_768, 16_384, -16_384, 32_767, -32_768,
    ]);
  });
});

describe("int16ToLittleEndianBytes", () => {
  it("writes the low byte first", () => {
    expect([...int16ToLittleEndianBytes(Int16Array.from([1, -2, 4660]))]).toEqual([
      0x01, 0x00, 0xfe, 0xff, 0x34, 0x12,
    ]);
  });
});
