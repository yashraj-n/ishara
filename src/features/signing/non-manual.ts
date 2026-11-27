import type { SignClip } from "./clip.ts";
import type { Quat } from "./pose.ts";
import { IDENTITY, combine, fromEulerDegrees } from "./pose.ts";

export type NonManual = "question" | "negation" | "none";

/** Raised eyebrows held over a whole question. */
const QUESTION_BROWS = 0.35;
const SHAKE_DEGREES = 14;
const SHAKES_PER_SECOND = 2.5;

function withHeadShake(clip: SignClip): SignClip {
  return {
    ...clip,
    keyframes: clip.keyframes.map((keyframe) => {
      const yaw = SHAKE_DEGREES * Math.sin(2 * Math.PI * SHAKES_PER_SECOND * keyframe.time);
      const head: Quat = combine(fromEulerDegrees(0, yaw, 0), keyframe.pose.bones.head ?? IDENTITY);

      return { ...keyframe, pose: { ...keyframe.pose, bones: { ...keyframe.pose.bones, head } } };
    }),
  };
}

function withBrows(clip: SignClip): SignClip {
  return {
    ...clip,
    keyframes: clip.keyframes.map((keyframe) => ({
      ...keyframe,
      pose: {
        ...keyframe.pose,
        expressions: { ...keyframe.pose.expressions, surprised: QUESTION_BROWS },
      },
    })),
  };
}

/**
 * Adds ISL facial grammar: raised brows across a question, a head shake on the last sign of a
 * negative statement (where the negation sits in ISL order).
 */
export function applyNonManual(
  clips: ReadonlyArray<SignClip>,
  nonManual: NonManual,
): Array<SignClip> {
  if (nonManual === "question") {
    return clips.map((clip) => withBrows(clip));
  }

  if (nonManual === "negation") {
    return clips.map((clip, index) => (index === clips.length - 1 ? withHeadShake(clip) : clip));
  }

  return [...clips];
}
