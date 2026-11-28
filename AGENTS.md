# AGENTS.md

Guidance for coding agents (and humans) working in this repo. `CLAUDE.md` points here.

## What this is

**Ishara / Speak to sign**: a hearing person speaks (any language); a deaf person sees it signed in **Indian Sign Language (ISL)** by a 3D avatar, with captions.

```
speech ─ OpenRouter speech-to-text ─▶ text ─ DeepSeek via OpenRouter ─▶ ISL sign order
3D avatar (VRM) ◀─ retargeted sign clips (public/signs) ◀─ INCLUDE + ISLRTC (CISLR) videos
```

See [README.md](README.md) for the full picture.

## Stack

- TanStack Start (React 19, Vite 8), **bun** (not npm/pnpm/yarn), TypeScript strict.
- 3D: React Three Fiber + `@pixiv/three-vrm`. Signing logic in `src/features/signing/` is framework-free and unit-tested.
- Server functions (`createServerFn`) in `*.functions.ts`; server-only code in `*.server.ts`. Never import a `.server.ts` value from client code (TanStack import protection will complain); put shared constants in a plain module.
- AI: realtime speech-to-text via **Sarvam** (`SARVAM_API_KEY`, streamed through a WebSocket proxy, auto-detects Indian languages + code-mixing), falling back to OpenRouter `/audio/transcriptions` batch when unset; translation is `deepseek/deepseek-v4.1-flash` on OpenRouter (`OPENROUTER_API_KEY`).
- UI: Tailwind v4 + shadcn (`components.json`, `@/components/ui`), icons from `lucide-react`.
- Sign data pipeline: Python 3.12 + MediaPipe under `scripts/sign-data/` (managed with `uv`).

## Commands

```sh
bun install
bun run dev          # http://localhost:3000
bun run check        # format check + lint + typecheck + tests: must pass before every commit
bun run fix          # autofix lint + format
bun run test         # vitest
bun run build        # production build (dist/)
docker build -t ishara .   # production image, serves on internal port 6002
docker compose -f docker-compose.dev.yml up   # dev server in Docker (no local bun), port 3000
```

CI (`.github/workflows/ci.yml`) runs `bun run check` and `bun run build` on every push to `main`.

## Layout

| Path                         | What                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `src/routes/`                | Pages: `/` conversation screen, `/dev/signs` sign player, `/dev/speech` speech playground                             |
| `src/features/conversation/` | Main screen: talk panel, live speech chunking, sign queue, composing clips                                            |
| `src/features/speech/`       | Mic capture (AudioWorklet, 16 kHz); realtime streaming to Sarvam via the `/api/stt` WS proxy, plus batch WAV fallback |
| `src/features/meeting/`      | Meeting mode: shared-tab audio capture and the floating (Document Picture-in-Picture) avatar window                   |
| `server/stt-relay.ts`        | WebSocket relay that adds the Sarvam key (used by serve.js in prod and the Vite plugin in dev)                        |
| `src/features/translation/`  | Text → ISL sign order (prompt, structured output, rule-based fallback)                                                |
| `src/features/signing/`      | Poses, clips, timeline, fingerspelling, facial grammar, retargeting solver                                            |
| `src/features/avatar/`       | VRM loading, rig extraction, R3F stage                                                                                |
| `public/signs/`              | Generated sign clips + `index.json` (do not hand-edit; built by the pipeline)                                         |
| `scripts/sign-data/`         | Sign pipeline (`vocabulary.json` is the list of words)                                                                |
| `serve.js`, `Dockerfile`     | Production server and image                                                                                           |
| `docker-compose.dev.yml`     | Dev server in Docker for contributors without bun (publishes port 3000; not used by Dokploy)                          |

## Conventions

- **Lint is strict** (`@cloudflare/oxlint-config`, type-aware): no unsafe type assertions, no `any`, no `instanceof` without a justified disable comment, `import type` for types, `Array<T>`/`ReadonlyArray<T>`, `eqeqeq`, no floating promises, no `console` in app code. Fix the code rather than disabling rules; a disable needs a `--` reason.
- **Formatting** is oxfmt; don't hand-format, run `bun run fix`.
- **Tests**: pure logic gets vitest tests next to it (`*.test.ts`). Behaviour changes in signing, timeline, translation post-processing or speech helpers need tests.
- **Secrets** live only in `.env` (gitignored): `OPENROUTER_API_KEY`, optional `STT_MODEL`; `SARVAM_API_KEY` for realtime speech; `APP_PASSWORD` + `ADMIN_PASSWORD` for the password gate and admin panel (optional `SESSION_SECRET`, `TELEMETRY_FILE`); `HF_TOKEN` for the sign pipeline. Never commit, print or log them. In production they're runtime env vars.
- **Translation prompt** (`src/features/translation/prompt.ts`): change it for general rules only, and verify with live sentences. Never write an example that says a specific word has no sign; the model keeps following it after the sign is added.
- **Heavy commands** (installs, builds, MediaPipe runs, headless browsers) on a dev machine: cap them, e.g. `timeout 900 systemd-run --user --scope -q -p MemoryMax=3G <cmd>`. An uncapped run froze a machine once. Don't drive interactive CLI prompts with scripts; use non-interactive flags. Close headless 3D browsers before sign builds (they eat ~10 cores).
- **Adding or fixing signs**: follow the `add-signs` skill (`.claude/skills/add-signs/SKILL.md`).

## Commits: Conventional Commits

Every commit message follows [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):

```
<type>(<optional scope>): <summary in imperative mood, lowercase, no trailing period>

<optional body: what changed and why, wrapped at ~72 columns>

<optional footer: BREAKING CHANGE: ..., Refs: #123>
```

- **Types**: `feat` (user-visible feature), `fix` (bug fix), `docs`, `refactor` (no behaviour change), `perf`, `test`, `build` (dependencies, Dockerfile, bundling), `ci`, `chore` (tooling, housekeeping), `style` (formatting only), `revert`.
- **Scopes** (optional, use the area touched): `signs` (sign library / pipeline), `avatar`, `translation`, `speech`, `conversation`, `auth`, `admin`, `telemetry`, `docker`, `deps`.
- Summary ≤ 72 characters. Breaking changes: `feat(translation)!: ...` plus a `BREAKING CHANGE:` footer.
- One logical change per commit; generated sign files go in the same commit as the `vocabulary.json` change that produced them.

Examples:

```
feat(signs): add 40 pharmacy and emergency signs
fix(translation): keep negation inside questions
build(docker): serve on internal port 6002
docs: describe the Dokploy setup
```

Run `bun run check` before committing. Commit and push only when asked.
