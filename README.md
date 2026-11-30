# Ishara

Speak in an Indian language and a 3D avatar signs it in Indian Sign Language (ISL), live, with captions.

India has about 5 million deaf and hard-of-hearing people and fewer than 300 certified ISL interpreters (ISLRTC, Census of India 2011). Most conversations at a clinic, a government counter, a classroom or a work meeting happen without one. Captions help, but ISL is a language with its own grammar, and for many Deaf people it is their first language. Ishara is a working prototype that turns speech into signed ISL in real time.

## What it does

- **Signs while you talk.** Speech in any of 22 Indian languages or English (auto-detected, code-mixing is fine) is signed about a second behind the speaker. There is no button to press at the end of a sentence.
- **Typed messages.** Type instead of speaking; the message is translated as a whole sentence.
- **Meeting mode.** A deaf participant shares the browser tab their meeting runs in (Google Meet, Teams on the web, a YouTube lecture). The avatar moves into an always-on-top floating window over the meeting and signs what is said, while they keep using the meeting underneath.
- **Readable signing.** Captions under the avatar, seven avatars to choose from, signing speed from 0.75× to 3×, and replay for anything missed. Questions raise the eyebrows and negations add a head shake. Words with no sign are fingerspelled.

## How it works

```
microphone or shared tab
  └─▶ Sarvam realtime speech-to-text (through a server WebSocket relay)
        └─▶ live transcript, chunked every few settled words
              └─▶ DeepSeek via OpenRouter: ISL word order + sign ids from the lexicon
                    └─▶ sign clips (582 signs, pose-tracked from real signer videos)
                          └─▶ retargeted onto a VRM avatar in the browser (React Three Fiber)
```

- **Speech to text** (`src/features/speech/`, `server/stt-relay.ts`). The browser captures 16 kHz PCM with an AudioWorklet and streams it over a WebSocket to a small relay on our server, which adds the Sarvam key and proxies to Sarvam's realtime API (`saaras:v4`). The key never reaches the browser, and the relay sits behind the same password gate as the pages. Without a Sarvam key, speech falls back to record-then-transcribe through OpenRouter (`elevenlabs/scribe-v2`, configurable with `STT_MODEL`).
- **Live chunking** (`src/features/conversation/live-chunker.ts`). The newest word of the live transcript is held back because the recogniser still revises it; every few settled words, or at a clause boundary, the chunk goes to the translator. Chunks translate in parallel but sign in spoken order. When live speech piles up, the avatar speeds up (to 1.75×) and skips the oldest waiting chunks so it stays close to the speaker.
- **Text to ISL** (`src/features/translation/`). A server function asks `deepseek/deepseek-v4.1-flash` for structured JSON: sign ids from our lexicon in ISL grammar (time first, subject-object-verb, question word last, negation after the verb), fingerspelling for anything else, and question or negation markers. The output is validated; unknown ids fall back to fingerspelling, and a rule-based word matcher takes over if the model is unavailable.
- **Signs** (`public/signs/`, built by `scripts/sign-data/`). MediaPipe Holistic tracks the body, hands and face of the signer in ISL videos from INCLUDE and the ISLRTC dictionary (via CISLR). Clips store the tracked 3D points rather than one avatar's bones, so they work with any VRM.
- **Retargeting and playback** (`src/features/signing/`, `src/features/avatar/`). Each frame's points become joint rotations for the loaded avatar: elbows bending in their natural plane, full palm orientation and every finger joint. Sentences play as rest, signs, rest, with blended transitions that pass through a neutral pose between distant signs so the hands don't cross the face.
- **Meeting mode** (`src/features/meeting/`). The shared tab's audio goes through the same pipeline. The floating window is a Document Picture-in-Picture window; it drives the avatar's animation frames itself, because a background tab's own frames stop. Chrome or Edge on a computer only.

## Quick start

Requires [bun](https://bun.sh).

```sh
bun install
cp .env.example .env   # add OPENROUTER_API_KEY, and SARVAM_API_KEY for live speech
bun run dev            # http://localhost:3000
```

Without bun, run the same dev server in Docker with hot reload:

```sh
cp .env.example .env
docker compose -f docker-compose.dev.yml up   # http://localhost:3000 (DEV_PORT=3100 to change)
```

The app runs without keys: typed messages are translated by simple word matching instead of the LLM, and the microphone shows a clear error.

| Page          | What it is                                                                      |
| ------------- | ------------------------------------------------------------------------------- |
| `/`           | The conversation screen: talk, type, or start Meeting mode                      |
| `/dev/signs`  | Plays individual signs; `?sign=hello,doctor&at=1.2` freezes a frame             |
| `/dev/speech` | Speech and translation playground with the raw translation JSON                 |
| `/login`      | Password gate, only when `APP_PASSWORD` is set                                  |
| `/admin`      | Live session list with per-session telemetry, only when `ADMIN_PASSWORD` is set |

## Configuration

All secrets are read at runtime on the server; none are baked into the image or sent to the browser.

| Variable                     | Purpose                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| `OPENROUTER_API_KEY`         | Translation (DeepSeek), and speech-to-text when Sarvam is not configured               |
| `SARVAM_API_KEY`             | Realtime speech-to-text; required for live signing and Meeting mode                    |
| `STT_MODEL`                  | Optional OpenRouter speech model for the fallback (default `elevenlabs/scribe-v2`)     |
| `APP_PASSWORD`               | Optional password for the whole app; unset means the app is open                       |
| `ADMIN_PASSWORD`             | Password for `/admin`; must differ from `APP_PASSWORD`; unset disables the admin panel |
| `SESSION_SECRET`             | Optional secret for signing session cookies (derived from the passwords by default)    |
| `TELEMETRY_FILE`             | Optional path for the telemetry log (a temp file by default)                           |
| `VITE_POSTHOG_PROJECT_TOKEN` | Optional PostHog analytics and session replay; a public key, set at build time         |
| `HF_TOKEN`                   | Only for the sign-data pipeline (gated CISLR dataset on Hugging Face)                  |

## Deploy

The [`Dockerfile`](Dockerfile) builds the app and serves it with Bun on port 6002 inside the container. It is set up for [Dokploy](https://dokploy.com):

1. Create an Application from this repository, branch `main`, build type Dockerfile.
2. Add the environment variables above. PostHog values go under build arguments, since they are inlined into the client bundle.
3. Add a domain with container port 6002 and HTTPS enabled. Don't publish a host port.

HTTPS is required: browsers only allow microphone and tab-audio capture on secure origins. To keep telemetry across redeploys, mount a volume and point `TELEMETRY_FILE` at it.

To test the image locally:

```sh
docker build -t ishara .
docker run --rm --env-file .env -p 127.0.0.1:6002:6002 ishara
```

## Access control and telemetry

- `APP_PASSWORD` gates every page and server function; static assets (the avatar, sign data, scripts) stay public so the login page can load.
- `ADMIN_PASSWORD` opens `/admin`: a live list of sessions with each visitor's IP, language and user agent, and a timeline of what they sent and how it was signed.
- Telemetry is collected without a consent banner. Messages can contain personal or medical details. That is acceptable for a private demo; before wider use, add a privacy notice and check the data-protection rules that apply to you.

## Project layout

| Path                         | What                                                                      |
| ---------------------------- | ------------------------------------------------------------------------- |
| `src/routes/`                | Pages                                                                     |
| `src/features/conversation/` | Main screen: talk panel, live chunking, sign queue                        |
| `src/features/speech/`       | Microphone capture, realtime streaming, batch fallback                    |
| `src/features/meeting/`      | Tab-audio capture and the floating avatar window                          |
| `src/features/translation/`  | Text to ISL sign order: prompt, structured output, rule-based fallback    |
| `src/features/signing/`      | Poses, clips, timeline, fingerspelling, facial grammar, retargeting       |
| `src/features/avatar/`       | VRM loading, avatar picker, 3D stage                                      |
| `server/`                    | Speech relay and session tokens shared by the Bun server and Vite         |
| `public/signs/`              | Generated sign clips and `index.json` (built by the pipeline; don't edit) |
| `scripts/sign-data/`         | Sign pipeline (Python 3.12, MediaPipe, managed with `uv`)                 |

## Development

```sh
bun run check   # formatting (oxfmt), linting (oxlint, type-aware), TypeScript, tests (vitest)
bun run fix     # autofix lint and formatting
bun run build   # production build
```

CI runs `bun run check` and `bun run build` on every push to `main`. Conventions, commit format and the sign workflow for contributors (human or agent) are in [`AGENTS.md`](AGENTS.md); adding words to the sign library follows [`.claude/skills/add-signs/SKILL.md`](.claude/skills/add-signs/SKILL.md).

## Sign vocabulary

582 signs, chosen for everyday and hospital-reception conversations: greetings, pronouns, family, doctor and patient, places, time, money, everyday verbs, question words, negation, numbers, weekdays, body parts, symptoms and hospital terms. Numbers without their own sign are signed digit by digit.

## Known limitations

- **The signs have not been reviewed by Deaf ISL signers yet.** This is the most important next step. A few clips lost hand tracking in many frames (see `quality` in `public/signs/index.json`).
- **Live chunks are translated without the rest of the sentence**, so a chunk boundary can repeat a greeting or pick a wrong word. Typed messages are translated whole and don't have this problem.
- **Fingerspelling is a placeholder** (a moving hand with the letters in the caption), not the ISL two-handed alphabet.
- **Meeting mode hears one browser tab**, in Chrome or Edge. A desktop app window such as the Zoom app gives no audio, and speakers are not told apart.
- The avatars' proportions differ from the signers', so contact points (chin, chest, wrist) can be a few centimetres off.

## Credits

- Sign videos: [INCLUDE: A Large Scale Dataset for Indian Sign Language Recognition](https://zenodo.org/records/4010759) (Sridhar et al., 2020), CC BY 4.0, and [CISLR: Corpus for Indian Sign Language Recognition](https://huggingface.co/datasets/Exploration-Lab/CISLR) (Joshi et al., EMNLP 2022), AFL-3.0, whose videos come from the [ISLRTC](https://islrtc.nic.in/) ISL dictionary.
- Default avatar: `VRM1_Constraint_Twist_Sample` from [pixiv/three-vrm](https://github.com/pixiv/three-vrm), © pixiv Inc. (see [`public/avatars/README.md`](public/avatars/README.md)). The sources and licences of the other avatars in `public/avatars/` still need to be recorded there.
- Speech recognition: [Sarvam AI](https://www.sarvam.ai/). Translation: DeepSeek via [OpenRouter](https://openrouter.ai/). Pose tracking: [MediaPipe](https://ai.google.dev/edge/mediapipe) Holistic Landmarker.
