import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";

/**
 * Password gate and signed session cookies. One shared app password (`APP_PASSWORD`) opens every
 * route; a separate `ADMIN_PASSWORD` opens the admin panel. When `APP_PASSWORD` is unset the app
 * is open (handy for local dev); the admin panel always needs `ADMIN_PASSWORD`.
 */
export const SID_COOKIE = "ishara_sid";
const USER_COOKIE = "ishara_app";
const ADMIN_COOKIE = "ishara_admin";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

type Role = "user" | "admin";

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function authEnabled(): boolean {
  return env("APP_PASSWORD") !== "";
}

export function adminEnabled(): boolean {
  return env("ADMIN_PASSWORD") !== "";
}

function secret(): string {
  return env("SESSION_SECRET") || `${env("APP_PASSWORD")}:${env("ADMIN_PASSWORD")}:ishara-session`;
}

function sign(payload: string): Buffer {
  return createHmac("sha256", secret()).update(payload).digest();
}

function constantEquals(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
}

function makeToken(role: Role): string {
  const payload = `${role}.${Date.now()}`;

  return `${Buffer.from(payload).toString("base64url")}.${sign(payload).toString("base64url")}`;
}

function verifyToken(token: string | undefined, role: Role): boolean {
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

  const expected = sign(payload);

  return signature.length === expected.length && timingSafeEqual(signature, expected);
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
    secure: process.env.NODE_ENV === "production",
  } as const;
}

/** Anonymous id used to group telemetry; set on first sight, independent of the password. */
export function ensureSessionId(): string {
  const existing = getCookie(SID_COOKIE);

  if (existing !== undefined && existing !== "") {
    return existing;
  }

  const id = randomBytes(16).toString("hex");

  setCookie(SID_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return id;
}

export interface AccessState {
  readonly user: boolean;
  readonly admin: boolean;
}

export function access(): AccessState {
  const admin = verifyToken(getCookie(ADMIN_COOKIE), "admin");
  const user = admin || !authEnabled() || verifyToken(getCookie(USER_COOKIE), "user");

  return { user, admin };
}

export function loginUser(password: string): boolean {
  if (!authEnabled()) {
    return true;
  }

  if (!constantEquals(password, env("APP_PASSWORD"))) {
    return false;
  }

  setCookie(USER_COOKIE, makeToken("user"), cookieOptions());

  return true;
}

export function loginAdmin(password: string): boolean {
  if (!adminEnabled() || !constantEquals(password, env("ADMIN_PASSWORD"))) {
    return false;
  }

  // An admin can also use the app itself.
  setCookie(ADMIN_COOKIE, makeToken("admin"), cookieOptions());
  setCookie(USER_COOKIE, makeToken("user"), cookieOptions());

  return true;
}

export function logout(): void {
  deleteCookie(USER_COOKIE, { path: "/" });
  deleteCookie(ADMIN_COOKIE, { path: "/" });
}

/** True only outside production, so the dev sign-in shortcut can never run on a deployed server. */
export function devBypassEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}

/** Dev shortcut: sign in without the password. Guarded by {@link devBypassEnabled}. */
export function devLoginUser(): boolean {
  if (!devBypassEnabled()) {
    return false;
  }

  setCookie(USER_COOKIE, makeToken("user"), cookieOptions());

  return true;
}

export function devLoginAdmin(): boolean {
  if (!devBypassEnabled()) {
    return false;
  }

  setCookie(ADMIN_COOKIE, makeToken("admin"), cookieOptions());
  setCookie(USER_COOKIE, makeToken("user"), cookieOptions());

  return true;
}
