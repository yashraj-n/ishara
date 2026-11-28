/** In-memory telemetry: who used the app, from where, and what they sent. Pure (no I/O). */

export interface ClientInfo {
  readonly ip: string;
  readonly forwardedFor?: string;
  readonly userAgent?: string;
  readonly language?: string;
  readonly referer?: string;
}

export type TelemetryEventType =
  | "visit"
  | "login"
  | "admin-login"
  | "login-failed"
  | "logout"
  | "translate"
  | "transcribe";

export interface TelemetryEvent {
  readonly at: number;
  readonly type: TelemetryEventType;
  /** Route path for a visit. */
  readonly path?: string;
  /** Human-readable detail, e.g. the text that was sent and how it was signed. */
  readonly detail?: string;
}

export interface Session {
  readonly id: string;
  firstSeen: number;
  lastSeen: number;
  info: ClientInfo;
  authed: boolean;
  admin: boolean;
  readonly events: Array<TelemetryEvent>;
}

export interface SessionSummary {
  readonly id: string;
  readonly firstSeen: number;
  readonly lastSeen: number;
  readonly ip: string;
  readonly userAgent?: string;
  readonly language?: string;
  readonly authed: boolean;
  readonly admin: boolean;
  readonly eventCount: number;
  readonly last?: TelemetryEvent;
}

export interface TelemetryStore {
  record(id: string, info: ClientInfo, event: TelemetryEvent): void;
  summaries(): Array<SessionSummary>;
  session(id: string): Session | undefined;
  clear(): void;
}

const MAX_EVENTS = 500;
const MAX_SESSIONS = 1000;

function mergeInfo(previous: ClientInfo, next: ClientInfo): ClientInfo {
  return {
    // Keep the latest known IP, but never let "unknown" overwrite a real one.
    ip: next.ip !== "unknown" ? next.ip : previous.ip,
    forwardedFor: next.forwardedFor ?? previous.forwardedFor,
    userAgent: next.userAgent ?? previous.userAgent,
    language: next.language ?? previous.language,
    referer: next.referer ?? previous.referer,
  };
}

export function createTelemetryStore(): TelemetryStore {
  const sessions = new Map<string, Session>();

  function evictOldest(): void {
    let oldest: Session | undefined;

    for (const session of sessions.values()) {
      if (oldest === undefined || session.lastSeen < oldest.lastSeen) {
        oldest = session;
      }
    }

    if (oldest !== undefined) {
      sessions.delete(oldest.id);
    }
  }

  return {
    record(id, info, event) {
      let session = sessions.get(id);

      if (session === undefined) {
        session = {
          id,
          firstSeen: event.at,
          lastSeen: event.at,
          info,
          authed: false,
          admin: false,
          events: [],
        };
        sessions.set(id, session);
      }

      session.lastSeen = event.at;
      session.info = mergeInfo(session.info, info);

      if (event.type === "login") {
        session.authed = true;
      } else if (event.type === "admin-login") {
        session.authed = true;
        session.admin = true;
      } else if (event.type === "logout") {
        session.authed = false;
        session.admin = false;
      }

      session.events.push(event);

      if (session.events.length > MAX_EVENTS) {
        session.events.splice(0, session.events.length - MAX_EVENTS);
      }

      if (sessions.size > MAX_SESSIONS) {
        evictOldest();
      }
    },

    summaries() {
      return [...sessions.values()]
        .sort((a, b) => b.lastSeen - a.lastSeen)
        .map((session) => ({
          id: session.id,
          firstSeen: session.firstSeen,
          lastSeen: session.lastSeen,
          ip: session.info.ip,
          userAgent: session.info.userAgent,
          language: session.info.language,
          authed: session.authed,
          admin: session.admin,
          eventCount: session.events.length,
          last: session.events.at(-1),
        }));
    },

    session(id) {
      return sessions.get(id);
    },

    clear() {
      sessions.clear();
    },
  };
}
