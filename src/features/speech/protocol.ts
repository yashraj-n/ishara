/**
 * Wispr Flow WebSocket protocol, per https://api-docs.wisprflow.ai/websocket_api.md and the
 * sample client in https://api-docs.wisprflow.ai/websocket_quickstart.md:
 *
 * 1. Connect to `client_ws?client_key=Bearer%20<JWT>`.
 * 2. Send `auth` first; the server answers `{ status: "auth" }`.
 * 3. Send `append` messages with base64 int16 PCM packets. `position` is the index of the first
 *    packet in the message (two appends of 4 packets -> the third has `position: 8`).
 * 4. Send `commit` with the total packet count; the server answers with a `final: true` text
 *    message and closes the socket.
 */
import { z } from "zod";

import { PACKET_SECONDS } from "./worklet-protocol.ts";

export const WISPR_API_BASE_URL = "https://platform-api.wisprflow.ai/api/v1/dash";
export const WISPR_CLIENT_WS_URL = "wss://platform-api.wisprflow.ai/api/v1/dash/client_ws";

export function clientWebSocketUrl(token: string): string {
  return `${WISPR_CLIENT_WS_URL}?client_key=${encodeURIComponent(`Bearer ${token}`)}`;
}

export interface WisprSessionContext {
  /**
   * ISO 639-1 codes the speaker may use. Leave unset to auto-detect; one code forces that
   * language (https://api-docs.wisprflow.ai/request_schema.md).
   */
  readonly language?: ReadonlyArray<string>;
  /** Uncommon names or words likely to come up, sent as `context.dictionary_context`. */
  readonly dictionary?: ReadonlyArray<string>;
}

interface AuthMessage {
  readonly type: "auth";
  readonly access_token: string;
  language?: ReadonlyArray<string>;
  context?: { readonly dictionary_context: ReadonlyArray<string> };
}

export function authMessage(token: string, context: WisprSessionContext = {}): string {
  const message: AuthMessage = { type: "auth", access_token: token };

  if (context.language !== undefined && context.language.length > 0) {
    message.language = context.language;
  }

  if (context.dictionary !== undefined && context.dictionary.length > 0) {
    message.context = { dictionary_context: context.dictionary };
  }

  return JSON.stringify(message);
}

export function appendMessage(
  position: number,
  packets: ReadonlyArray<string>,
  volumes: ReadonlyArray<number>,
): string {
  return JSON.stringify({
    type: "append",
    position,
    audio_packets: {
      packets,
      volumes,
      packet_duration: PACKET_SECONDS,
      audio_encoding: "wav",
      byte_encoding: "base64",
    },
  });
}

export function commitMessage(totalPackets: number): string {
  return JSON.stringify({ type: "commit", total_packets: totalPackets });
}

export type WisprServerEvent =
  | { readonly type: "auth" }
  | { readonly type: "info"; readonly event: string | undefined }
  | {
      readonly type: "text";
      readonly text: string;
      readonly final: boolean;
      readonly detectedLanguage: string | undefined;
    }
  | { readonly type: "error"; readonly message: string }
  | { readonly type: "unknown" };

const textSchema = z.object({
  status: z.literal("text"),
  final: z.boolean().optional(),
  body: z.object({
    text: z.string().nullish(),
    detected_language: z.string().nullish(),
  }),
});

const infoSchema = z.object({
  status: z.literal("info"),
  message: z.object({ event: z.string().optional() }).optional(),
});

/** Older shapes from the OpenAPI spec (https://api-docs.wisprflow.ai/openAPI/cilent_side.yaml). */
const legacyTextSchema = z.object({
  status: z.enum(["partial", "success"]),
  text: z.string(),
});

const errorSchema = z.object({
  status: z.literal("error").optional(),
  error: z.unknown().optional(),
  message: z.unknown().optional(),
  detail: z.unknown().optional(),
});

function describe(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "object" && value !== null) {
    if ("message" in value && typeof value.message === "string") {
      return value.message;
    }

    return JSON.stringify(value);
  }

  return undefined;
}

export function parseServerMessage(raw: string): WisprServerEvent {
  let json: unknown;

  try {
    json = JSON.parse(raw);
  } catch {
    return { type: "unknown" };
  }

  if (z.object({ status: z.literal("auth") }).safeParse(json).success) {
    return { type: "auth" };
  }

  const text = textSchema.safeParse(json);

  if (text.success) {
    return {
      type: "text",
      text: text.data.body.text ?? "",
      final: text.data.final === true,
      detectedLanguage: text.data.body.detected_language ?? undefined,
    };
  }

  const info = infoSchema.safeParse(json);

  if (info.success) {
    return { type: "info", event: info.data.message?.event };
  }

  const legacy = legacyTextSchema.safeParse(json);

  if (legacy.success) {
    return {
      type: "text",
      text: legacy.data.text,
      final: legacy.data.status === "success",
      detectedLanguage: undefined,
    };
  }

  const error = errorSchema.safeParse(json);

  if (error.success && (error.data.status === "error" || error.data.error !== undefined)) {
    return {
      type: "error",
      message:
        describe(error.data.error) ??
        describe(error.data.message) ??
        describe(error.data.detail) ??
        "Wispr returned an error",
    };
  }

  return { type: "unknown" };
}
