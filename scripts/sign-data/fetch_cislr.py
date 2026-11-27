"""Download the CISLR dataset (ISLRTC dictionary videos) into data/cislr/.

    HF_TOKEN=hf_... python3 fetch_cislr.py      # or put HF_TOKEN in the repo's .env

CISLR is gated: accept its terms at https://huggingface.co/datasets/Exploration-Lab/CISLR
first. A fine-grained token needs "read access to public gated repos". About 1.2 GB.
"""

from __future__ import annotations

import os
import shutil
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "cislr"
BASE = "https://huggingface.co/datasets/Exploration-Lab/CISLR/resolve/main"
FILES = {
    "dataset.csv": "dataset.csv",
    "videos.zip": "CISLR_v1.5-a_videos/CISLR_v1.5-a_videos.zip",
}


def token() -> str:
    if os.environ.get("HF_TOKEN"):
        return os.environ["HF_TOKEN"]
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if line.startswith("HF_TOKEN="):
                return line.split("=", 1)[1].strip()
    sys.exit("Set HF_TOKEN (environment or .env) to a Hugging Face token with CISLR access.")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    headers = {"Authorization": f"Bearer {token()}", "User-Agent": "isl-avatar-sign-data/0.1"}
    for name, path in FILES.items():
        target = OUT / name
        if target.exists():
            print(f"{name}: already downloaded")
            continue
        partial = target.with_suffix(target.suffix + ".part")
        request = urllib.request.Request(f"{BASE}/{path}", headers=headers)
        with urllib.request.urlopen(request, timeout=120) as response, partial.open("wb") as out:
            shutil.copyfileobj(response, out, length=1024 * 1024)
        partial.rename(target)
        print(f"{name}: {target.stat().st_size // (1024 * 1024)} MB")


if __name__ == "__main__":
    main()
