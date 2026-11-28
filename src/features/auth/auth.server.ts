import { randomBytes } from "node:crypto";

import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";

import {
  ADMIN_COOKIE,
  MAX_AGE_SECONDS,
  USER_COOKIE,
  authEnabled,
  constantEquals,
  makeToken,
  verifyToken,
} from "../../../server/session-token.ts";

/**
 * Password gate and signed session cookies. One shared app password (`APP_PASSWORD`) opens every
 * route; a separate `ADMIN_PASSWORD` opens the admin panel. When `APP_PASSWORD` is unset the app
 * is open (handy for local dev); the admin panel always needs `ADMIN_PASSWORD`.
 */
export const SID_COOKIE = "ishara_sid";

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export { authEnabled };

export function adminEnabled(): boolean {
  return env("ADMIN_PASSWORD") !== "";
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
