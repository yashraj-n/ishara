import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { recordEvent } from "@/features/telemetry/collect.server.ts";

import {
  access,
  adminEnabled,
  authEnabled,
  devLoginAdmin,
  devLoginUser,
  ensureSessionId,
  loginAdmin,
  loginUser,
  logout,
} from "./auth.server.ts";

const MAX_PATH = 512;

export interface AccessResult {
  readonly user: boolean;
  readonly admin: boolean;
  readonly authEnabled: boolean;
  readonly adminEnabled: boolean;
}

/** Records the visit (silent telemetry) and reports whether this caller may see the app/admin. */
export const checkAccess = createServerFn({ method: "POST" })
  .validator(z.object({ path: z.string().max(MAX_PATH) }))
  .handler(async ({ data }): Promise<AccessResult> => {
    const sessionId = ensureSessionId();
    const state = access();

    recordEvent(sessionId, { at: Date.now(), type: "visit", path: data.path });

    return { ...state, authEnabled: authEnabled(), adminEnabled: adminEnabled() };
  });

const passwordInput = z.object({ password: z.string().max(256) });

export const appLogin = createServerFn({ method: "POST" })
  .validator(passwordInput)
  .handler(async ({ data }): Promise<{ readonly ok: boolean }> => {
    const sessionId = ensureSessionId();
    const ok = loginUser(data.password);

    recordEvent(sessionId, { at: Date.now(), type: ok ? "login" : "login-failed" });

    return { ok };
  });

export const adminLogin = createServerFn({ method: "POST" })
  .validator(passwordInput)
  .handler(async ({ data }): Promise<{ readonly ok: boolean }> => {
    const sessionId = ensureSessionId();
    const ok = loginAdmin(data.password);

    recordEvent(sessionId, {
      at: Date.now(),
      type: ok ? "admin-login" : "login-failed",
      detail: ok ? undefined : "admin",
    });

    return { ok };
  });

/** Dev-only one-click sign-in. Inert in production (returns `{ ok: false }`, sets no cookie). */
export const devLogin = createServerFn({ method: "POST" })
  .validator(z.object({ admin: z.boolean().optional() }))
  .handler(async ({ data }): Promise<{ readonly ok: boolean }> => {
    const sessionId = ensureSessionId();
    const ok = data.admin === true ? devLoginAdmin() : devLoginUser();

    if (ok) {
      recordEvent(sessionId, {
        at: Date.now(),
        type: data.admin === true ? "admin-login" : "login",
        detail: "dev bypass",
      });
    }

    return { ok };
  });

export const appLogout = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ readonly ok: boolean }> => {
    const sessionId = ensureSessionId();

    recordEvent(sessionId, { at: Date.now(), type: "logout" });
    logout();

    return { ok: true };
  },
);
