"""Run MediaPipe Holistic over sign videos and save per-frame body, hand and face data.

    uv run python extract_landmarks.py data/videos/hello/MVI_0029.MOV [...]

Writes data/landmarks/<slug>/<video>.json next to the video's word folder.

Coordinates are MediaPipe's: x right in the image, y down, z away from the camera.
World landmarks are in metres; body ones centred between the hips, hand ones centred on the hand.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python.vision import (
    HolisticLandmarker,
    HolisticLandmarkerOptions,
    RunningMode,
)

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / "data" / "models" / "holistic_landmarker.task"
OUTPUT = ROOT / "data" / "landmarks"


def as_list(landmarks):
    """Holistic returns either a flat landmark list or a list with one list per person."""
    if not landmarks:
        return None
    first = landmarks[0]
    if isinstance(first, list):
        return first or None
    return landmarks


def xyz(landmarks) -> list[list[float]] | None:
    points = as_list(landmarks)
    if points is None:
        return None
    return [[round(p.x, 4), round(p.y, 4), round(p.z, 4)] for p in points]


def xy(landmarks) -> list[list[float]] | None:
    points = as_list(landmarks)
    if points is None:
        return None
    return [[round(p.x, 4), round(p.y, 4)] for p in points]


def visibility(landmarks) -> list[float] | None:
    points = as_list(landmarks)
    if points is None:
        return None
    return [round(getattr(p, "visibility", 1.0) or 0.0, 3) for p in points]


def blendshapes(categories) -> dict[str, float] | None:
    items = as_list(categories)
    if items is None:
        return None
    return {c.category_name: round(c.score, 3) for c in items if c.score >= 0.01}


def extract(video: Path) -> dict:
    options = HolisticLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(MODEL)),
        running_mode=RunningMode.VIDEO,
        output_face_blendshapes=True,
        min_pose_detection_confidence=0.5,
        min_hand_landmarks_confidence=0.5,
    )
    capture = cv2.VideoCapture(str(video))
    fps = capture.get(cv2.CAP_PROP_FPS) or 25.0
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    frames = []
    with HolisticLandmarker.create_from_options(options) as landmarker:
        index = 0
        while True:
            ok, bgr = capture.read()
            if not ok:
                break
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            timestamp_ms = int(round(index * 1000 / fps))
            result = landmarker.detect_for_video(image, timestamp_ms)
            frames.append(
                {
                    "t": round(index / fps, 4),
                    "pose": xyz(result.pose_world_landmarks),
                    "poseVisibility": visibility(result.pose_world_landmarks),
                    "poseImage": xy(result.pose_landmarks),
                    "leftHand": xyz(result.left_hand_world_landmarks),
                    "leftHandImage": xy(result.left_hand_landmarks),
                    "rightHand": xyz(result.right_hand_world_landmarks),
                    "rightHandImage": xy(result.right_hand_landmarks),
                    "face": blendshapes(result.face_blendshapes),
                }
            )
            index += 1
    capture.release()
    return {"fps": fps, "width": width, "height": height, "frames": frames}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("videos", nargs="+", type=Path)
    args = parser.parse_args()
    for video in args.videos:
        video = video.resolve()
        data = extract(video)
        data["source"] = {
            "dataset": "INCLUDE (Sridhar et al., 2020), CC BY 4.0, https://zenodo.org/records/4010759",
            "video": video.name,
            "word": video.parent.name,
        }
        out = OUTPUT / video.parent.name / f"{video.stem}.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(data, separators=(",", ":")))
        frames = data["frames"]
        pose = sum(f["pose"] is not None for f in frames)
        left = sum(f["leftHand"] is not None for f in frames)
        right = sum(f["rightHand"] is not None for f in frames)
        print(
            f"{video.parent.name}/{video.name}: {len(frames)} frames, pose {pose}, "
            f"left hand {left}, right hand {right} -> {out.relative_to(ROOT)}",
            file=sys.stderr,
        )


if __name__ == "__main__":
    main()
