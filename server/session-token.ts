// Signed session tokens behind the password gate. Framework-free (node:crypto only) so the
// TanStack server functions (src/features/auth/auth.server.ts), the Bun production server
// (serve.js) and the Vite dev proxy all check the same cookies.
import { createHmac, timingSafeEqual } from "node:crypto";

export const USER_COOKIE = "ishara_app";
export const ADMIN_COOKIE = "ishara_admin";
export const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export type Role = "user" | "admin";
export type Env = Readonly<Record<string, string | undefined>>;

function read(env: Env, name: string): string {
  return env[name]?.trim() ?? "";
}

/** The app is open when `APP_PASSWORD` is unset (handy for local dev). */
export function authEnabled(env: Env = process.env): boolean {
  return read(env, "APP_PASSWORD") !== "";
}

function secret(env: Env): string {
  return (
    read(env, "SESSION_SECRET") ||
    `${read(env, "APP_PASSWORD")}:${read(env, "ADMIN_PASSWORD")}:ishara-session`
  );
}

function sign(payload: string, env: Env): Buffer {
  return createHmac("sha256", secret(env)).update(payload).digest();
}

export function constantEquals(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
}

export function makeToken(role: Role, env: Env = process.env): string {
  const payload = `${role}.${Date.now()}`;

  return `${Buffer.from(payload).toString("base64url")}.${sign(payload, env).toString("base64url")}`;
}

export function verifyToken(
  token: string | undefined,
  role: Role,
  env: Env = process.env,
): boolean {
  if (token === undefined) {
    return false;
  }

  const [encodedPayload, encodedSignature] = token.split(".");

  if (encodedPayload === undefined || encodedSignature === undefined) {
    return false;
  }

  let payload: string;
  let signature: Buffer;

  try {
    payload = Buffer.from(encodedPayload, "base64url").toString();
    signature = Buffer.from(encodedSignature, "base64url");
  } catch {
    return false;
  }

  const [tokenRole, issuedAt] = payload.split(".");
  const issued = Number(issuedAt);

  if (
    tokenRole !== role ||
    !Number.isFinite(issued) ||
    Date.now() - issued > MAX_AGE_SECONDS * 1000
  ) {
    return false;
  }

  const expected = sign(payload, env);

  return signature.length === expected.length && timingSafeEqual(signature, expected);
}

function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();

  for (const part of (header ?? "").split(";")) {
    const separator = part.indexOf("=");

    if (separator > 0) {
      cookies.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
    }
  }

  return cookies;
}

/**
 * Whether a request carrying this `Cookie` header may use the app: the same rule the route gate
 * applies, for endpoints outside TanStack Start (the speech-to-text WebSocket).
 */
export function cookieGrantsUser(
  cookieHeader: string | undefined,
  env: Env = process.env,
): boolean {
  const cookies = parseCookies(cookieHeader);

  return (
    verifyToken(cookies.get(ADMIN_COOKIE), "admin", env) ||
    !authEnabled(env) ||
    verifyToken(cookies.get(USER_COOKIE), "user", env)
  );
}
