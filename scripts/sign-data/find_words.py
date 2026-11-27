"""Check where words can be signed from before adding them to vocabulary.json.

    python3 find_words.py doctor wheelchair "blood pressure" pharmacy

For each word: whether the library already covers it (as a sign id or an English phrase of
another sign), and which datasets have a video for it (INCLUDE needs data/include-index.json,
CISLR needs data/cislr/dataset.csv; see README.md).
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def main() -> None:
    words = [w.strip().lower() for w in sys.argv[1:] if w.strip()]
    if not words:
        sys.exit(__doc__)

    vocabulary = json.loads((HERE / "vocabulary.json").read_text())
    by_id = {e["id"]: e for e in vocabulary}
    by_phrase = {phrase: e["id"] for e in vocabulary for phrase in e["english"]}

    include_path = ROOT / "data" / "include-index.json"
    include = (
        {e["word"].lower(): len(e["videos"]) for e in json.loads(include_path.read_text())}
        if include_path.exists()
        else None
    )
    cislr_path = ROOT / "data" / "cislr" / "dataset.csv"
    cislr: dict[str, int] | None = None
    if cislr_path.exists():
        cislr = {}
        with cislr_path.open() as handle:
            for row in csv.DictReader(handle):
                gloss = row["gloss"].strip().lower()
                cislr[gloss] = cislr.get(gloss, 0) + 1

    for word in words:
        if word in by_id:
            status = f"already a sign ({by_id[word]['gloss']})"
        elif word in by_phrase:
            status = f"already covered by {by_phrase[word]}"
        else:
            sources = []
            if cislr is not None and word in cislr:
                sources.append(f"cislr ({cislr[word]} videos)")
            if include is not None and word in include:
                sources.append(f"include ({include[word]} videos)")
            status = "available: " + ", ".join(sources) if sources else "no video in any dataset"
        print(f"{word:24} {status}")

    if include is None:
        print("\n(INCLUDE index missing: run python3 include_index.py)")
    if cislr is None:
        print("(CISLR missing: run python3 fetch_cislr.py with HF_TOKEN set)")


if __name__ == "__main__":
    main()
