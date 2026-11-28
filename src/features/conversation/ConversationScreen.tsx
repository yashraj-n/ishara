import { cn } from "cn";
import { RotateCcw } from "lucide-react";
import { Suspense, lazy, useCallback, useReducer, useRef, useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import { createPlaybackRequest } from "@/features/avatar/playback.ts";
import type { SignClip } from "@/features/signing/clip.ts";
import type { SignEntry, SignLibrary } from "@/features/signing/library.ts";
import { createSignLibrary } from "@/features/signing/library.ts";
import type { RestRig } from "@/features/signing/retarget/rig.ts";
import { translateToSigns } from "@/features/translation/translate.functions.ts";
import type { SignToken, Translation } from "@/features/translation/types.ts";

import { composeUtterance } from "./compose.ts";
import { EMPTY_QUEUE, signQueueReducer } from "./sign-queue.ts";
import type { UtteranceOrigin } from "./TalkPanel.tsx";
import { TalkPanel } from "./TalkPanel.tsx";

const SignStage = lazy(() => import("@/features/avatar/SignStage.tsx"));

const AVATAR_URL = "/avatars/sample.vrm";
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2, 3] as const;

type Utterance = {
  readonly id: number;
  readonly text: string;
  readonly origin: UtteranceOrigin;
} & (
  | { readonly state: "translating" }
  | {
      readonly state: "ready";
      readonly translation: Translation;
      readonly clips: ReadonlyArray<SignClip>;
    }
  | { readonly state: "failed"; readonly error: string }
);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function TokenChips({
  tokens,
  glossById,
}: {
  readonly tokens: ReadonlyArray<SignToken>;
  readonly glossById: ReadonlyMap<string, string>;
}) {
  if (tokens.length === 0) {
    return <span className="text-sm text-muted-foreground">No signs</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {tokens.map((token, index) =>
        token.kind === "sign" ? (
          <span
            // Tokens can repeat, so position is part of the key.
            key={`${index}-${token.id}`}
            className="rounded-md bg-secondary px-2 py-0.5 text-xs font-semibold tracking-wide text-secondary-foreground"
          >
            {glossById.get(token.id) ?? token.id.toUpperCase()}
          </span>
        ) : (
          <span
            key={`${index}-${token.text}`}
            title="Fingerspelled"
            className="rounded-md border border-dashed px-2 py-0.5 font-mono text-xs tracking-widest"
          >
            {token.text.split("").join("·")}
          </span>
        ),
      )}
    </div>
  );
}

export default function ConversationScreen() {
  const [library, setLibrary] = useState<SignLibrary | null>(null);
  const [signs, setSigns] = useState<ReadonlyArray<SignEntry>>([]);
  const [utterances, setUtterances] = useState<ReadonlyArray<Utterance>>([]);
  const [queue, dispatch] = useReducer(signQueueReducer, EMPTY_QUEUE);
  const [gloss, setGloss] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const nextId = useRef(0);

  const glossById: ReadonlyMap<string, string> = new Map(
    signs.map((sign) => [sign.id, sign.gloss]),
  );
  const playing = utterances.find((item) => item.id === queue.current?.utteranceId);
  const lastReady = utterances.find((item) => item.state === "ready");
  const usingFallback = lastReady?.state === "ready" && lastReady.translation.source === "fallback";

  const handleRigReady = useCallback((rig: RestRig) => {
    const signLibrary = createSignLibrary(rig);

    setLibrary(signLibrary);
    signLibrary.index().then(setSigns, (error: unknown) => {
      setLoadError(errorMessage(error));
    });
  }, []);

  const handleFinished = useCallback((requestId: number) => {
    dispatch({ type: "finished", requestId });
  }, []);

  const addUtterance = useCallback(
    (text: string, origin: UtteranceOrigin) => {
      if (library === null) {
        return;
      }

      nextId.current += 1;
      const id = nextId.current;
      const settle = (next: Utterance) => {
        setUtterances((list) => list.map((item) => (item.id === id ? next : item)));
      };

      setUtterances((list) => [{ id, text, origin, state: "translating" }, ...list]);

      const lexicon = signs.map(({ id: signId, gloss: signGloss, english }) => ({
        id: signId,
        gloss: signGloss,
        english,
      }));

      translateToSigns({ data: { text, lexicon } })
        .then(async (translation) => {
          const clips = await composeUtterance(translation, library);

          settle({ id, text, origin, state: "ready", translation, clips });
          dispatch({
            type: "enqueue",
            sentence: { utteranceId: id, request: createPlaybackRequest(clips) },
          });
        })
        .catch((error: unknown) => {
          settle({ id, text, origin, state: "failed", error: errorMessage(error) });
        });
    },
    [library, signs],
  );

  const replay = (utterance: Utterance) => {
    if (utterance.state === "ready") {
      dispatch({
        type: "playNow",
        sentence: { utteranceId: utterance.id, request: createPlaybackRequest(utterance.clips) },
      });
    }
  };

  const caption =
    playing === undefined
      ? null
      : playing.state === "ready" && playing.translation.english !== ""
        ? playing.translation.english
        : playing.text;

  return (
    <div className="mx-auto grid min-h-screen max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10 lg:py-10">
      <section aria-label="Signing avatar" className="flex flex-col gap-4">
        <div className="relative mx-auto aspect-[3/4] w-full max-w-md overflow-hidden rounded-2xl border bg-muted lg:max-h-[72vh]">
          <Suspense fallback={null}>
            <SignStage
              avatarUrl={AVATAR_URL}
              request={queue.current?.request ?? null}
              speed={speed}
              onGlossChange={setGloss}
              onRigReady={handleRigReady}
              onFinished={handleFinished}
            />
          </Suspense>
          {library === null ? (
            <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
              Loading avatar…
            </p>
          ) : null}
          <p
            aria-hidden="true"
            className={cn(
              "absolute inset-x-0 bottom-4 mx-auto w-fit rounded-lg bg-background/90 px-3 py-1 text-lg font-semibold tracking-wide shadow-sm transition-opacity",
              gloss === null ? "opacity-0" : "opacity-100",
            )}
          >
            {gloss}
          </p>
        </div>

        <p
          aria-live="polite"
          className="mx-auto min-h-14 max-w-md text-center text-2xl leading-snug font-medium text-balance"
        >
          {caption ?? (
            <span className="text-base font-normal text-muted-foreground">
              Messages from the speaking person will be signed here.
            </span>
          )}
        </p>

        <div
          className="mx-auto flex flex-wrap items-center justify-center gap-1 rounded-lg border p-1"
          role="group"
          aria-label="Signing speed"
        >
          {SPEEDS.map((option) => (
            <Button
              key={option}
              size="sm"
              variant={speed === option ? "secondary" : "ghost"}
              aria-pressed={speed === option}
              onClick={() => {
                setSpeed(option);
              }}
            >
              {option}×
            </Button>
          ))}
        </div>

        {loadError === null ? null : (
          <p className="text-center text-sm text-destructive">{loadError}</p>
        )}
      </section>

      <aside className="flex flex-col gap-6 lg:sticky lg:top-10 lg:h-[calc(100vh-5rem)]">
        <header>
          <h1 className="text-xl font-semibold">Speak to sign</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Speech in any language, signed in Indian Sign Language.
          </p>
        </header>

        <TalkPanel disabled={library === null} onUtterance={addUtterance} />

        {usingFallback ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            Using simple word matching. Add an OpenRouter key for full translation and ISL word
            order.
          </p>
        ) : null}

        <ol
          aria-label="Conversation"
          className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 pb-4"
        >
          {utterances.map((utterance) => (
            <li
              key={utterance.id}
              className={cn(
                "flex flex-col gap-2 rounded-xl border p-3",
                utterance.id === queue.current?.utteranceId && "border-primary",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm">{utterance.text}</p>
                {utterance.state === "ready" ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Sign again"
                    onClick={() => {
                      replay(utterance);
                    }}
                  >
                    <RotateCcw />
                  </Button>
                ) : null}
              </div>
              {utterance.state === "translating" ? (
                <p className="text-xs text-muted-foreground">Translating…</p>
              ) : null}
              {utterance.state === "failed" ? (
                <p className="text-xs text-destructive">{utterance.error}</p>
              ) : null}
              {utterance.state === "ready" ? (
                <>
                  {utterance.translation.english !== "" &&
                  utterance.translation.english.toLowerCase() !== utterance.text.toLowerCase() ? (
                    <p className="text-xs text-muted-foreground">
                      “{utterance.translation.english}”
                    </p>
                  ) : null}
                  <TokenChips tokens={utterance.translation.tokens} glossById={glossById} />
                </>
              ) : null}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
