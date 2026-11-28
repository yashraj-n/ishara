import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAdmin } from "@/features/auth/middleware.ts";
import { getSessionDetail, listSessions } from "@/features/telemetry/collect.server.ts";
import type { Session, SessionSummary } from "@/features/telemetry/store.ts";

/** All tracked sessions, newest activity first. Admin only. */
export const adminSessions = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async (): Promise<ReadonlyArray<SessionSummary>> => listSessions());

/** One session with its full event timeline. Admin only. */
export const adminSession = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(z.object({ id: z.string().max(64) }))
  .handler(async ({ data }): Promise<Session | null> => (await getSessionDetail(data.id)) ?? null);
