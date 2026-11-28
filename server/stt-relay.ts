// Transparent WebSocket relay between the browser and Sarvam's realtime speech-to-text.
// The browser speaks Sarvam's wire protocol; this relay only adds the api-subscription-key
// header (which must never reach the browser) and the connection query params. It has one
// dependency (`ws`) so both the Bun production server (serve.js) and the Vite dev plugin
// (vite.config.ts) can use it. Bun runs this .ts file directly; Vite type-checks it.
import WebSocket from "ws";

export const STT_PATH = "/api/stt";

/** Close code the client reads as "streaming unavailable, fall back to batch transcription". */
export const STT_UNAVAILABLE_CODE = 4401;

const SARVAM_URL = "wss://api.sarvam.ai/speech-to-text-realtime/ws";

/** Minimal view of the server's client-facing WebSocket. */
export interface RelayClient {
  sendText(text: string): void;
  close(code: number, reason: string): void;
}

export interface RelayHandlers {
  onText(message: string): void;
  onClose(): void;
}

function sarvamUrl(): string {
  const params = new URLSearchParams({
    language_code: "auto", // auto-detect across Indian languages + code-mixing
    model: "saaras:v4",
    encoding: "linear16",
    sample_rate: "16000",
    // Finalize after a short pause so a stopped sentence flushes quickly (live signing is driven
    // from the partials, so this is mainly a backstop).
    silence_duration_ms: "500",
  });

  return `${SARVAM_URL}?${params.toString()}`;
}

/**
 * Bridges one browser connection to Sarvam, adding the API key. Returns handlers the caller
 * invokes when the browser sends a frame or disconnects.
 */
export function startSarvamRelay(
  client: RelayClient,
  apiKey: string | undefined = process.env.SARVAM_API_KEY,
): RelayHandlers {
  const key = apiKey?.trim();

  if (key === undefined || key === "") {
    client.close(STT_UNAVAILABLE_CODE, "stt-unavailable");

    return { onText() {}, onClose() {} };
  }

  const upstream = new WebSocket(sarvamUrl(), { headers: { "api-subscription-key": key } });
  const queued: Array<string> = [];
  let open = false;
  let closed = false;

  upstream.on("open", () => {
    open = true;

    for (const message of queued) {
      upstream.send(message);
    }

    queued.length = 0;
  });

  upstream.on("message", (data: WebSocket.RawData) => {
    client.sendText(data.toString());
  });

  upstream.on("close", () => {
    if (!closed) {
      closed = true;
      client.close(1000, "upstream-closed");
    }
  });

  upstream.on("error", () => {
    if (!closed) {
      closed = true;
      client.close(STT_UNAVAILABLE_CODE, "upstream-error");
    }
  });

  return {
    onText(message) {
      if (closed) {
        return;
      }

      if (open) {
        upstream.send(message);
      } else {
        queued.push(message);
      }
    },
    onClose() {
      closed = true;

      try {
        upstream.close();
      } catch {
        // Already closing.
      }
    },
  };
}
