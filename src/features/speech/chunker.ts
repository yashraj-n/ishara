export interface Chunker {
  /** Adds samples and returns every chunk of exactly `size` samples that is now full. */
  push(samples: Int16Array): Array<Int16Array>;
  /** The partial last chunk padded with silence to `size`, or null when nothing is buffered. */
  flush(): Int16Array | null;
}

/**
 * Splits a sample stream into equal-length chunks. Wispr requires every audio packet in a session
 * to have the same duration, so the final partial chunk is zero-padded instead of sent short.
 */
export function createChunker(size: number): Chunker {
  if (!Number.isInteger(size) || size <= 0) {
    throw new RangeError(`Chunk size must be a positive integer, got ${size}`);
  }

  let current = new Int16Array(size);
  let filled = 0;

  return {
    push(samples) {
      const chunks: Array<Int16Array> = [];
      let offset = 0;

      while (offset < samples.length) {
        const count = Math.min(size - filled, samples.length - offset);
        current.set(samples.subarray(offset, offset + count), filled);
        filled += count;
        offset += count;

        if (filled === size) {
          chunks.push(current);
          current = new Int16Array(size);
          filled = 0;
        }
      }

      return chunks;
    },
    flush() {
      if (filled === 0) {
        return null;
      }

      const chunk = current;
      current = new Int16Array(size);
      filled = 0;

      return chunk;
    },
  };
}
