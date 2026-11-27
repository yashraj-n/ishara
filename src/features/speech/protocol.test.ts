import { describe, expect, it } from "vitest";

import {
  appendMessage,
  authMessage,
  clientWebSocketUrl,
  commitMessage,
  parseServerMessage,
} from "./protocol.ts";

describe("clientWebSocketUrl", () => {
  it("passes the JWT as client_key=Bearer%20<JWT>", () => {
    expect(clientWebSocketUrl("eyJ.abc-_.sig")).toBe(
      "wss://platform-api.wisprflow.ai/api/v1/dash/client_ws?client_key=Bearer%20eyJ.abc-_.sig",
    );
  });
});

describe("outgoing messages", () => {
  it("sends auth without a language so Wispr auto-detects", () => {
    expect(JSON.parse(authMessage("jwt"))).toEqual({ type: "auth", access_token: "jwt" });
  });

  it("adds language and dictionary context when given", () => {
    expect(
      JSON.parse(authMessage("jwt", { language: ["hi", "en"], dictionary: ["Ravi"] })),
    ).toEqual({
      type: "auth",
      access_token: "jwt",
      language: ["hi", "en"],
      context: { dictionary_context: ["Ravi"] },
    });
  });

  it("sends append with position, packets, volumes and one-second packet duration", () => {
    expect(JSON.parse(appendMessage(8, ["AAA=", "BBB="], [0.1, 0.2]))).toEqual({
      type: "append",
      position: 8,
      audio_packets: {
        packets: ["AAA=", "BBB="],
        volumes: [0.1, 0.2],
        packet_duration: 1,
        audio_encoding: "wav",
        byte_encoding: "base64",
      },
    });
  });

  it("sends commit with the total packet count", () => {
    expect(JSON.parse(commitMessage(12))).toEqual({ type: "commit", total_packets: 12 });
  });
});

describe("parseServerMessage", () => {
  it("recognizes auth and info", () => {
    expect(parseServerMessage('{"status":"auth"}')).toEqual({ type: "auth" });
    expect(parseServerMessage('{"status":"info","message":{"event":"commit_received"}}')).toEqual({
      type: "info",
      event: "commit_received",
    });
  });

  it("reads partial and final text", () => {
    expect(
      parseServerMessage(
        JSON.stringify({
          status: "text",
          position: 180,
          final: false,
          body: { text: "Hello the", detected_language: "en" },
        }),
      ),
    ).toEqual({ type: "text", text: "Hello the", final: false, detectedLanguage: "en" });

    expect(
      parseServerMessage(JSON.stringify({ status: "text", final: true, body: { text: "Hello." } })),
    ).toEqual({ type: "text", text: "Hello.", final: true, detectedLanguage: undefined });
  });

  it("accepts the older partial/success shapes", () => {
    expect(parseServerMessage('{"status":"partial","text":"hi"}')).toMatchObject({
      type: "text",
      final: false,
    });
    expect(parseServerMessage('{"status":"success","text":"hi there"}')).toMatchObject({
      type: "text",
      text: "hi there",
      final: true,
    });
  });

  it("extracts error messages", () => {
    expect(parseServerMessage('{"status":"error","error":"Token has expired"}')).toEqual({
      type: "error",
      message: "Token has expired",
    });
    expect(parseServerMessage('{"error":{"message":"bad packet"}}')).toEqual({
      type: "error",
      message: "bad packet",
    });
    expect(parseServerMessage('{"status":"error"}')).toEqual({
      type: "error",
      message: "Wispr returned an error",
    });
  });

  it("ignores anything else", () => {
    expect(parseServerMessage("not json")).toEqual({ type: "unknown" });
    expect(parseServerMessage('{"status":"chunk_received","chunk":3}')).toEqual({
      type: "unknown",
    });
  });
});
