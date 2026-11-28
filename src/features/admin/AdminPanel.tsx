import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { adminLogin, devLogin } from "@/features/auth/auth.functions.ts";
import type { Session, SessionSummary, TelemetryEvent } from "@/features/telemetry/store.ts";

import { adminSession, adminSessions } from "./admin.functions.ts";

type Phase = "loading" | "locked" | "ready";

const REFRESH_MS = 5000;

const EVENT_LABEL: Record<TelemetryEvent["type"], string> = {
  visit: "visited",
  login: "signed in",
  "admin-login": "admin signed in",
  "login-failed": "failed sign-in",
  logout: "signed out",
  translate: "sent a message",
  transcribe: "spoke",
};

function time(ms: number): string {
  return new Date(ms).toLocaleString();
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

function LockScreen({ onUnlock }: { readonly onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);

    try {
      const { ok } = await adminLogin({ data: { password } });

      if (ok) {
        onUnlock();
      } else {
        setError("Wrong admin password.");
      }
    } catch {
      setError("Something went wrong.");
    }

    setBusy(false);
  };

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <form
        className="flex w-full max-w-xs flex-col gap-4 rounded-2xl border p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <h1 className="text-lg font-semibold">Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Enter the admin password.</p>
        </div>
        <Input
          type="password"
          autoFocus
          aria-label="Admin password"
          placeholder="Admin password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
        {error === null ? null : <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy || password === ""}>
          {busy ? "Checking…" : "Open admin"}
        </Button>

        {import.meta.env.DEV ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void devLogin({ data: { admin: true } }).then(onUnlock, () => {
                setBusy(false);
              });
            }}
          >
            Dev sign in (no password)
          </Button>
        ) : null}
      </form>
    </main>
  );
}

function SessionRow({
  session,
  selected,
  onSelect,
}: {
  readonly session: SessionSummary;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full flex-col gap-1 rounded-lg border p-3 text-left text-sm ${
        selected ? "border-primary bg-muted" : "hover:bg-muted/60"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs">{shortId(session.id)}</span>
        <span className="flex gap-1">
          {session.admin ? (
            <span className="rounded bg-primary px-1.5 text-xs text-primary-foreground">admin</span>
          ) : session.authed ? (
            <span className="rounded bg-secondary px-1.5 text-xs text-secondary-foreground">
              signed in
            </span>
          ) : null}
        </span>
      </div>
      <span className="font-medium">{session.ip}</span>
      <span className="truncate text-xs text-muted-foreground">
        {session.eventCount} events · last {time(session.lastSeen)}
      </span>
      {session.last?.detail === undefined ? null : (
        <span className="truncate text-xs text-muted-foreground">{session.last.detail}</span>
      )}
    </button>
  );
}

function Detail({ session }: { readonly session: Session }) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Session</dt>
        <dd className="font-mono text-xs break-all">{session.id}</dd>
        <dt className="text-muted-foreground">IP</dt>
        <dd>{session.info.ip}</dd>
        {session.info.forwardedFor === undefined ? null : (
          <>
            <dt className="text-muted-foreground">Forwarded</dt>
            <dd className="text-xs break-all">{session.info.forwardedFor}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Language</dt>
        <dd>{session.info.language ?? "—"}</dd>
        <dt className="text-muted-foreground">User agent</dt>
        <dd className="text-xs break-words">{session.info.userAgent ?? "—"}</dd>
        {session.info.referer === undefined ? null : (
          <>
            <dt className="text-muted-foreground">Referer</dt>
            <dd className="text-xs break-all">{session.info.referer}</dd>
          </>
        )}
        <dt className="text-muted-foreground">First seen</dt>
        <dd>{time(session.firstSeen)}</dd>
      </dl>

      <ol className="flex flex-col gap-2">
        {[...session.events].reverse().map((event, index) => (
          <li key={session.events.length - index} className="rounded-lg border p-2 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{EVENT_LABEL[event.type]}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{time(event.at)}</span>
            </div>
            {event.path === undefined ? null : (
              <span className="text-xs text-muted-foreground">{event.path}</span>
            )}
            {event.detail === undefined ? null : (
              <p className="mt-0.5 break-words">{event.detail}</p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function AdminPanel() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [sessions, setSessions] = useState<ReadonlyArray<SessionSummary>>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Session | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await adminSessions();

      setSessions(list);
      setPhase("ready");
    } catch {
      setPhase("locked");
    }
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- loads session data from the server on mount.
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (phase !== "ready") {
      return;
    }

    const timer = setInterval(() => {
      void refresh();
    }, REFRESH_MS);

    return () => {
      clearInterval(timer);
    };
  }, [phase, refresh]);

  // Reload the open session's timeline whenever the list refreshes, so it stays live.
  useEffect(() => {
    if (selectedId === null || phase !== "ready") {
      return;
    }

    let active = true;

    adminSession({ data: { id: selectedId } }).then(
      (result) => {
        if (active) {
          setDetail(result);
        }
      },
      () => undefined,
    );

    return () => {
      active = false;
    };
  }, [selectedId, phase, sessions]);

  if (phase === "loading") {
    return <p className="p-10 text-center text-sm text-muted-foreground">Loading…</p>;
  }

  if (phase === "locked") {
    return <LockScreen onUnlock={() => void refresh()} />;
  }

  return (
    <div className="mx-auto grid min-h-screen max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[360px_minmax(0,1fr)]">
      <section className="flex min-h-0 flex-col gap-3">
        <header className="flex items-baseline justify-between">
          <h1 className="text-lg font-semibold">Sessions</h1>
          <span className="text-xs text-muted-foreground">{sessions.length} total · live</span>
        </header>
        <ol className="flex flex-col gap-2">
          {sessions.length === 0 ? (
            <li className="text-sm text-muted-foreground">No sessions yet.</li>
          ) : (
            sessions.map((session) => (
              <li key={session.id}>
                <SessionRow
                  session={session}
                  selected={session.id === selectedId}
                  onSelect={() => {
                    setSelectedId(session.id);
                    setDetail(null);
                  }}
                />
              </li>
            ))
          )}
        </ol>
      </section>

      <section className="min-w-0">
        {detail === null ? (
          <p className="text-sm text-muted-foreground">Select a session to see its activity.</p>
        ) : (
          <Detail session={detail} />
        )}
      </section>
    </div>
  );
}
