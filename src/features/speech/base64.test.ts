import { Buffer } from "node:buffer";

import { describe, expect, it } from "vitest";

import { bytesToBase64 } from "./base64.ts";

describe("bytesToBase64", () => {
  it("encodes with padding", () => {
    expect(bytesToBase64(Uint8Array.from([]))).toBe("");
    expect(bytesToBase64(Uint8Array.from([0x4d]))).toBe("TQ==");
    expect(bytesToBase64(Uint8Array.from([0x4d, 0x61, 0x6e]))).toBe("TWFu");
  });

  it("matches Node's encoder for a full one-second 16 kHz int16 chunk", () => {
    const bytes = Uint8Array.from({ length: 32_000 }, (_, index) => (index * 37) % 256);

    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });

  it("handles inputs larger than one encoding slice", () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, index) => index % 251);

    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});
