"""Build sign clips for every word in vocabulary.json, picking the best of several takes.

    uv run python make_signs.py [--takes 3] [--only hello,doctor] [--force] [--jobs 6]
    uv run python make_signs.py --index-only      # just rewrite public/signs/index.json

For each word: fetch a few takes, extract landmarks, score each take by how much hand
tracking it lost while signing, keep the best as public/signs/<id>.json, and delete the
fetched videos. Rewrites public/signs/index.json.

Words come from INCLUDE (default; read remotely from Zenodo) or, with "source": "cislr",
from CISLR (ISLRTC dictionary videos). CISLR is gated on Hugging Face: download
CISLR_v1.5-a_videos.zip and dataset.csv into data/cislr/ first (see README.md).
"""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
import threading
import time
import zipfile
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path

from build_clips import OUT, build
from extract_landmarks import OUTPUT as LANDMARKS
from extract_landmarks import extract
from fetch_videos import FILE_URL, INDEX, VIDEOS
from remote_zip import read_member

HERE = Path(__file__).resolve().parent
VOCABULARY = HERE / "vocabulary.json"
# Zenodo throttles each connection (~0.5 MB/s), so several downloads run at once.
DOWNLOAD_WORKERS = 6

CISLR_DIR = HERE.parents[1] / "data" / "cislr"
CISLR_VIDEO_DIR = "CISLR_v1.5-a_videos"
DATASETS = {
    "include": "INCLUDE (Sridhar et al., 2020), CC BY 4.0, https://zenodo.org/records/4010759",
    "cislr": "CISLR (Joshi et al., 2022), AFL-3.0, https://huggingface.co/datasets/Exploration-Lab/CISLR",
}

_cislr_zip: zipfile.ZipFile | None = None
_cislr_lock = threading.Lock()


def cislr_index() -> dict[str, list[str]]:
    """CISLR gloss (lowercase) -> video ids."""
    path = CISLR_DIR / "dataset.csv"
    if not path.exists():
        return {}
    index: dict[str, list[str]] = {}
    with path.open() as handle:
        for row in csv.DictReader(handle):
            index.setdefault(row["gloss"].strip().lower(), []).append(row["uid"])
    return index


def read_cislr_video(uid: str) -> bytes:
    global _cislr_zip
    with _cislr_lock:  # ZipFile reads are not thread-safe
        if _cislr_zip is None:
            _cislr_zip = zipfile.ZipFile(CISLR_DIR / "videos.zip")
        return _cislr_zip.read(f"{CISLR_VIDEO_DIR}/{uid}.mp4")


def spread(items: list, count: int) -> list:
    """Pick `count` items spread evenly through the list (INCLUDE groups takes by signer)."""
    if len(items) <= count:
        return items
    step = len(items) / count
    return [items[int(i * step)] for i in range(count)]


def candidates(entry: dict, include: dict, cislr: dict, takes: int) -> list[dict]:
    if entry.get("source") == "cislr":
        uids = cislr.get(entry["word"].lower(), [])
        if not uids:
            print(f"! {entry['id']}: '{entry['word']}' is not in CISLR", file=sys.stderr)
        return [{"dataset": "cislr", "path": f"{CISLR_VIDEO_DIR}/{uid}.mp4", "uid": uid} for uid in uids[:takes]]
    source = include.get(entry["word"].lower())
    if source is None:
        print(f"! {entry['id']}: '{entry['word']}' is not in INCLUDE", file=sys.stderr)
        return []
    videos = [v for v in source["videos"] if "/extra/" not in v["path"].lower()]
    return [{**video, "dataset": "include"} for video in spread(videos, takes)]


def video_path(entry: dict, video: dict) -> Path:
    return VIDEOS / entry["id"] / Path(video["path"]).name


def download(entry: dict, video: dict) -> Path:
    path = video_path(entry, video)
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        if video["dataset"] == "cislr":
            data = read_cislr_video(video["uid"])
        else:
            data = read_member(FILE_URL.format(name=video["archive"]), video["path"])
        partial = path.with_suffix(".part")
        partial.write_bytes(data)
        partial.rename(path)
    return path


def process(entry: dict, takes: list[tuple[dict, Future]]) -> dict | None:
    best = None
    for video, pending in takes:
        path = video_path(entry, video)
        try:
            pending.result()
            data = extract(path)
            data["source"] = {
                "dataset": DATASETS[video["dataset"]],
                "video": video["path"],
                "word": entry["word"],
            }
            landmark_file = LANDMARKS / entry["id"] / f"{path.stem}.json"
            landmark_file.parent.mkdir(parents=True, exist_ok=True)
            landmark_file.write_text(json.dumps(data, separators=(",", ":")))
            clip = build(entry["id"], entry["gloss"], landmark_file)
        except Exception as error:  # one bad take should not stop the batch
            print(f"  {entry['id']}: {path.name} failed: {error}", file=sys.stderr)
            continue
        finally:
            path.unlink(missing_ok=True)
        score = clip["quality"]["handGapFraction"]
        print(f"  {entry['id']}: {path.name} gaps {score:.2f} frames {clip['quality']['frames']}", file=sys.stderr)
        if best is None or score < best["quality"]["handGapFraction"]:
            best = clip
    return best


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--takes", type=int, default=3)
    parser.add_argument("--only", default="", help="Comma-separated ids")
    parser.add_argument("--force", action="store_true", help="Rebuild signs that already exist")
    parser.add_argument(
        "--jobs",
        type=int,
        default=1,
        help="Parallel worker processes (each ~1.2 CPU cores and ~600 MB). Keep other heavy apps, "
        "like a headless browser rendering 3D, closed while building.",
    )
    parser.add_argument("--index-only", action="store_true", help="Only rewrite index.json")
    parser.add_argument("--no-index", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()

    vocabulary = json.loads(VOCABULARY.read_text())
    only = {i for i in args.only.split(",") if i}
    OUT.mkdir(parents=True, exist_ok=True)
    todo = [
        entry
        for entry in vocabulary
        if not args.index_only
        and (not only or entry["id"] in only)
        and (args.force or not (OUT / f"{entry['id']}.json").exists())
    ]

    if args.jobs > 1 and len(todo) > 1:
        run_in_parallel(todo, args)
    elif todo:
        build_signs(todo, args.takes)

    if not args.no_index:
        write_index(vocabulary)


def run_in_parallel(todo: list[dict], args: argparse.Namespace) -> None:
    """Split the words across worker processes; the parent writes the index once at the end."""
    jobs = min(args.jobs, len(todo))
    workers = []
    for job in range(jobs):
        ids = ",".join(entry["id"] for entry in todo[job::jobs])
        command = [sys.executable, __file__, "--takes", str(args.takes), "--only", ids, "--no-index"]
        if args.force:
            command.append("--force")
        workers.append(subprocess.Popen(command, stdin=subprocess.DEVNULL))
    failed = sum(worker.wait() != 0 for worker in workers)
    if failed:
        print(f"! {failed} of {jobs} workers failed; rerun to retry the missing signs", file=sys.stderr)


def build_signs(todo: list[dict], takes: int) -> None:
    include = {e["word"].lower(): e for e in json.loads(INDEX.read_text())} if INDEX.exists() else {}
    cislr = cislr_index()
    pool = ThreadPoolExecutor(DOWNLOAD_WORKERS)
    # Queue every download up front; extraction consumes them in vocabulary order.
    downloads = {
        entry["id"]: [(video, pool.submit(download, entry, video)) for video in candidates(entry, include, cislr, takes)]
        for entry in todo
    }

    for number, entry in enumerate(todo, start=1):
        out = OUT / f"{entry['id']}.json"
        started = time.time()
        print(f"[{number}/{len(todo)}] {entry['id']}", file=sys.stderr)
        clip = process(entry, downloads[entry["id"]])
        if clip is None:
            continue
        out.write_text(json.dumps(clip, separators=(",", ":")))
        print(
            f"  -> kept {clip['source']['video']} (gaps {clip['quality']['handGapFraction']:.2f}) "
            f"in {time.time() - started:.0f}s",
            file=sys.stderr,
        )

    pool.shutdown()


def write_index(vocabulary: list[dict]) -> None:
    """The index lists every vocabulary sign that has a clip, in vocabulary order."""
    index = []
    for entry in vocabulary:
        out = OUT / f"{entry['id']}.json"
        if not out.exists():
            continue
        clip = json.loads(out.read_text())
        index.append(
            {
                "id": entry["id"],
                "gloss": entry["gloss"],
                "english": entry["english"],
                "duration": round(clip["quality"]["frames"] / clip["fps"], 2),
                "quality": clip["quality"].get("handGapFraction"),
            }
        )
    (OUT / "index.json").write_text(json.dumps(index, indent=1))
    print(f"index: {len(index)} signs", file=sys.stderr)


if __name__ == "__main__":
    main()
