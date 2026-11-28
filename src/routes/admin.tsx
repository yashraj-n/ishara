import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";

// Lazy + client-only: the admin panel polls server functions and never needs to server-render.
const AdminPanel = lazy(() => import("@/features/admin/AdminPanel.tsx"));

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin" }] }),
  component: Admin,
});

function Admin() {
  const loading = <p className="p-10 text-center text-sm text-muted-foreground">Loading…</p>;

  return (
    <ClientOnly fallback={loading}>
      <Suspense fallback={loading}>
        <AdminPanel />
      </Suspense>
    </ClientOnly>
  );
}
