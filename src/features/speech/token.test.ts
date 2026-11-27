import { describe, expect, it, vi } from "vitest";

import { WISPR_CLIENT_ID, WISPR_TOKEN_SECONDS, mintWisprClientToken } from "./token.server.ts";

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

describe("mintWisprClientToken", () => {
  it("posts the client id and duration with the org key as a bearer token", async () => {
    const fetchImpl = fakeFetch(200, { access_token: "jwt-123", expires_in: 600 });

    await expect(mintWisprClientToken(fetchImpl, "fl-secret")).resolves.toEqual({
      token: "jwt-123",
      expiresInSeconds: 600,
    });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];

    expect(url).toBe("https://platform-api.wisprflow.ai/api/v1/dash/generate_access_token");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer fl-secret" });
    expect(JSON.parse(String(init?.body))).toEqual({
      client_id: WISPR_CLIENT_ID,
      duration_secs: WISPR_TOKEN_SECONDS,
    });
  });

  it("does not double the Bearer prefix", async () => {
    const fetchImpl = fakeFetch(200, { access_token: "jwt" });

    await mintWisprClientToken(fetchImpl, "Bearer fl-secret");

    expect(fetchImpl.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer fl-secret",
    });
  });

  it("fails without a key and never calls Wispr", async () => {
    const fetchImpl = fakeFetch(200, {});

    await expect(mintWisprClientToken(fetchImpl, " ")).rejects.toThrow("WISPR_API_KEY is not set");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("surfaces Wispr's error detail", async () => {
    await expect(
      mintWisprClientToken(fakeFetch(401, { detail: "Invalid API key" }), "fl-bad"),
    ).rejects.toThrow("Wispr token request failed (401): Invalid API key");
  });

  it("rejects a response without a token", async () => {
    await expect(mintWisprClientToken(fakeFetch(200, { ok: true }), "fl-key")).rejects.toThrow(
      "no access_token",
    );
  });
});
