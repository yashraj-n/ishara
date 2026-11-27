/** Wraps mono 16-bit PCM samples in a WAV (RIFF) file. */
export function encodeWav(samples: Int16Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };

  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);

  for (const [index, sample] of samples.entries()) {
    view.setInt16(44 + index * 2, sample, true);
  }

  return new Uint8Array(buffer);
}

/** Joins recorded packets into one buffer. */
export function concatInt16(packets: ReadonlyArray<Int16Array>): Int16Array {
  const out = new Int16Array(packets.reduce((total, packet) => total + packet.length, 0));
  let offset = 0;

  for (const packet of packets) {
    out.set(packet, offset);
    offset += packet.length;
  }

  return out;
}
