import type { SignClip } from "@/features/signing/clip.ts";
import { NEUTRAL_SIGNING_POSE, REST_POSE } from "@/features/signing/clips/rest.ts";
import type { Quat } from "@/features/signing/pose.ts";
import { IDENTITY, adaptPoseForRoot } from "@/features/signing/pose.ts";
import { buildTimeline } from "@/features/signing/timeline.ts";

import type { PlaybackRequest } from "./SignAvatar.tsx";

const TRANSITION_SECONDS = 0.3;

let nextRequestId = 0;

/** Lays signs out as one sentence (rest → signs → rest) the avatar can play. */
export function createPlaybackRequest(
  clips: ReadonlyArray<SignClip>,
  frozenAt?: number,
  rootRotation: Quat = IDENTITY,
): PlaybackRequest {
  nextRequestId += 1;

  return {
    id: nextRequestId,
    timeline: buildTimeline(clips, adaptPoseForRoot(REST_POSE, rootRotation), {
      transition: TRANSITION_SECONDS,
      via: {
        pose: adaptPoseForRoot(NEUTRAL_SIGNING_POSE, rootRotation),
        minAngle: 70,
        durationScale: 1.6,
      },
    }),
    frozenAt,
  };
}
