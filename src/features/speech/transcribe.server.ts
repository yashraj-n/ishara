import { z } from "zod";

import { MAX_AUDIO_SECONDS } from "./worklet-protocol.ts";

const TRANSCRIPTIONS_URL = "https://openrouter.ai/api/v1/audio/transcriptions";

/**
 * Speech-to-text model on OpenRouter (https://openrouter.ai/docs/guides/overview/multimodal/stt.md).
 * Scribe v2 handles 90+ languages including Indian ones and code-mixed speech. Override with
 * `STT_MODEL`, e.g. `openai/whisper-large-v3-turbo` for the cheapest option.
 */
export const DEFAULT_STT_MODEL = "elevenlabs/scribe-v2";

const transcriptionSchema = z.object({ text: z.string() });

const errorBodySchema = z.object({ error: z.object({ message: z.string() }) });

async function errorDetail(response: Response): Promise<string> {
  try {
    const body = errorBodySchema.safeParse(await response.json());

    return body.success ? `: ${body.data.error.message}` : "";
  } catch {
    return "";
  }
}

export interface TranscribeEnvironment {
  readonly fetch: typeof fetch;
  readonly apiKey: string | undefined;
  readonly model: string | undefined;
}

const defaultEnvironment = (): TranscribeEnvironment => ({
  fetch,
  apiKey: process.env.OPENROUTER_API_KEY,
  model: process.env.STT_MODEL,
});

/** Transcribes one utterance (base64 WAV). The language is detected automatically. */
export async function transcribeWav(
  wavBase64: string,
  environment: TranscribeEnvironment = defaultEnvironment(),
): Promise<string> {
  const key = environment.apiKey?.trim() ?? "";

  if (key === "") {
    throw new Error("OPENROUTER_API_KEY is not set on the server, so speech can't be transcribed.");
  }

  const response = await environment.fetch(TRANSCRIPTIONS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: environment.model?.trim() || DEFAULT_STT_MODEL,
      input_audio: { data: wavBase64, format: "wav" },
      temperature: 0,
    }),
    signal: AbortSignal.timeout(MAX_AUDIO_SECONDS * 1000),
  });

  if (!response.ok) {
    throw new Error(`Transcription failed (${response.status})${await errorDetail(response)}`);
  }

  const body = transcriptionSchema.safeParse(await response.json());

  if (!body.success) {
    throw new Error("Transcription response had no text");
  }

  return body.data.text.trim();
}
