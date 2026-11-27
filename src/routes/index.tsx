import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";

// Lazy and client-only: the 3D avatar and microphone code never load during SSR.
const ConversationScreen = lazy(() => import("@/features/conversation/ConversationScreen.tsx"));

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Speak to sign" }] }),
  component: Home,
});

function Home() {
  const loading = <p className="p-10 text-center text-sm text-muted-foreground">Loading…</p>;

  return (
    <ClientOnly fallback={loading}>
      <Suspense fallback={loading}>
        <ConversationScreen />
      </Suspense>
    </ClientOnly>
  );
}
