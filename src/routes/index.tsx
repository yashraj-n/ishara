import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import type { PlaybackRequest } from "@/features/avatar/SignAvatar.tsx";
import type { SignClip } from "@/features/signing/clip.ts";
import { NEUTRAL_SIGNING_POSE, REST_POSE } from "@/features/signing/clips/rest.ts";
import { TEST_SIGNS } from "@/features/signing/clips/test-signs.ts";
import { buildTimeline } from "@/features/signing/timeline.ts";

const SignStage = lazy(() => import("@/features/avatar/SignStage.tsx"));

const AVATAR_URL = "/avatars/sample.vrm";
const TRANSITION_SECONDS = 0.3;

interface HomeSearch {
  /** Comma-separated sign ids to play on load, e.g. `hello,thank-you`. */
  readonly sign?: string;
  /** Freeze playback at this many seconds, for inspecting a pose. */
  readonly at?: number;
}

export const Route = createFileRoute("/")({
  validateSearch: (search: { readonly sign?: unknown; readonly at?: unknown }): HomeSearch => ({
    sign: typeof search.sign === "string" ? search.sign : undefined,
    at: typeof search.at === "number" ? search.at : undefined,
  }),
  component: Home,
});

let nextRequestId = 0;

function createRequest(clips: ReadonlyArray<SignClip>, frozenAt?: number): PlaybackRequest {
  nextRequestId += 1;

  return {
    id: nextRequestId,
    timeline: buildTimeline(clips, REST_POSE, {
      transition: TRANSITION_SECONDS,
      via: { pose: NEUTRAL_SIGNING_POSE, minAngle: 70, durationScale: 1.6 },
    }),
    frozenAt,
  };
}

function clipsFromSearch(sign: string | undefined): Array<SignClip> {
  if (sign === undefined) {
    return [];
  }

  const ids = new Set(sign.split(","));

  return TEST_SIGNS.filter((clip) => ids.has(clip.id));
}

function Home() {
  const search = Route.useSearch();
  const [request, setRequest] = useState<PlaybackRequest | null>(() => {
    const clips = clipsFromSearch(search.sign);

    return clips.length > 0 ? createRequest(clips, search.at) : null;
  });
  const [gloss, setGloss] = useState<string | null>(null);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center gap-6 px-4 py-10">
      <header className="text-center">
        <h1 className="text-2xl font-semibold">Avatar playback test</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Hand-posed test motions, not verified ISL signs.
        </p>
      </header>

      <div className="aspect-[3/4] w-full max-w-sm overflow-hidden rounded-xl border bg-muted">
        <ClientOnly fallback={null}>
          <Suspense fallback={null}>
            <SignStage avatarUrl={AVATAR_URL} request={request} onGlossChange={setGloss} />
          </Suspense>
        </ClientOnly>
      </div>

      <p aria-live="polite" className="h-8 text-xl font-medium tracking-wide">
        {gloss ?? ""}
      </p>

      <div className="flex flex-wrap justify-center gap-2">
        {TEST_SIGNS.map((clip) => (
          <Button
            key={clip.id}
            variant="outline"
            onClick={() => {
              setRequest(createRequest([clip]));
            }}
          >
            {clip.gloss}
          </Button>
        ))}
        <Button
          onClick={() => {
            setRequest(createRequest(TEST_SIGNS));
          }}
        >
          Play both
        </Button>
      </div>
    </main>
  );
}
