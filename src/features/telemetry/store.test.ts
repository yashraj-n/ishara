import { describe, expect, it } from "vitest";

import type { ClientInfo, TelemetryEvent } from "./store.ts";
import { createTelemetryStore } from "./store.ts";

const info = (ip: string, extra: Partial<ClientInfo> = {}): ClientInfo => ({ ip, ...extra });
const event = (type: TelemetryEvent["type"], at: number, detail?: string): TelemetryEvent => ({
  at,
  type,
  detail,
});

describe("telemetry store", () => {
  it("groups events under one session and keeps order", () => {
    const store = createTelemetryStore();

    store.record("a", info("1.1.1.1"), event("visit", 1));
    store.record("a", info("1.1.1.1"), event("translate", 2, "hi -> HELLO"));

    const session = store.session("a");

    expect(session?.events.map((e) => e.type)).toEqual(["visit", "translate"]);
    expect(session?.firstSeen).toBe(1);
    expect(session?.lastSeen).toBe(2);
  });

  it("marks a session authenticated after login and admin after admin-login", () => {
    const store = createTelemetryStore();

    store.record("a", info("1.1.1.1"), event("visit", 1));
    expect(store.session("a")?.authed).toBe(false);

    store.record("a", info("1.1.1.1"), event("login", 2));
    expect(store.session("a")?.authed).toBe(true);
    expect(store.session("a")?.admin).toBe(false);

    store.record("a", info("1.1.1.1"), event("admin-login", 3));
    expect(store.session("a")?.admin).toBe(true);

    store.record("a", info("1.1.1.1"), event("logout", 4));
    expect(store.session("a")?.authed).toBe(false);
    expect(store.session("a")?.admin).toBe(false);
  });

  it("keeps the latest real IP but never overwrites it with unknown", () => {
    const store = createTelemetryStore();

    store.record("a", info("unknown"), event("visit", 1));
    store.record("a", info("203.0.113.5", { userAgent: "Firefox" }), event("visit", 2));
    store.record("a", info("unknown"), event("visit", 3));

    expect(store.session("a")?.info.ip).toBe("203.0.113.5");
    expect(store.session("a")?.info.userAgent).toBe("Firefox");
  });

  it("summarises sessions most-recently-active first", () => {
    const store = createTelemetryStore();

    store.record("old", info("1.1.1.1"), event("visit", 10));
    store.record("new", info("2.2.2.2"), event("translate", 20, "x"));

    const summaries = store.summaries();

    expect(summaries.map((s) => s.id)).toEqual(["new", "old"]);
    expect(summaries[0]?.last?.detail).toBe("x");
    expect(summaries[0]?.eventCount).toBe(1);
  });

  it("caps events per session so one visitor cannot grow without bound", () => {
    const store = createTelemetryStore();

    for (let i = 0; i < 600; i += 1) {
      store.record("a", info("1.1.1.1"), event("visit", i));
    }

    const events = store.session("a")?.events ?? [];

    expect(events.length).toBe(500);
    expect(events[0]?.at).toBe(100);
  });
});
