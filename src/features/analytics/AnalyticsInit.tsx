import { useEffect } from "react";

const DEFAULT_HOST = "https://us.i.posthog.com";

let started = false;

/**
 * Loads PostHog on the client and starts session replay. Renders nothing. Does nothing during SSR
 * (the effect is client-only) or when `VITE_POSTHOG_PROJECT_TOKEN` is unset. `posthog-js` is
 * imported dynamically so it never enters the server bundle.
 */
export function AnalyticsInit(): null {
  useEffect(() => {
    const token = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN;

    if (started || token === undefined || token === "") {
      return;
    }

    started = true;

    void import("posthog-js").then(({ default: posthog }) => {
      posthog.init(token, {
        api_host: import.meta.env.VITE_POSTHOG_HOST ?? DEFAULT_HOST,
        capture_pageview: true,
        capture_pageleave: true,
        autocapture: true,
        // Records screen sessions. Enable "Session Replay" in the PostHog project settings too.
        disable_session_recording: false,
      });
    });
  }, []);

  return null;
}
