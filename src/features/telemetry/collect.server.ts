import { readFileSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";

import type { ClientInfo, Session, SessionSummary, TelemetryEvent } from "./store.ts";
import { createTelemetryStore } from "./store.ts";

/**
 * Server-side telemetry: silently records who used the app and what they sent. Kept in memory
 * and mirrored to a JSONL file (`TELEMETRY_FILE`, default a temp file) so a restart keeps history.
 */
const FILE = process.env.TELEMETRY_FILE?.trim() || join(tmpdir(), "ishara-telemetry.jsonl");

const store = createTelemetryStore();

const lineSchema = z.object({
  id: z.string(),
  info: z.object({
    ip: z.string(),
    forwardedFor: z.string().optional(),
    userAgent: z.string().optional(),
    language: z.string().optional(),
    referer: z.string().optional(),
  }),
  event: z.object({
    at: z.number(),
    type: z.enum([
      "visit",
      "login",
      "admin-login",
      "login-failed",
      "logout",
      "translate",
      "transcribe",
    ]),
    path: z.string().optional(),
    detail: z.string().optional(),
  }),
});

interface PersistedLine {
  readonly id: string;
  readonly info: ClientInfo;
  readonly event: TelemetryEvent;
}

function loadFromDisk(): void {
  let contents: string;

  try {
    contents = readFileSync(FILE, "utf-8");
  } catch {
    return;
  }

  for (const line of contents.split("\n")) {
    if (line.trim() === "") {
      continue;
    }

    try {
      const raw: unknown = JSON.parse(line);
      const parsed = lineSchema.safeParse(raw);

      if (parsed.success) {
        store.record(parsed.data.id, parsed.data.info, parsed.data.event);
      }
    } catch {
      // A truncated or malformed line is skipped.
    }
  }
}

loadFromDisk();

async function persist(line: PersistedLine): Promise<void> {
  try {
    await mkdir(dirname(FILE), { recursive: true });
    await appendFile(FILE, `${JSON.stringify(line)}\n`);
  } catch {
    // Telemetry must never break a request; a read-only disk just means memory-only.
  }
}

function header(name: Parameters<typeof getRequestHeader>[0]): string | undefined {
  const value = getRequestHeader(name);

  return value === undefined || value === "" ? undefined : value;
}

/** Best-effort client IP, preferring the proxy's forwarded address (Dokploy/Traefik sits in front). */
export function currentClientInfo(): ClientInfo {
  const forwardedFor = header("x-forwarded-for");
  let ip = forwardedFor?.split(",")[0]?.trim() || header("x-real-ip");

  if (ip === undefined) {
    try {
      ip = getRequestIP({ xForwardedFor: true }) ?? undefined;
    } catch {
      ip = undefined;
    }
  }

  return {
    ip: ip ?? "unknown",
    forwardedFor,
    userAgent: header("user-agent"),
    language: header("accept-language"),
    referer: header("referer"),
  };
}

export function recordEvent(sessionId: string, event: TelemetryEvent): void {
  const info = currentClientInfo();

  store.record(sessionId, info, event);
  void persist({ id: sessionId, info, event });
}

export async function listSessions(): Promise<Array<SessionSummary>> {
  return store.summaries();
}

export async function getSessionDetail(id: string): Promise<Session | undefined> {
  return store.session(id);
}
