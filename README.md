# Ishara

Speak in an Indian language. A 3D avatar signs it in Indian Sign Language, live.

![Ishara signing a spoken sentence](.github/readme/app.jpg)

India has about 5 million deaf and hard-of-hearing people and fewer than 300 certified ISL interpreters (ISLRTC). Ishara signs spoken conversation in real time.

- 22 Indian languages and English, signed about a second behind the speaker
- Meeting mode: the avatar floats over a Meet, Teams or YouTube tab
- Typed messages, 7 avatars, speed control, replay and captions

## How it works

![Speech, Sarvam realtime STT, live chunks, LLM ISL grammar, 582 signs, 3D avatar](.github/readme/pipeline.jpg)

Speech streams to Sarvam's realtime recognition. Every few words go to an LLM that reorders them into ISL grammar, and each word plays one of 582 signs tracked from real signer videos and retargeted onto the avatar.

![Meeting mode: the Ishara window floating over a video call](.github/readme/meeting.jpg)

## Run it

```sh
bun install
cp .env.example .env   # OPENROUTER_API_KEY, SARVAM_API_KEY
bun run dev            # http://localhost:3000
```

No bun: `docker compose -f docker-compose.dev.yml up`. Production: the `Dockerfile` serves on port 6002 (HTTPS is needed for the microphone). Every setting is documented in [`.env.example`](.env.example).

## Limits

- Signs are not yet reviewed by Deaf signers
- Live chunks can repeat or mistranslate a word at their boundaries
- Meeting mode needs Chrome or Edge
- The optional admin panel logs visitors' messages and IPs; add a privacy notice before wider use

## Credits

Sign videos from [INCLUDE](https://zenodo.org/records/4010759) (CC BY 4.0) and [CISLR](https://huggingface.co/datasets/Exploration-Lab/CISLR) (AFL-3.0, from the [ISLRTC](https://islrtc.nic.in/) dictionary). Default avatar from [pixiv/three-vrm](https://github.com/pixiv/three-vrm). Pose tracking by [MediaPipe](https://ai.google.dev/edge/mediapipe), speech by [Sarvam AI](https://www.sarvam.ai/), translation by DeepSeek via [OpenRouter](https://openrouter.ai/). Contributor guide: [`AGENTS.md`](AGENTS.md).
