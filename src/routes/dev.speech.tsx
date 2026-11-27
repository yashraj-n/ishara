import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// Lazy so the microphone and AudioWorklet code never loads during SSR.
const SpeechPlayground = lazy(() => import("@/features/dev/SpeechPlayground.tsx"));

export const Route = createFileRoute("/dev/speech")({
  head: () => ({ meta: [{ title: "Speech to ISL test" }] }),
  component: DevSpeech,
});

function DevSpeech() {
  const loading = <p className="p-10 text-center text-sm text-muted-foreground">Loading…</p>;

  return (
    <ClientOnly fallback={loading}>
      <Suspense fallback={loading}>
        <SpeechPlayground />
      </Suspense>
    </ClientOnly>
  );
}
