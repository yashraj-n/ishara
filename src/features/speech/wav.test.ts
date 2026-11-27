import { describe, expect, it } from "vitest";

import { concatInt16, encodeWav } from "./wav.ts";

describe("encodeWav", () => {
  it("writes a 16-bit mono PCM header and little-endian samples", () => {
    const wav = encodeWav(Int16Array.from([1, -2, 32_767]), 16_000);
    const view = new DataView(wav.buffer);
    const text = (start: number, end: number) => String.fromCharCode(...wav.slice(start, end));

    expect(wav.length).toBe(44 + 6);
    expect(text(0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(36 + 6);
    expect(text(8, 16)).toBe("WAVEfmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(36, 40)).toBe("data");
    expect(view.getUint32(40, true)).toBe(6);
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([
      1, -2, 32_767,
    ]);
  });
});

describe("concatInt16", () => {
  it("joins packets in order", () => {
    expect([...concatInt16([Int16Array.from([1, 2]), Int16Array.from([3])])]).toEqual([1, 2, 3]);
  });
});
