import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import { createPlaybackRequest } from "@/features/avatar/playback.ts";
import type { PlaybackRequest } from "@/features/avatar/SignAvatar.tsx";
import type { SignEntry, SignLibrary } from "@/features/signing/library.ts";
import { createSignLibrary } from "@/features/signing/library.ts";
import type { RestRig } from "@/features/signing/retarget/rig.ts";

const SignStage = lazy(() => import("@/features/avatar/SignStage.tsx"));

const AVATAR_URL = "/avatars/sample.vrm";

interface HomeSearch {
  /** Comma-separated sign ids to play on load, e.g. `hello,thank-you`. */
  readonly sign?: string;
  /** Freeze playback at this many seconds, for inspecting a pose. */
  readonly at?: number;
}

export const Route = createFileRoute("/dev/signs")({
  validateSearch: (search: { readonly sign?: unknown; readonly at?: unknown }): HomeSearch => ({
    sign: typeof search.sign === "string" ? search.sign : undefined,
    at: typeof search.at === "number" ? search.at : undefined,
  }),
  component: Home,
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function Home() {
  const search = Route.useSearch();
  const [library, setLibrary] = useState<SignLibrary | null>(null);
  const [signs, setSigns] = useState<ReadonlyArray<SignEntry>>([]);
  const [request, setRequest] = useState<PlaybackRequest | null>(null);
  const [gloss, setGloss] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const play = useCallback(
    async (signLibrary: SignLibrary, ids: ReadonlyArray<string>, frozenAt?: number) => {
      try {
        const clips = await Promise.all(ids.map((id) => signLibrary.clip(id)));

        setLoadError(null);
        setRequest(createPlaybackRequest(clips, frozenAt));
      } catch (error) {
        setLoadError(errorMessage(error));
      }
    },
    [],
  );

  const handleRigReady = useCallback(
    (rig: RestRig) => {
      const signLibrary = createSignLibrary(rig);

      setLibrary(signLibrary);
      signLibrary.index().then(setSigns, (error: unknown) => {
        setLoadError(errorMessage(error));
      });

      if (search.sign !== undefined) {
        void play(signLibrary, search.sign.split(","), search.at);
      }
    },
    [play, search.sign, search.at],
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center gap-6 px-4 py-10">
      <header className="text-center">
        <h1 className="text-2xl font-semibold">ISL sign playback</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Signs retargeted from the INCLUDE dataset (CC BY 4.0).
        </p>
      </header>

      <div className="aspect-[3/4] w-full max-w-sm overflow-hidden rounded-xl border bg-muted">
        <ClientOnly fallback={null}>
          <Suspense fallback={null}>
            <SignStage
              avatarUrl={AVATAR_URL}
              request={request}
              onGlossChange={setGloss}
              onRigReady={handleRigReady}
            />
          </Suspense>
        </ClientOnly>
      </div>

      <p aria-live="polite" className="h-8 text-xl font-medium tracking-wide">
        {gloss ?? ""}
      </p>

      {loadError === null ? null : <p className="text-sm text-destructive">{loadError}</p>}

      <div className="flex flex-wrap justify-center gap-2">
        {signs.map((sign) => (
          <Button
            key={sign.id}
            variant="outline"
            disabled={library === null}
            onClick={() => {
              if (library !== null) {
                void play(library, [sign.id]);
              }
            }}
          >
            {sign.gloss}
          </Button>
        ))}
        {signs.length > 1 ? (
          <Button
            disabled={library === null}
            onClick={() => {
              if (library !== null) {
                void play(
                  library,
                  signs.map((sign) => sign.id),
                );
              }
            }}
          >
            Play all
          </Button>
        ) : null}
      </div>
    </main>
  );
}
