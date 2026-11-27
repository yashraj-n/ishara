import { describe, expect, it } from "vitest";

import { createChunker } from "./chunker.ts";

describe("createChunker", () => {
  it("emits equal-size chunks across pushes", () => {
    const chunker = createChunker(4);

    expect(chunker.push(Int16Array.from([1, 2, 3]))).toEqual([]);
    expect(chunker.push(Int16Array.from([4, 5, 6, 7, 8, 9, 10]))).toEqual([
      Int16Array.from([1, 2, 3, 4]),
      Int16Array.from([5, 6, 7, 8]),
    ]);
  });

  it("pads the final partial chunk with silence", () => {
    const chunker = createChunker(4);
    chunker.push(Int16Array.from([1, 2, 3, 4, 5]));

    expect(chunker.flush()).toEqual(Int16Array.from([5, 0, 0, 0]));
    expect(chunker.flush()).toBeNull();
  });

  it("returns null when nothing is buffered", () => {
    const chunker = createChunker(2);
    chunker.push(Int16Array.from([1, 2]));

    expect(chunker.flush()).toBeNull();
  });

  it("does not reuse buffers it has returned", () => {
    const chunker = createChunker(2);
    const [first] = chunker.push(Int16Array.from([1, 2]));
    chunker.push(Int16Array.from([3, 4]));

    expect(first).toEqual(Int16Array.from([1, 2]));
  });

  it("rejects invalid sizes", () => {
    expect(() => createChunker(0)).toThrow(RangeError);
    expect(() => createChunker(1.5)).toThrow(RangeError);
  });
});
