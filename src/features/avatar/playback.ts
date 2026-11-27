import type { SignClip } from "@/features/signing/clip.ts";
import { NEUTRAL_SIGNING_POSE, REST_POSE } from "@/features/signing/clips/rest.ts";
import { buildTimeline } from "@/features/signing/timeline.ts";

import type { PlaybackRequest } from "./SignAvatar.tsx";

const TRANSITION_SECONDS = 0.3;

let nextRequestId = 0;

/** Lays signs out as one sentence (rest → signs → rest) the avatar can play. */
export function createPlaybackRequest(
  clips: ReadonlyArray<SignClip>,
  frozenAt?: number,
): PlaybackRequest {
  nextRequestId += 1;

  return {
    id: nextRequestId,
    timeline: buildTimeline(clips, REST_POSE, {
      transition: TRANSITION_SECONDS,
      via: { pose: NEUTRAL_SIGNING_POSE, minAngle: 70, durationScale: 1.6 },
    }),
    frozenAt,
  };
}
