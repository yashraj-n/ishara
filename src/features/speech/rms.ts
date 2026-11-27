/** Root mean square of float samples in [-1, 1]. 0 for an empty buffer. */
export function rms(samples: Float32Array): number {
  if (samples.length === 0) {
    return 0;
  }

  let sum = 0;

  for (const sample of samples) {
    sum += sample * sample;
  }

  return Math.sqrt(sum / samples.length);
}

/** Root mean square of 16-bit samples, scaled to [0, 1]. */
export function rmsInt16(samples: Int16Array): number {
  if (samples.length === 0) {
    return 0;
  }

  let sum = 0;

  for (const sample of samples) {
    const value = sample / 32_768;
    sum += value * value;
  }

  return Math.sqrt(sum / samples.length);
}
