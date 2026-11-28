/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** PostHog project API key (public, client-side). Analytics + session replay are off when unset. */
  readonly VITE_POSTHOG_PROJECT_TOKEN?: string;
  /** PostHog ingestion host, e.g. https://us.i.posthog.com. */
  readonly VITE_POSTHOG_HOST?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
