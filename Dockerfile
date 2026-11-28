# Speak to sign: TanStack Start app served by Bun on port 6002.
# The port is only used inside the container network: put Dokploy's domain (Traefik) in front
# of it instead of publishing it. Configure OPENROUTER_API_KEY (and optionally STT_MODEL), and the
# password gate APP_PASSWORD / ADMIN_PASSWORD, and SARVAM_API_KEY (realtime speech), as runtime
# environment variables; no secrets are
# baked into the image. Set TELEMETRY_FILE to a mounted volume path to keep telemetry across deploys.

ARG BUN_VERSION=1.4.4

FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
# PostHog is a public client key inlined into the browser bundle, so it is passed at build time.
# In Dokploy set these as build args (Advanced -> Build args), not runtime env.
ARG VITE_POSTHOG_PROJECT_TOKEN=""
ARG VITE_POSTHOG_HOST="https://us.i.posthog.com"
ENV VITE_POSTHOG_PROJECT_TOKEN=$VITE_POSTHOG_PROJECT_TOKEN \
    VITE_POSTHOG_HOST=$VITE_POSTHOG_HOST
COPY . .
RUN bun run build

FROM oven/bun:${BUN_VERSION}-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=6002
# The server bundle imports its runtime packages, so production dependencies are installed.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts && rm -rf /root/.bun/install/cache
COPY --from=build /app/dist ./dist
COPY serve.js ./
COPY server ./server
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT ?? 6002) + '/signs/index.json').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["bun", "serve.js"]
