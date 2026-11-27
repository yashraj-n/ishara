"""Turn raw MediaPipe landmark files into compact, avatar-independent sign clips.

    uv run python build_clips.py hello=data/landmarks/hello/MVI_0029.json [...] [--gloss hello=HELLO]

For each clip: trim the idle lead-in and lead-out, fill short hand-tracking gaps, smooth jitter,
convert to avatar space (x = signer's left, y = up, z = toward the viewer) and keep only the
points the retargeting needs. Output: public/signs/<id>.json, plus public/signs/index.json.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "signs"

# MediaPipe pose indices we keep, in this order.
POSE_POINTS = {
    "nose": 0,
    "leftEar": 7,
    "rightEar": 8,
    "leftShoulder": 11,
    "rightShoulder": 12,
    "leftElbow": 13,
    "rightElbow": 14,
    "leftWrist": 15,
    "rightWrist": 16,
    "leftHip": 23,
    "rightHip": 24,
}
TO_AVATAR = np.array([1.0, -1.0, -1.0])
SMOOTH_SIGMA_FRAMES = 1.0
MAX_GAP_FRAMES = 8


def gaussian_smooth(series: np.ndarray, sigma: float) -> np.ndarray:
    """Smooth along time (axis 0) with edge padding, so ends are not pulled toward zero."""
    radius = max(1, int(round(3 * sigma)))
    kernel = np.exp(-0.5 * (np.arange(-radius, radius + 1) / sigma) ** 2)
    kernel /= kernel.sum()
    padded = np.concatenate([np.repeat(series[:1], radius, 0), series, np.repeat(series[-1:], radius, 0)])
    flat = padded.reshape(len(padded), -1)
    out = np.stack([np.convolve(flat[:, i], kernel, mode="valid") for i in range(flat.shape[1])], 1)
    return out.reshape(series.shape)


def fill_gaps(frames: list[list | None]) -> np.ndarray | None:
    """Linearly interpolate missing hand frames; hold the nearest value at the ends.

    Returns None if the hand was never seen. Gaps longer than MAX_GAP_FRAMES are still
    filled (holding is better than snapping to rest mid-sign) but count against quality.
    """
    present = [i for i, f in enumerate(frames) if f is not None]
    if not present:
        return None
    shape = np.asarray(frames[present[0]]).shape
    out = np.zeros((len(frames), *shape))
    for i in range(len(frames)):
        if frames[i] is not None:
            out[i] = frames[i]
            continue
        before = [p for p in present if p < i]
        after = [p for p in present if p > i]
        if before and after:
            a, b = before[-1], after[0]
            w = (i - a) / (b - a)
            out[i] = (1 - w) * np.asarray(frames[a]) + w * np.asarray(frames[b])
        else:
            out[i] = frames[(before or after)[-1 if before else 0]]
    return out


def active_range(pose: np.ndarray) -> tuple[int, int]:
    """Frames where a wrist is clearly raised above where it started (the signing part)."""
    wrists = pose[:, [POSE_POINTS_INDEX["leftWrist"], POSE_POINTS_INDEX["rightWrist"]], 1]
    rest = np.median(wrists[:3], axis=0)
    rise = (wrists - rest).max(axis=1)
    threshold = 0.3 * rise.max()
    active = np.nonzero(rise > threshold)[0]
    if len(active) == 0:
        return 0, len(pose) - 1
    start = max(0, int(active[0]) - 1)
    end = min(len(pose) - 1, int(active[-1]) + 1)
    return start, end


POSE_POINTS_INDEX = {name: i for i, name in enumerate(POSE_POINTS)}


def build(clip_id: str, gloss: str, landmark_file: Path) -> dict:
    raw = json.loads(landmark_file.read_text())
    frames = [f for f in raw["frames"] if f["pose"] is not None]
    pose = np.array([[f["pose"][i] for i in POSE_POINTS.values()] for f in frames]) * TO_AVATAR
    start, end = active_range(pose)

    hands = {}
    missing = {}
    for side in ("left", "right"):
        series = [f[f"{side}Hand"] for f in frames]
        missing[side] = sum(s is None for s in series[start : end + 1])
        filled = fill_gaps(series)
        hands[side] = None if filled is None else gaussian_smooth(filled[start : end + 1] * TO_AVATAR, SMOOTH_SIGMA_FRAMES)

    pose = gaussian_smooth(pose[start : end + 1], SMOOTH_SIGMA_FRAMES)
    count = end - start + 1

    # Only hands that take part in the sign count toward the tracking-gap score.
    rest_height = {
        side: pose[0, POSE_POINTS_INDEX[f"{side}Wrist"], 1] for side in ("left", "right")
    }
    moving = [
        side
        for side in ("left", "right")
        if (pose[:, POSE_POINTS_INDEX[f"{side}Wrist"], 1] - rest_height[side]).max() > 0.1
        or pose[:, POSE_POINTS_INDEX[f"{side}Wrist"], 1].max() > pose[0, POSE_POINTS_INDEX[f"{side}Shoulder"], 1] - 0.35
    ] or ["right"]
    gap_fraction = sum(missing[side] for side in moving) / (count * len(moving))

    def rounded(array: np.ndarray | None, i: int):
        if array is None:
            return None
        return np.round(array[i], 3).tolist()

    return {
        "id": clip_id,
        "gloss": gloss,
        "fps": raw["fps"],
        "source": {**raw["source"], "frames": [start, end]},
        "posePoints": list(POSE_POINTS),
        "quality": {
            "frames": count,
            "movingHands": moving,
            "leftHandMissing": missing["left"],
            "rightHandMissing": missing["right"],
            "handGapFraction": round(gap_fraction, 3),
        },
        "frames": [
            {"pose": rounded(pose, i), "leftHand": rounded(hands["left"], i), "rightHand": rounded(hands["right"], i)}
            for i in range(count)
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("clips", nargs="+", help="id=path/to/landmarks.json")
    parser.add_argument("--gloss", action="append", default=[], help="id=GLOSS (default: id uppercased)")
    parser.add_argument("--english", action="append", default=[], help="id=word|other phrase")
    args = parser.parse_args()
    glosses = dict(item.split("=", 1) for item in args.gloss)
    english = {k: v.split("|") for k, v in (item.split("=", 1) for item in args.english)}

    OUT.mkdir(parents=True, exist_ok=True)
    index_path = OUT / "index.json"
    index = {entry["id"]: entry for entry in json.loads(index_path.read_text())} if index_path.exists() else {}
    for item in args.clips:
        clip_id, path = item.split("=", 1)
        gloss = glosses.get(clip_id, clip_id.replace("-", " ").upper())
        clip = build(clip_id, gloss, (ROOT / path) if not Path(path).is_absolute() else Path(path))
        (OUT / f"{clip_id}.json").write_text(json.dumps(clip, separators=(",", ":")))
        index[clip_id] = {
            "id": clip_id,
            "gloss": gloss,
            "english": english.get(clip_id, index.get(clip_id, {}).get("english", [clip_id.replace("-", " ")])),
            "duration": round(clip["quality"]["frames"] / clip["fps"], 2),
        }
        q = clip["quality"]
        print(f"{clip_id}: {q['frames']} frames, hand gaps L{q['leftHandMissing']} R{q['rightHandMissing']}")
    index_path.write_text(json.dumps(sorted(index.values(), key=lambda e: e["id"]), indent=1))


if __name__ == "__main__":
    main()
