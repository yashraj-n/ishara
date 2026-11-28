import { createMiddleware } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";

import { access } from "./auth.server.ts";

/** Rejects a server-function call unless the caller has entered the app password. */
export const requireUser = createMiddleware({ type: "function" }).server(async ({ next }) => {
  if (!access().user) {
    setResponseStatus(401);
    throw new Error("Password required.");
  }

  return next();
});

/** Rejects a server-function call unless the caller has entered the admin password. */
export const requireAdmin = createMiddleware({ type: "function" }).server(async ({ next }) => {
  if (!access().admin) {
    setResponseStatus(403);
    throw new Error("Admin password required.");
  }

  return next();
});
