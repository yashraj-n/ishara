/** `String.fromCharCode` takes its bytes as arguments, so encode in slices to stay under limits. */
const SLICE_BYTES = 32_768;

/** Standard (padded) base64 of raw bytes, using `btoa` (browsers, Node 16+, workers). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";

  for (let offset = 0; offset < bytes.length; offset += SLICE_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + SLICE_BYTES));
  }

  return btoa(binary);
}
