import { describe, expect, it } from "vitest";

import { cookieGrantsUser, makeToken } from "./session-token.ts";

const env = { APP_PASSWORD: "open-sesame", ADMIN_PASSWORD: "root" };

describe("cookieGrantsUser", () => {
  it("lets a signed-in user through", () => {
    expect(cookieGrantsUser(`ishara_sid=abc; ishara_app=${makeToken("user", env)}`, env)).toBe(
      true,
    );
  });

  it("lets an admin through", () => {
    expect(cookieGrantsUser(`ishara_admin=${makeToken("admin", env)}`, env)).toBe(true);
  });

  it("rejects a missing, forged or wrong-secret cookie", () => {
    expect(cookieGrantsUser(undefined, env)).toBe(false);
    expect(cookieGrantsUser("ishara_app=dXNlci4x.Zm9yZ2Vk", env)).toBe(false);
    expect(
      cookieGrantsUser(`ishara_app=${makeToken("user", { APP_PASSWORD: "other" })}`, env),
    ).toBe(false);
  });

  it("does not accept a user token as an admin token", () => {
    expect(cookieGrantsUser(`ishara_admin=${makeToken("user", env)}`, env)).toBe(false);
  });

  it("is open when no app password is set", () => {
    expect(cookieGrantsUser(undefined, {})).toBe(true);
  });
});
