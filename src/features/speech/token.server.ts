import { z } from "zod";

import { WISPR_API_BASE_URL } from "./protocol.ts";

/** Same id for every browser: the app has no user accounts to tell clients apart. */
export const WISPR_CLIENT_ID = "isl-avatar-web";
/** Client tokens are short-lived; the browser re-mints one when it gets close to expiry. */
export const WISPR_TOKEN_SECONDS = 600;

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
});

const errorBodySchema = z.object({ detail: z.string() });

export interface WisprClientToken {
  readonly token: string;
  readonly expiresInSeconds: number;
}

async function errorDetail(response: Response): Promise<string> {
  try {
    const body = errorBodySchema.safeParse(await response.json());

    return body.success ? `: ${body.data.detail}` : "";
  } catch {
    return "";
  }
}

/**
 * Mints a client JWT from the org key in `WISPR_API_KEY`
 * (https://api-docs.wisprflow.ai/generate_access_token.md). Server only: the org key never leaves
 * this process.
 */
export async function mintWisprClientToken(
  fetchImpl: typeof fetch = fetch,
  apiKey: string | undefined = process.env.WISPR_API_KEY,
): Promise<WisprClientToken> {
  const key = apiKey?.trim() ?? "";

  if (key === "") {
    throw new Error("WISPR_API_KEY is not set on the server");
  }

  const response = await fetchImpl(`${WISPR_API_BASE_URL}/generate_access_token`, {
    method: "POST",
    headers: {
      Authorization: /^bearer\s/iu.test(key) ? key : `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ client_id: WISPR_CLIENT_ID, duration_secs: WISPR_TOKEN_SECONDS }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(
      `Wispr token request failed (${response.status})${await errorDetail(response)}`,
    );
  }

  const body = tokenResponseSchema.safeParse(await response.json());

  if (!body.success) {
    throw new Error("Wispr token response had no access_token");
  }

  return {
    token: body.data.access_token,
    expiresInSeconds: body.data.expires_in ?? WISPR_TOKEN_SECONDS,
  };
}
