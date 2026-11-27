---
name: add-signs
description: Add words to the ISL avatar's sign library, or fix a word the translator spells out or gets wrong. Use when someone asks to add words or signs, grow the vocabulary, or when a word shows up as dotted fingerspelling (e.g. N·A·M·E) in the conversation screen. Covers checking which dataset has a word, editing scripts/sign-data/vocabulary.json, building the clips with make_signs.py, verifying them and committing.
---

# Add signs to the library

The avatar can only sign words that have a clip in `public/signs/`. Any other word is fingerspelled (shown as a dotted chip such as `W·H·E·R·E` in the conversation screen). Adding a word means: find a video of it, list it in `scripts/sign-data/vocabulary.json`, build its clip, check it, commit.

Read `scripts/sign-data/README.md` for how the pipeline works. This skill is the step-by-step.

## 0. One-time setup (skip what already exists)

Run from `scripts/sign-data/`:

```sh
uv sync --python 3.12          # MediaPipe needs Python 3.12
mkdir -p ../../data/models && curl -L -o ../../data/models/holistic_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task
python3 include_index.py       # data/include-index.json (reads archive listings only, ~2 min)
python3 fetch_cislr.py         # data/cislr/ (1.2 GB); needs HF_TOKEN in .env, see below
```

CISLR (the ISLRTC dictionary, ~4,700 words) is the main source and is gated on Hugging Face: the person must log in, accept the terms at https://huggingface.co/datasets/Exploration-Lab/CISLR, and put a read token in the repo's `.env` as `HF_TOKEN=hf_...`. A fine-grained token needs "read access to contents of all public gated repos". Never commit `.env` or print the token. If the user pastes a token in chat, write it to `.env` without echoing it back.

Everything under `data/` is gitignored working data.

## 1. Check where each word can come from

```sh
python3 find_words.py wheelchair pharmacy monday "blood pressure"
```

Each word is reported as one of:

- **already a sign** / **already covered by X**: nothing to build. If the translator still spells it, the problem is the English phrase list or the prompt (see step 5).
- **available: cislr / include**: can be added.
- **no video in any dataset**: cannot be added from the datasets. Options: map it to an existing sign with the same meaning (add the word to that sign's `english` list), record a video (step 6), or leave it fingerspelled.

Prefer CISLR when both have it: it is local and fast. INCLUDE is read from Zenodo at ~0.5 MB/s per connection.

## 2. Add the words to `scripts/sign-data/vocabulary.json`

One entry per sign:

```json
{ "id": "fever", "word": "fever", "gloss": "FEVER", "english": ["fever", "temperature"], "source": "cislr" }
```

- `id`: lowercase, hyphenated (`thank-you`). Becomes `public/signs/<id>.json` and what the translator outputs.
- `word`: the exact gloss in the dataset (case-insensitive). `find_words.py` matched on it.
- `gloss`: the caption shown while the sign plays.
- `english`: words and phrases this sign stands for. Base forms are enough (the translator handles "fevers", "feverish"). Add common synonyms and Indian English usage ("tension" for worry).
- `source`: `"cislr"`, or leave it out for INCLUDE.

Rules that keep translations correct:

- **No phrase in two signs' `english` lists.** When a new sign takes over a word another sign was borrowing (e.g. adding PAIN while SICK listed "pain"), remove it from the old sign.
- **Skip ambiguous words** the translator would misuse: right, light, back, date, match, race, record, present, rest, miss. Skip auxiliaries ISL drops: do, is, will, the.
- **Skip plurals** when the singular exists.
- **Numbers**: give digits as English too (`["eleven", "11"]`). Numbers without a sign are signed digit by digit automatically.

## 3. Build the clips

From `scripts/sign-data/`, with resource caps (an uncapped run once froze the machine):

```sh
timeout 1800 systemd-run --user --scope -q -p MemoryMax=6G \
  uv run python make_signs.py --jobs 6 --takes 3
```

- Builds only signs that don't exist yet; `--only a,b` limits it, `--force` rebuilds.
- Each word: up to `--takes` videos, MediaPipe extraction, best take kept by hand-tracking coverage.
- `--jobs N` runs N workers (~1.2 cores and ~600 MB each). Close CPU-heavy apps first: a headless browser rendering the avatar uses ~10 cores and starves the build.
- Ends by rewriting `public/signs/index.json`. `--index-only` rewrites it without building (needed after editing only `english` lists).
- On macOS or without systemd, drop the `systemd-run ...` prefix and just keep an eye on memory.

## 4. Check the results

```sh
python3 -c "
import json; d = json.load(open('../../public/signs/index.json'))
print(len(d), 'signs'); print(sorted([(e['quality'], e['id']) for e in d], reverse=True)[:10])"
```

- `quality` is the fraction of signing frames where the hand was not tracked. Under 0.3 is good. Above 0.6 means hand shapes are mostly interpolated: look at it, and consider `--force --takes 5 --only <id>` to try more takes.
- Look at a sign in the browser: `bun run dev`, then `http://localhost:3000/dev/signs?sign=<id>`. Add `&at=1.2` to freeze a frame. Compare with the source video (the clip JSON's `source.video` names it).

## 5. Check the translator uses the new signs

The conversation screen sends the sign list to the translator, so new signs are used after a page refresh. To test without the UI:

```sh
cd ../.. && bun --env-file=.env -e '
import { readFileSync } from "node:fs";
import { translateText } from "./src/features/translation/translator.server.ts";
const lexicon = JSON.parse(readFileSync("public/signs/index.json", "utf8"));
for (const text of ["I have a fever since yesterday", "Where is the reception?"])
  console.log(text, "->", (await translateText(text, lexicon)).tokens.map((t) => t.kind === "sign" ? t.id.toUpperCase() : t.text.split("").join("·")).join(" "));'
```

If a word that has a sign is still spelled out, or the wrong sign is picked, fix the `english` list first. Change `src/features/translation/prompt.ts` only for general rules. Never write an example there that says a specific word has no sign: the model keeps following it after the sign is added.

## 6. Words no dataset has

Record a short video: phone landscape, plain wall, signer from head to waist in frame, one sign per clip, hands start and end at rest. Put it in `data/videos/<id>/` and run:

```sh
uv run python extract_landmarks.py ../../data/videos/<id>/clip.mp4
uv run python build_clips.py <id>=data/landmarks/<id>/clip.json --gloss "<id>=GLOSS" --english "<id>=word|synonym"
```

Then add the matching entry to `vocabulary.json` (without `source`) so `make_signs.py --index-only` keeps it in the index. Ideally a Deaf ISL signer records or reviews these.

## 7. Finish

```sh
cd ../.. && bun run check      # format, lint, types, tests
git add scripts/sign-data/vocabulary.json public/signs
git commit -m "Add signs: <words>"
```

Mention any sign with quality above 0.6 in the commit message or PR so a signer can review it. Credit stays as is: INCLUDE (CC BY 4.0) and CISLR/ISLRTC (AFL-3.0) are listed in the README.
