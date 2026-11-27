import { describe, expect, it, vi } from "vitest";

import { DEFAULT_STT_MODEL, transcribeWav } from "./transcribe.server.ts";

function environment(
  status: number,
  body: unknown,
  overrides: { model?: string; apiKey?: string } = {},
) {
  return {
    fetch: vi.fn<typeof fetch>(async () => Response.json(body, { status })),
    apiKey: overrides.apiKey ?? "sk-or-test",
    model: overrides.model,
  };
}

describe("transcribeWav", () => {
  it("sends the WAV to OpenRouter's transcription endpoint and returns the text", async () => {
    const env = environment(200, { text: "  Namaste doctor  ", usage: { seconds: 2 } });

    await expect(transcribeWav("UklGRg==", env)).resolves.toBe("Namaste doctor");

    const [url, init] = env.fetch.mock.calls[0] ?? [];

    expect(url).toBe("https://openrouter.ai/api/v1/audio/transcriptions");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer sk-or-test" });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: DEFAULT_STT_MODEL,
      input_audio: { data: "UklGRg==", format: "wav" },
    });
  });

  it("uses STT_MODEL when it is set", async () => {
    const env = environment(200, { text: "hi" }, { model: "openai/whisper-large-v3-turbo" });

    await transcribeWav("UklGRg==", env);

    expect(JSON.parse(String(env.fetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      model: "openai/whisper-large-v3-turbo",
    });
  });

  it("fails clearly without a key and never calls OpenRouter", async () => {
    const env = environment(200, {}, { apiKey: " " });

    await expect(transcribeWav("UklGRg==", env)).rejects.toThrow("OPENROUTER_API_KEY is not set");
    expect(env.fetch).not.toHaveBeenCalled();
  });

  it("surfaces OpenRouter's error message", async () => {
    const env = environment(402, { error: { message: "Insufficient credits" } });

    await expect(transcribeWav("UklGRg==", env)).rejects.toThrow(
      "Transcription failed (402): Insufficient credits",
    );
  });

  it("rejects a response without text", async () => {
    await expect(transcribeWav("UklGRg==", environment(200, { ok: true }))).rejects.toThrow(
      "no text",
    );
  });
});
