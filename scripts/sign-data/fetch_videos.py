"""Download a few INCLUDE videos per word, straight out of the remote zip archives.

    python fetch_videos.py "Hello" "Thank you" --per-word 2

Videos land in data/videos/<slug>/. Needs data/include-index.json (run include_index.py).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from remote_zip import open_remote_zip

ROOT = Path(__file__).resolve().parents[2]
INDEX = ROOT / "data" / "include-index.json"
VIDEOS = ROOT / "data" / "videos"
FILE_URL = "https://zenodo.org/records/4010759/files/{name}"


def slugify(word: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", word.lower()).strip("-")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("words", nargs="+", help="Words exactly as in the index (case-insensitive)")
    parser.add_argument("--per-word", type=int, default=2)
    args = parser.parse_args()

    index = {entry["word"].lower(): entry for entry in json.loads(INDEX.read_text())}
    for word in args.words:
        entry = index.get(word.lower())
        if entry is None:
            print(f"! {word}: not in INCLUDE", file=sys.stderr)
            continue
        target = VIDEOS / slugify(entry["word"])
        target.mkdir(parents=True, exist_ok=True)
        # Skip "Extra" folders, which hold extra takes with inconsistent framing.
        candidates = [v for v in entry["videos"] if "/extra/" not in v["path"].lower()]
        for video in candidates[: args.per_word]:
            out = target / Path(video["path"]).name
            if out.exists():
                continue
            with open_remote_zip(FILE_URL.format(name=video["archive"])) as zf:
                out.write_bytes(zf.read(video["path"]))
            print(f"{entry['word']}: {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
