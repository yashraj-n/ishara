import { TanStackDevtools } from "@tanstack/react-devtools";
import { HeadContent, Scripts, createRootRoute, redirect } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { AnalyticsInit } from "@/features/analytics/AnalyticsInit.tsx";
import { checkAccess } from "@/features/auth/auth.functions.ts";

import appCss from "../styles.css?url";

export const Route = createRootRoute({
  // Runs on every navigation: records the visit (telemetry) and gates the app behind the password.
  beforeLoad: async ({ location }) => {
    const path = location.pathname;
    const state = await checkAccess({ data: { path } });

    // /login is always reachable; /admin guards itself with the admin password.
    if (path === "/login" || path.startsWith("/admin")) {
      return;
    }

    if (!state.user) {
      // oxlint-disable-next-line typescript/only-throw-error -- TanStack redirect is thrown by design.
      throw redirect({ to: "/login" });
    }
  },
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: "ISL Avatar",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: NotFound,
});

function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center p-10 text-center">
      <div>
        <h1 className="text-xl font-semibold">Page not found</h1>
        <a className="mt-2 inline-block text-sm underline" href="/">
          Go to the conversation screen
        </a>
      </div>
    </main>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <AnalyticsInit />
        {children}
        <TanStackDevtools
          config={{
            position: "bottom-right",
          }}
          plugins={[
            {
              name: "Tanstack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  );
}
