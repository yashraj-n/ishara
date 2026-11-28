import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { ensureSessionId } from "@/features/auth/auth.server.ts";
import { requireUser } from "@/features/auth/middleware.ts";
import { recordEvent } from "@/features/telemetry/collect.server.ts";

import { transcribeWav } from "./transcribe.server.ts";
import { MAX_AUDIO_SECONDS, TARGET_SAMPLE_RATE } from "./worklet-protocol.ts";

/** Base64 of a 16 kHz mono 16-bit WAV of at most `MAX_AUDIO_SECONDS`. */
const MAX_BASE64_LENGTH =
  Math.ceil(((44 + MAX_AUDIO_SECONDS * TARGET_SAMPLE_RATE * 2) * 4) / 3) + 4;

export const transcribeInputSchema = z.object({
  wavBase64: z.string().min(1).max(MAX_BASE64_LENGTH),
});

/** Speech (any language) -> text, via OpenRouter. The API key stays on the server. */
export const transcribeSpeech = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(transcribeInputSchema)
  .handler(async ({ data }): Promise<{ readonly text: string }> => {
    const sessionId = ensureSessionId();
    const text = await transcribeWav(data.wavBase64);

    recordEvent(sessionId, { at: Date.now(), type: "transcribe", detail: text });

    return { text };
  });
