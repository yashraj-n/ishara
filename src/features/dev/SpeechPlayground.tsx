import { cn } from "cn";
import type { PointerEvent } from "react";
import { useCallback, useRef, useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import type { DictationStatus } from "@/features/speech/useDictation.ts";
import { useDictation } from "@/features/speech/useDictation.ts";
import { SAMPLE_LEXICON } from "@/features/translation/sample-lexicon.ts";
import { translateToSigns } from "@/features/translation/translate.functions.ts";
import type { SignToken, Translation } from "@/features/translation/types.ts";

/** Presses longer than this are push-to-talk (stop on release); shorter ones toggle. */
const HOLD_MS = 300;

const GLOSS_BY_ID: ReadonlyMap<string, string> = new Map(
  SAMPLE_LEXICON.map((entry) => [entry.id, entry.gloss]),
);

type Utterance = {
  readonly id: number;
  readonly text: string;
  readonly origin: "speech" | "typed";
} & (
  | { readonly state: "translating" }
  | { readonly state: "done"; readonly translation: Translation; readonly ms: number }
  | { readonly state: "failed"; readonly error: string }
);

const STATUS_LABEL: Record<DictationStatus, string> = {
  idle: "Hold to talk, or tap to start",
  connecting: "Starting microphone…",
  listening: "Listening. Release or tap to send",
  finishing: "Transcribing…",
  error: "Hold to talk, or tap to start",
};

function describeError(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String(error.message);
  }

  return String(error);
}

function TokenChip({ token }: { readonly token: SignToken }) {
  if (token.kind === "fingerspell") {
    return (
      <span className="rounded-md border border-dashed px-2 py-1 font-mono text-sm tracking-widest">
        {token.text.split("").join("·")}
      </span>
    );
  }

  return (
    <span className="flex items-baseline gap-1.5 rounded-md bg-primary px-2 py-1 text-sm font-medium text-primary-foreground">
      {GLOSS_BY_ID.get(token.id) ?? token.id}
      <span className="text-xs opacity-70">{token.id}</span>
    </span>
  );
}

function UtteranceCard({ utterance }: { readonly utterance: Utterance }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-base">{utterance.text}</p>
        <span className="shrink-0 text-xs text-muted-foreground">{utterance.origin}</span>
      </div>

      {utterance.state === "translating" && (
        <p className="text-sm text-muted-foreground">Translating…</p>
      )}

      {utterance.state === "failed" && (
        <p className="text-sm text-destructive">Translation failed: {utterance.error}</p>
      )}

      {utterance.state === "done" && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {utterance.translation.tokens.length === 0 ? (
              <span className="text-sm text-muted-foreground">No signs</span>
            ) : (
              utterance.translation.tokens.map((token, index) => (
                <TokenChip key={index} token={token} />
              ))
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {utterance.translation.english !== "" && <>“{utterance.translation.english}” · </>}
            non-manual: {utterance.translation.nonManual} · source: {utterance.translation.source} ·{" "}
            {Math.round(utterance.ms)} ms
            {utterance.translation.fallbackReason !== undefined && (
              <> · {utterance.translation.fallbackReason}</>
            )}
          </p>
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">Raw JSON</summary>
            <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 text-xs">
              {JSON.stringify(utterance.translation, null, 2)}
            </pre>
          </details>
        </>
      )}
    </li>
  );
}

export default function SpeechPlayground() {
  const [utterances, setUtterances] = useState<ReadonlyArray<Utterance>>([]);
  const [autoStop, setAutoStop] = useState(true);
  const [level, setLevel] = useState(0);
  const [typed, setTyped] = useState("");
  const nextId = useRef(0);
  const press = useRef<{ readonly downAt: number; readonly wasActive: boolean } | null>(null);

  const addUtterance = useCallback((text: string, origin: Utterance["origin"]) => {
    nextId.current += 1;
    const id = nextId.current;
    const startedAt = performance.now();
    const settle = (next: Utterance) => {
      setUtterances((list) => list.map((item) => (item.id === id ? next : item)));
    };

    setUtterances((list) => [{ id, text, origin, state: "translating" }, ...list]);
    translateToSigns({ data: { text, lexicon: SAMPLE_LEXICON } })
      .then((translation) => {
        settle({ id, text, origin, state: "done", translation, ms: performance.now() - startedAt });
      })
      .catch((error: unknown) => {
        settle({ id, text, origin, state: "failed", error: describeError(error) });
      });
  }, []);

  const { status, error, start, stop } = useDictation({
    autoStop,
    onFinal: (text) => {
      addUtterance(text, "speech");
    },
    onLevel: setLevel,
  });

  const active = status === "connecting" || status === "listening";

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { downAt: performance.now(), wasActive: active };

    if (!active) {
      start();
    }
  };

  const onPointerUp = () => {
    const current = press.current;
    press.current = null;

    if (current !== null && (current.wasActive || performance.now() - current.downAt >= HOLD_MS)) {
      stop();
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-10">
      <header>
        <h1 className="text-2xl font-semibold">Speech to ISL test</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          OpenRouter speech-to-text transcribes, DeepSeek reorders into ISL signs from a 30-word
          sample lexicon. Speak in any language.
        </p>
      </header>

      <section className="flex flex-col items-center gap-3 rounded-xl border p-6">
        <Button
          size="lg"
          className={cn("h-16 w-full max-w-xs touch-none text-base", active && "animate-pulse")}
          variant={active ? "destructive" : "default"}
          disabled={status === "finishing"}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={(event) => {
            // Keyboard activation (Enter/Space) arrives as a click with detail 0: toggle.
            if (event.detail === 0) {
              if (active) {
                stop();
              } else {
                start();
              }
            }
          }}
        >
          {STATUS_LABEL[status]}
        </Button>

        <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-primary transition-[width] duration-75"
            style={{ width: `${active ? Math.min(100, level * 400) : 0}%` }}
          />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={autoStop}
            onChange={(event) => {
              setAutoStop(event.target.checked);
            }}
          />
          Stop automatically after a pause (applies to the next utterance)
        </label>

        <p aria-live="polite" className="min-h-6 text-center text-muted-foreground">
          {status === "finishing" ? "Transcribing…" : ""}
        </p>

        {error !== null && <p className="text-center text-sm text-destructive">{error}</p>}
      </section>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const text = typed.trim();

          if (text !== "") {
            addUtterance(text, "typed");
            setTyped("");
          }
        }}
      >
        <input
          className="h-8 min-w-0 flex-1 rounded-lg border bg-background px-2.5 text-sm"
          placeholder="Or type a sentence to translate"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
        />
        <Button type="submit" variant="outline">
          Translate
        </Button>
      </form>

      <ul className="flex flex-col gap-3">
        {utterances.map((utterance) => (
          <UtteranceCard key={utterance.id} utterance={utterance} />
        ))}
      </ul>
    </main>
  );
}
