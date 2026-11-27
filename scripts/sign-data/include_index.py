"""Build an index of every word and video in the INCLUDE ISL dataset (Zenodo record 4010759).

Downloads only each archive's central directory (a few hundred KB), not the 57 GB of video.

    python include_index.py  ->  data/include-index.json

INCLUDE: A Large Scale Dataset for Indian Sign Language Recognition (Sridhar et al., 2020),
licensed CC BY 4.0. https://zenodo.org/records/4010759
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

from remote_zip import open_remote_zip

RECORD_API = "https://zenodo.org/api/records/4010759"
FILE_URL = "https://zenodo.org/records/4010759/files/{name}"
VIDEO_SUFFIXES = (".mov", ".mp4", ".avi", ".mkv")
OUTPUT = Path(__file__).resolve().parents[2] / "data" / "include-index.json"


def list_archives() -> list[str]:
    with urllib.request.urlopen(RECORD_API, timeout=60) as response:
        record = json.load(response)
    return sorted(f["key"] for f in record["files"] if f["key"].endswith(".zip"))


def word_from_path(path: str) -> tuple[str, str] | None:
    """INCLUDE paths look like `Greetings/48. Hello/MVI_0001.MOV`."""
    parts = path.split("/")
    if len(parts) < 3:
        return None
    category, folder = parts[-3], parts[-2]
    word = re.sub(r"^\d+\.\s*", "", folder).strip()
    return category, word


def main() -> None:
    index: dict[str, dict] = {}
    archives = list_archives()
    for number, archive in enumerate(archives, start=1):
        print(f"[{number}/{len(archives)}] {archive}", file=sys.stderr)
        url = FILE_URL.format(name=archive)
        with open_remote_zip(url) as zf:
            for info in zf.infolist():
                if info.is_dir() or not info.filename.lower().endswith(VIDEO_SUFFIXES):
                    continue
                parsed = word_from_path(info.filename)
                if parsed is None:
                    continue
                category, word = parsed
                entry = index.setdefault(word, {"word": word, "category": category, "videos": []})
                entry["videos"].append(
                    {"archive": archive, "path": info.filename, "bytes": info.file_size}
                )
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    words = sorted(index.values(), key=lambda entry: (entry["category"], entry["word"]))
    OUTPUT.write_text(json.dumps(words, indent=1))
    total = sum(len(entry["videos"]) for entry in words)
    print(f"{len(words)} words, {total} videos -> {OUTPUT}", file=sys.stderr)


if __name__ == "__main__":
    main()
