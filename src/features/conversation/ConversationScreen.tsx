import { cn } from "cn";
import { Hand, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { BeamsBackground } from "@/components/ui/beams-background.tsx";
import { Button } from "@/components/ui/button.tsx";
import { AvatarPicker, DEFAULT_AVATAR_URL } from "@/features/avatar/AvatarPicker.tsx";
import { createPlaybackRequest } from "@/features/avatar/playback.ts";
import { openFloatingWindow } from "@/features/meeting/floating-window.ts";
import { meetingModeSupported } from "@/features/meeting/tab-audio.ts";
import type { SignClip } from "@/features/signing/clip.ts";
import type { SignEntry, SignLibrary } from "@/features/signing/library.ts";
import { createSignLibrary } from "@/features/signing/library.ts";
import type { RestRig } from "@/features/signing/retarget/rig.ts";
import { useLiveDictation } from "@/features/speech/useLiveDictation.ts";
import { translateToSigns } from "@/features/translation/translate.functions.ts";
import type { SignLexiconEntry, SignToken, Translation } from "@/features/translation/types.ts";

import { composeUtterance } from "./compose.ts";
import { createLevelSignal } from "./level-signal.ts";
import type { LiveChunker } from "./live-chunker.ts";
import { createLiveChunker } from "./live-chunker.ts";
import { EMPTY_QUEUE, catchUpRate, signQueueReducer } from "./sign-queue.ts";
import type { MeetingControls, UtteranceOrigin } from "./TalkPanel.tsx";
import { TalkPanel } from "./TalkPanel.tsx";

const SignStage = lazy(() => import("@/features/avatar/SignStage.tsx"));

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2, 3] as const;
/** Initial size of the floating avatar window in Meeting mode (the person can resize it). */
const FLOATING_WIDTH = 320;
const FLOATING_HEIGHT = 440;

/** One translated piece of an utterance (a typed message, or a few words of live speech). */
interface SignedPart {
  readonly translation: Translation;
  readonly clips: ReadonlyArray<SignClip>;
}

interface Utterance {
  readonly id: number;
  /** The live transcript while it is being spoken, then the final text. */
  readonly text: string;
  readonly origin: UtteranceOrigin;
  /** Still being spoken. */
  readonly live: boolean;
  /** Pieces sent for translation that have not come back yet. */
  readonly pending: number;
  /** Translated pieces, in the order they were spoken. */
  readonly parts: ReadonlyArray<SignedPart>;
  readonly error: string | null;
}

interface LiveSpeech {
  readonly utteranceId: number;
  readonly chunker: LiveChunker;
}

function englishOf(parts: ReadonlyArray<SignedPart>): string {
  return parts
    .flatMap((part) => (part.translation.english === "" ? [] : [part.translation.english]))
    .join(" ");
}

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

function GlossLabel({ gloss }: { readonly gloss: string | null }) {
  return (
    <p
      aria-hidden="true"
      className={cn(
        "absolute inset-x-0 bottom-4 mx-auto w-fit rounded-lg bg-background/90 px-3 py-1 text-lg font-semibold tracking-wide shadow-sm transition-opacity",
        gloss === null ? "opacity-0" : "opacity-100",
      )}
    >
      {gloss}
    </p>
  );
}

/** The always-on-top window Meeting mode shows over the meeting: avatar plus caption. */
function FloatingAvatar({
  stage,
  gloss,
  caption,
}: {
  readonly stage: ReactNode;
  readonly gloss: string | null;
  readonly caption: string | null;
}) {
  return (
    <div className="flex h-screen w-screen flex-col bg-muted">
      <div className="relative min-h-0 flex-1">
        {stage}
        <GlossLabel gloss={gloss} />
      </div>
      <p
        aria-live="polite"
        className="min-h-14 bg-background px-3 py-2 text-center text-base leading-snug font-medium text-balance"
      >
        {caption ?? <span className="text-sm text-muted-foreground">Waiting for speech…</span>}
      </p>
    </div>
  );
}

export default function ConversationScreen() {
  const [avatarUrl, setAvatarUrl] = useState<string>(DEFAULT_AVATAR_URL);
  const [library, setLibrary] = useState<SignLibrary | null>(null);
  const [signs, setSigns] = useState<ReadonlyArray<SignEntry>>([]);
  const [utterances, setUtterances] = useState<ReadonlyArray<Utterance>>([]);
  const [queue, dispatch] = useReducer(signQueueReducer, EMPTY_QUEUE);
  const [gloss, setGloss] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [meetingError, setMeetingError] = useState<string | null>(null);
  /** The floating avatar window while Meeting mode runs. */
  const [floating, setFloating] = useState<Window | null>(null);
  const level = useMemo(() => createLevelSignal(), []);
  const nextId = useRef(0);
  const liveSpeech = useRef<LiveSpeech | null>(null);
  // Pieces translate in parallel; this chain makes them sign in the order they were spoken.
  const signingOrder = useRef<Promise<void>>(Promise.resolve());

  const glossById: ReadonlyMap<string, string> = new Map(
    signs.map((sign) => [sign.id, sign.gloss]),
  );
  const lexicon = useMemo(
    (): ReadonlyArray<SignLexiconEntry> =>
      signs.map(({ id, gloss: signGloss, english }) => ({ id, gloss: signGloss, english })),
    [signs],
  );
  const lastTranslated = utterances.find((item) => item.parts.length > 0)?.parts.at(-1);
  const usingFallback = lastTranslated?.translation.source === "fallback";
  const liveText = utterances.find((item) => item.live)?.text ?? null;

  const handleRigReady = useCallback((rig: RestRig) => {
    const signLibrary = createSignLibrary(rig);

    setLibrary(signLibrary);
    signLibrary.index().then(setSigns, (error: unknown) => {
      setLoadError(errorMessage(error));
    });
  }, []);

  const handleAvatarSelect = useCallback((url: string) => {
    // Reset library so the new VRM's rig gets re-extracted cleanly.
    setLibrary(null);
    setSigns([]);
    setAvatarUrl(url);
  }, []);

  const handleFinished = useCallback((requestId: number) => {
    dispatch({ type: "finished", requestId });
  }, []);

  const updateUtterance = useCallback((id: number, change: (item: Utterance) => Utterance) => {
    setUtterances((list) => list.map((item) => (item.id === id ? change(item) : item)));
  }, []);

  const createUtterance = useCallback(
    (text: string, origin: UtteranceOrigin, live: boolean): number => {
      nextId.current += 1;
      const id = nextId.current;

      setUtterances((list) => [
        { id, text, origin, live, pending: 0, parts: [], error: null },
        ...list,
      ]);

      return id;
    },
    [],
  );

  /** Translates a piece (any language) with the LLM and queues its signs behind earlier pieces. */
  const signPiece = useCallback(
    (utteranceId: number, text: string, live: boolean) => {
      if (library === null) {
        return;
      }

      updateUtterance(utteranceId, (item) => ({ ...item, pending: item.pending + 1 }));

      const translated = translateToSigns({ data: { text, lexicon } }).then(
        async (translation): Promise<SignedPart> => ({
          translation,
          clips: await composeUtterance(translation, library),
        }),
      );

      signingOrder.current = signingOrder.current.then(() =>
        translated.then(
          (part) => {
            updateUtterance(utteranceId, (item) => ({
              ...item,
              pending: item.pending - 1,
              parts: [...item.parts, part],
            }));

            if (part.clips.length > 0) {
              dispatch({
                type: "enqueue",
                sentence: {
                  utteranceId,
                  request: createPlaybackRequest(part.clips, undefined, library.rootRotation),
                  caption: part.translation.english === "" ? text : part.translation.english,
                  live,
                },
              });
            }
          },
          (error: unknown) => {
            updateUtterance(utteranceId, (item) => ({
              ...item,
              pending: item.pending - 1,
              error: errorMessage(error),
            }));
          },
        ),
      );
    },
    [library, lexicon, updateUtterance],
  );

  /** Live transcript of the sentence being spoken: sign each settled chunk right away. */
  const handlePartial = useCallback(
    (text: string) => {
      const transcript = text.trim();

      if (transcript === "" || library === null) {
        return;
      }

      let live = liveSpeech.current;

      if (live === null) {
        live = {
          utteranceId: createUtterance(transcript, "speech", true),
          chunker: createLiveChunker(),
        };
        liveSpeech.current = live;
      } else {
        updateUtterance(live.utteranceId, (item) => ({ ...item, text: transcript }));
      }

      for (const chunk of live.chunker.push(transcript, Date.now())) {
        signPiece(live.utteranceId, chunk, true);
      }
    },
    [library, createUtterance, updateUtterance, signPiece],
  );

  /** The spoken sentence is complete: sign whatever was not signed live yet. */
  const handleSpeechFinal = useCallback(
    (text: string) => {
      const live = liveSpeech.current;

      liveSpeech.current = null;

      if (live === null) {
        // No live transcript (batch transcription): sign the whole sentence at once.
        signPiece(createUtterance(text, "speech", false), text, true);

        return;
      }

      updateUtterance(live.utteranceId, (item) => ({ ...item, text, live: false }));

      const rest = live.chunker.finish(text);

      if (rest !== null) {
        signPiece(live.utteranceId, rest, true);
      }
    },
    [createUtterance, updateUtterance, signPiece],
  );

  const handleTyped = useCallback(
    (text: string) => {
      signPiece(createUtterance(text, "typed", false), text, false);
    },
    [createUtterance, signPiece],
  );

  const replay = (utterance: Utterance) => {
    if (library === null) {
      return;
    }

    // Re-compose with the active avatar's rig so switching avatars replays accurately.
    void Promise.all(
      utterance.parts.map((part) => composeUtterance(part.translation, library)),
    ).then(
      (partClips) => {
        const clips = partClips.flat();

        if (clips.length > 0) {
          dispatch({
            type: "playNow",
            sentence: {
              utteranceId: utterance.id,
              request: createPlaybackRequest(clips, undefined, library.rootRotation),
              caption: englishOf(utterance.parts) || utterance.text,
              live: false,
            },
          });
        }
      },
      (error: unknown) => {
        updateUtterance(utterance.id, (item) => ({ ...item, error: errorMessage(error) }));
      },
    );
  };

  const dictation = useLiveDictation({
    onPartial: handlePartial,
    onFinal: handleSpeechFinal,
    onLevel: level.emit,
  });
  const { start: startDictation, stop: stopDictation } = dictation;
  const meetingActive = dictation.source === "tab";

  const startMeeting = () => {
    setMeetingError(null);
    // Both browser prompts need this click: the tab picker opens first, then the floating window.
    startDictation("tab");
    openFloatingWindow(FLOATING_WIDTH, FLOATING_HEIGHT).then(
      (window) => {
        // Closing the floating window ends Meeting mode.
        window.addEventListener(
          "pagehide",
          () => {
            setFloating(null);
            stopDictation();
          },
          { once: true },
        );
        setFloating(window);
      },
      (error: unknown) => {
        stopDictation();
        setMeetingError(errorMessage(error));
      },
    );
  };

  const stopMeeting = () => {
    stopDictation();
    floating?.close();
  };

  // The share ended (Stop sharing, picker cancelled, an error): close the floating window too.
  useEffect(() => {
    if (floating !== null && !meetingActive) {
      floating.close();
    }
  }, [floating, meetingActive]);

  const meeting: MeetingControls = {
    supported: meetingModeSupported(),
    active: meetingActive,
    start: startMeeting,
    stop: stopMeeting,
  };

  const caption = queue.current?.caption ?? null;
  const stage = (
    <Suspense fallback={null}>
      <SignStage
        avatarUrl={avatarUrl}
        request={queue.current?.request ?? null}
        speed={speed * catchUpRate(queue)}
        onGlossChange={setGloss}
        onRigReady={handleRigReady}
        onFinished={handleFinished}
        frameWindow={floating}
      />
    </Suspense>
  );

  return (
    <BeamsBackground intensity="medium" className="dark text-foreground">
      <div className="flex min-h-screen flex-col">
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 pt-5 pb-2">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-xl border border-sky-400/30 bg-sky-400/15 text-sky-300 shadow-sm shadow-sky-500/20 backdrop-blur-md">
              <Hand className="size-5" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-semibold tracking-tight text-white">Ishara</span>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                Speak to sign · ISL
              </span>
            </div>
          </div>

          <AvatarPicker selectedUrl={avatarUrl} onSelect={handleAvatarSelect} />
        </header>

        <div className="mx-auto my-auto grid w-full max-w-5xl items-center gap-8 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-14">
          <section aria-label="Signing avatar" className="flex flex-col gap-4">
            <div className="relative mx-auto aspect-[3/4] w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] shadow-2xl backdrop-blur-md lg:max-h-[66vh]">
              {floating === null ? (
                <>
                  {stage}
                  {library === null ? (
                    <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
                      Loading avatar…
                    </p>
                  ) : null}
                  <GlossLabel gloss={gloss} />
                </>
              ) : (
                <p className="absolute inset-0 grid place-items-center p-8 text-center text-sm text-balance text-muted-foreground">
                  The avatar is floating over your meeting. Drag its window to any corner; close it
                  to stop Meeting mode.
                </p>
              )}
            </div>
            {floating === null
              ? null
              : createPortal(
                  <FloatingAvatar stage={stage} gloss={gloss} caption={caption} />,
                  floating.document.body,
                )}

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
            {liveText === null ? null : (
              <p className="mx-auto -mt-2 max-w-md text-center text-sm text-muted-foreground">
                {liveText}
              </p>
            )}

            <div
              className="mx-auto flex flex-wrap items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.05] p-1 backdrop-blur-md"
              role="group"
              aria-label="Signing speed"
            >
              {SPEEDS.map((option) => (
                <Button
                  key={option}
                  size="sm"
                  variant={speed === option ? "secondary" : "ghost"}
                  className="rounded-full"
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

          <aside className="flex flex-col gap-6 lg:h-[66vh]">
            <header>
              <h1 className="text-xl font-semibold">Speak to sign</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Speech in any language, signed in Indian Sign Language.
              </p>
            </header>

            <TalkPanel
              disabled={library === null}
              dictation={dictation}
              level={level}
              meeting={meeting}
              onTyped={handleTyped}
            />

            {meetingError === null ? null : (
              <p className="text-sm text-destructive">{meetingError}</p>
            )}

            {usingFallback ? (
              <p className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-muted-foreground backdrop-blur-md">
                Using simple word matching. Add an OpenRouter key for full translation and ISL word
                order.
              </p>
            ) : null}

            <ol
              aria-label="Conversation"
              className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 pb-4"
            >
              {utterances.map((utterance) => {
                const english = englishOf(utterance.parts);
                const tokens = utterance.parts.flatMap((part) => part.translation.tokens);

                return (
                  <li
                    key={utterance.id}
                    className={cn(
                      "flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.05] p-3 backdrop-blur-md transition-colors",
                      utterance.id === queue.current?.utteranceId &&
                        "border-primary/70 bg-white/[0.08]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={cn("text-sm", utterance.live && "text-muted-foreground")}>
                        {utterance.text}
                      </p>
                      {!utterance.live && utterance.pending === 0 && tokens.length > 0 ? (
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
                    {utterance.live || utterance.pending > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {utterance.live ? "Listening, signing as you speak…" : "Translating…"}
                      </p>
                    ) : null}
                    {utterance.error === null ? null : (
                      <p className="text-xs text-destructive">{utterance.error}</p>
                    )}
                    {english !== "" && english.toLowerCase() !== utterance.text.toLowerCase() ? (
                      <p className="text-xs text-muted-foreground">“{english}”</p>
                    ) : null}
                    {tokens.length > 0 || (!utterance.live && utterance.pending === 0) ? (
                      <TokenChips tokens={tokens} glossById={glossById} />
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </aside>
        </div>
      </div>
    </BeamsBackground>
  );
}
