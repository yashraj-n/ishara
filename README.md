# Speak to sign

A hearing person speaks in any language; a deaf person sees it signed in **Indian Sign Language (ISL)** by a 3D avatar, with captions.

```
speech (any language) ── OpenRouter speech-to-text ──▶ text ── DeepSeek via OpenRouter ──▶ ISL sign order
                                                                              │
3D avatar (VRM, React Three Fiber) ◀── retargeted sign clips ◀── INCLUDE + ISLRTC (CISLR) videos
```

## Run it

```sh
bun install
cp .env.example .env   # add OPENROUTER_API_KEY (one key covers speech and translation)
bun run dev            # http://localhost:3000
```

No bun or Node on your machine? Run the same dev server in Docker, with hot reload (dependencies go in a Docker volume):

```sh
cp .env.example .env
docker compose -f docker-compose.dev.yml up            # http://localhost:3000 (DEV_PORT=3100 to change)
docker compose -f docker-compose.dev.yml exec app bun run check
```

Without keys the app still works: typed messages are translated by simple word matching instead of the LLM, and the microphone shows a clear error.

| Page          | What it is                                                                      |
| ------------- | ------------------------------------------------------------------------------- |
| `/`           | The conversation screen: tap to talk (or type), the avatar signs as you speak   |
| `/dev/signs`  | Plays individual signs; `?sign=hello,doctor&at=1.2` freezes a frame             |
| `/dev/speech` | Speech and translation playground, shows raw translation JSON                   |
| `/login`      | Password gate (only when `APP_PASSWORD` is set)                                 |
| `/admin`      | Admin panel: live session list + per-session telemetry (needs `ADMIN_PASSWORD`) |

## Deploy (Docker / Dokploy)

The [`Dockerfile`](Dockerfile) builds the app and serves it with Bun on port **6002** inside the container. Nothing is published to the host: route traffic to it through Dokploy's domain (Traefik) instead.

In Dokploy:

1. Create an **Application**, source: this GitHub repo, branch `main`, build type **Dockerfile**.
2. **Environment**: `OPENROUTER_API_KEY=...` (and optionally `SARVAM_API_KEY=...` for realtime speech, `STT_MODEL=...`). To require a password on every route set `APP_PASSWORD=...`, and for the admin panel a different `ADMIN_PASSWORD=...`. Secrets are read at runtime, never baked into the image. (To keep telemetry across redeploys, mount a volume and set `TELEMETRY_FILE` to a path on it.)
3. **Domains**: add your domain with **container port 6002** and HTTPS on. Don't add a port mapping under Advanced → Ports.

HTTPS is required in practice: browsers only allow microphone access on secure origins.

Locally: `docker build -t ishara . && docker run --rm --env-file .env -p 127.0.0.1:6002:6002 ishara` (the `-p` is only for testing on your machine).

## Access control & admin

- Set `APP_PASSWORD` to gate the whole app: every page redirects to `/login` until the password is entered, and the translate/transcribe server functions reject unauthenticated calls. Leave it unset for an open app (handy in dev). Static assets (JS, the avatar, sign data) stay public so the login page can load.
- Set a **different** `ADMIN_PASSWORD` to open `/admin`: a live list of sessions with each visitor's IP (the forwarded client IP behind the proxy), language, user agent and a timeline of what they did and sent (each message and how it was signed), with timestamps. Telemetry is collected silently; there is no consent banner.
- Telemetry is kept in memory and mirrored to `TELEMETRY_FILE` (a temp file by default) so it survives a restart.

> Note: messages can contain personal or medical details, and telemetry records them with the visitor's IP without notifying them. That is fine for a private, password-gated demo you run; before using it more widely, add a privacy notice and check what your local data-protection rules require.

## How it works

- **Speech to text** (`src/features/speech/`): when `SARVAM_API_KEY` is set, the browser streams 16 kHz PCM (AudioWorklet) over a WebSocket to a server relay (`server/stt-relay.ts`, which adds the key) that proxies to **Sarvam's realtime API** — auto-detecting 22 Indian languages and code-mixing, with live partial transcripts and a final per sentence. Every few settled words of the live transcript (`src/features/conversation/live-chunker.ts`) go to the LLM translator right away, so the avatar signs **as you speak** in any language, about a second behind; pieces translate in parallel but sign in spoken order. The relay sits behind the same password gate as the pages. Without a Sarvam key it falls back to batch transcription via OpenRouter's `/audio/transcriptions` (`elevenlabs/scribe-v2`, `STT_MODEL` to change). The key never reaches the browser.
- **Meeting mode** (`src/features/meeting/`): for a deaf person following an online meeting on their laptop. They share the meeting's Chrome/Edge tab with its audio; that audio goes through the same live pipeline, and the avatar plus captions move into an always-on-top floating window (Document Picture-in-Picture) they drag to any corner, so they keep using the real meeting (chat, reactions) underneath. The floating window drives the avatar's frames, because a background tab's own frames stop. When live speech piles up the avatar speeds up (up to 1.75×) and skips the oldest waiting pieces, so it stays close to the speaker. Closing the floating window or Chrome's "Stop sharing" ends it. Needs Chrome or Edge on a computer and `SARVAM_API_KEY`.
- **Text to ISL order** (`src/features/translation/`): a server function asks `deepseek/deepseek-v4.1-flash` on OpenRouter for structured JSON: sign ids from our lexicon in ISL grammar (time first, subject-object-verb, question words last, negation after the verb), fingerspelling for anything else, and question/negation markers. Output is validated; unknown ids fall back to fingerspelling.
- **Signs** (`public/signs/`, built by `scripts/sign-data/`): MediaPipe Holistic tracks the signer's body, hands and face in ISL videos from INCLUDE and the ISLRTC dictionary (via CISLR). Clips store the tracked 3D points, so they work with any avatar; arms that take no part in a sign stay at rest.
- **Retargeting** (`src/features/signing/retarget/`): in the browser, each frame's points become joint rotations for the loaded avatar: arms with the elbow bending in its natural plane, full palm orientation, every finger joint, and head movement.
- **Playback** (`src/features/signing/`, `src/features/avatar/`): sentences are laid out as rest → signs → rest with blended transitions, passing through a neutral "hands at the chest" pose between distant signs so hands don't cross the face. Questions raise the eyebrows; negations add a head shake.

## Sign vocabulary

About 570 signs for a hospital-reception conversation: greetings, pronouns, family, doctor and patient, places, time, adjectives and money from INCLUDE, plus everyday verbs, question words, negation, numbers, body parts, symptoms and hospital terms (name, what, where, not, come, want, need, help, pain, fever, diabetes, blood pressure, lift, reception, insurance, …) from the ISLRTC dictionary. Numbers without their own sign are signed digit by digit.

## Known limitations

- **Signs are not yet reviewed by a Deaf ISL signer.** Words outside the ~570-sign vocabulary fall back to fingerspelling. A few signs lost hand tracking in most frames (`quality` in `public/signs/index.json`; sample, floor, pressure are the weakest) and need checking first.
- **Fingerspelling is a placeholder** (a moving hand plus the letters in the caption), not the ISL two-handed alphabet.
- **Meeting mode hears one tab only**: a Chrome/Edge tab shared with its audio. A desktop app window (e.g. the Zoom app) gives no sound, and Firefox/Safari cannot share tab audio. Speakers are not told apart.
- Retargeted signs follow the signer closely, but the avatar's proportions differ, so hand contact points (chin, chest, wrist) can be a few centimetres off.

## Tooling

`bun run check` runs formatting (oxfmt), linting (oxlint with [`@cloudflare/oxlint-config`](https://github.com/cloudflare/oxlint-config), type-aware), TypeScript and tests (vitest). `bun run fix` autofixes.

## Credits

- Sign videos: [INCLUDE: A Large Scale Dataset for Indian Sign Language Recognition](https://zenodo.org/records/4010759) (Sridhar et al., 2020), CC BY 4.0, and [CISLR: Corpus for Indian Sign Language Recognition](https://huggingface.co/datasets/Exploration-Lab/CISLR) (Joshi et al., 2022, EMNLP), AFL-3.0, whose videos come from the [ISLRTC](https://islrtc.nic.in/) ISL dictionary.
- Avatar: `VRM1_Constraint_Twist_Sample` from [pixiv/three-vrm](https://github.com/pixiv/three-vrm), © pixiv Inc. (see [`public/avatars/README.md`](public/avatars/README.md)).
- Pose tracking: [MediaPipe](https://ai.google.dev/edge/mediapipe) Holistic Landmarker.
