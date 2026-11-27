import { z } from "zod";

import type { SignClip } from "../clip.ts";
import type { RestRig } from "./rig.ts";
import type { BodyPoints, LandmarkFrame } from "./solve.ts";
import { solveFrame } from "./solve.ts";

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const hand = z.array(vec3).length(21).nullable();

/** A sign as tracked 3D points per frame (see scripts/sign-data/build_clips.py). */
export const landmarkClipSchema = z.object({
  id: z.string(),
  gloss: z.string(),
  fps: z.number().positive(),
  posePoints: z.array(z.string()),
  /** Arms that take no part in the sign (often off-screen); they stay in the rest pose. */
  restArms: z.array(z.enum(["left", "right"])).default([]),
  frames: z.array(z.object({ pose: z.array(vec3), leftHand: hand, rightHand: hand })).min(2),
});

export type LandmarkClip = z.infer<typeof landmarkClipSchema>;

const BODY_POINTS = [
  "nose",
  "leftEar",
  "rightEar",
  "leftShoulder",
  "rightShoulder",
  "leftElbow",
  "rightElbow",
  "leftWrist",
  "rightWrist",
] as const satisfies ReadonlyArray<keyof BodyPoints>;

function toLandmarkFrames(clip: LandmarkClip): Array<LandmarkFrame> {
  const columns = new Map(clip.posePoints.map((name, index) => [name, index]));

  return clip.frames.map((frame) => {
    const point = (name: (typeof BODY_POINTS)[number]) => {
      const value = frame.pose[columns.get(name) ?? -1];

      if (value === undefined) {
        throw new Error(`Sign clip "${clip.id}" has no "${name}" point.`);
      }

      return value;
    };

    return {
      body: {
        nose: point("nose"),
        leftEar: point("leftEar"),
        rightEar: point("rightEar"),
        leftShoulder: point("leftShoulder"),
        rightShoulder: point("rightShoulder"),
        leftElbow: point("leftElbow"),
        rightElbow: point("rightElbow"),
        leftWrist: point("leftWrist"),
        rightWrist: point("rightWrist"),
      },
      leftHand: frame.leftHand,
      rightHand: frame.rightHand,
    };
  });
}

/** Retargets a tracked clip onto an avatar, one keyframe per video frame. */
export function toSignClip(clip: LandmarkClip, rig: RestRig): SignClip {
  const frames = toLandmarkFrames(clip);
  const neutral = frames[0];

  if (neutral === undefined) {
    throw new Error(`Sign clip "${clip.id}" has no frames.`);
  }

  return {
    id: clip.id,
    gloss: clip.gloss,
    duration: (frames.length - 1) / clip.fps,
    interpolation: "linear",
    keyframes: frames.map((frame, index) => ({
      time: index / clip.fps,
      pose: { bones: solveFrame(frame, rig, neutral, clip.restArms), expressions: {} },
    })),
  };
}
