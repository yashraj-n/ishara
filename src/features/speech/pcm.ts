/** Float samples in [-1, 1] to signed 16-bit PCM, clamping out-of-range values. */
export function float32ToInt16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);

  for (let index = 0; index < input.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, input[index] ?? 0));
    output[index] = Math.round(sample < 0 ? sample * 32_768 : sample * 32_767);
  }

  return output;
}

/** 16-bit samples as little-endian bytes, the byte order of PCM WAV data. */
export function int16ToLittleEndianBytes(samples: Int16Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);

  for (let index = 0; index < samples.length; index += 1) {
    view.setInt16(index * 2, samples[index] ?? 0, true);
  }

  return bytes;
}
