import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { appLogin, devLogin } from "@/features/auth/auth.functions.ts";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in" }] }),
  component: Login,
});

function Login() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);

    try {
      const { ok } = await appLogin({ data: { password } });

      if (!ok) {
        setError("Wrong password.");
        setBusy(false);

        return;
      }

      // Full reload so the server-side gate sees the new cookie.
      if (typeof window !== "undefined") {
        window.location.assign("/");
      }
    } catch {
      setError("Something went wrong. Try again.");
      setBusy(false);
    }
  };

  const devSignIn = async () => {
    setBusy(true);

    try {
      await devLogin({ data: {} });

      if (typeof window !== "undefined") {
        window.location.assign("/");
      }
    } catch {
      setError("Dev sign-in failed.");
      setBusy(false);
    }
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
          <h1 className="text-lg font-semibold">Speak to sign</h1>
          <p className="mt-1 text-sm text-muted-foreground">Enter the password to continue.</p>
        </div>

        <Input
          type="password"
          autoFocus
          aria-label="Password"
          placeholder="Password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />

        {error === null ? null : <p className="text-sm text-destructive">{error}</p>}

        <Button type="submit" disabled={busy || password === ""}>
          {busy ? "Checking…" : "Continue"}
        </Button>

        {import.meta.env.DEV ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              void devSignIn();
            }}
          >
            Dev sign in (no password)
          </Button>
        ) : null}
      </form>
    </main>
  );
}
