# Sign data pipeline

Turns ISL dictionary videos into avatar-independent sign clips in `public/signs/`.

Source videos: [INCLUDE](https://zenodo.org/records/4010759) (Sridhar et al., 2020, CC BY 4.0).
Archives are read remotely with HTTP range requests, so only the needed videos are downloaded.

```sh
cd scripts/sign-data
uv sync --python 3.12                     # MediaPipe needs Python 3.12
mkdir -p ../../data/models && curl -L -o ../../data/models/holistic_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task

python3 include_index.py                  # data/include-index.json: every word and video
python3 fetch_videos.py "Hello" --per-word 2
uv run python extract_landmarks.py ../../data/videos/hello/*.MOV
uv run python build_clips.py hello=data/landmarks/hello/MVI_0029.json --english "hello=hello|hi"
```

Clips store tracked 3D points (avatar space: x = signer's left, y = up, z = toward the viewer),
not joint rotations. The browser retargets them onto whichever avatar is loaded
(`src/features/signing/retarget/`).

Wrap heavy runs in resource caps, e.g. `timeout 900 systemd-run --user --scope -q -p MemoryMax=3G ...`.
