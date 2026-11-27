import type { Pose } from "./pose.ts";
import { blendPoses, smoothstep } from "./pose.ts";

export interface SignKeyframe {
  /** Seconds from the start of the clip. */
  readonly time: number;
  readonly pose: Pose;
}

/**
 * One sign as a list of keyframes. Bones a keyframe leaves out are held at the rest pose.
 * Hand-authored clips use `smooth` so sparse keys ease in and out; clips extracted from
 * video are dense and use `linear`.
 */
export interface SignClip {
  readonly id: string;
  /** What the caption shows while the sign plays, e.g. "HELLO". */
  readonly gloss: string;
  readonly duration: number;
  readonly interpolation: "linear" | "smooth";
  readonly keyframes: ReadonlyArray<SignKeyframe>;
}

export function sampleClip(clip: SignClip, time: number, rest: Pose): Pose {
  const { keyframes } = clip;
  const first = keyframes[0];
  const last = keyframes.at(-1);

  if (first === undefined || last === undefined) {
    return rest;
  }

  if (time <= first.time) {
    return blendPoses(first.pose, first.pose, 0, rest);
  }

  if (time >= last.time) {
    return blendPoses(last.pose, last.pose, 0, rest);
  }

  const nextIndex = keyframes.findIndex((keyframe) => keyframe.time > time);
  const next = keyframes[nextIndex];
  const previous = keyframes[nextIndex - 1];

  if (next === undefined || previous === undefined) {
    return rest;
  }

  const linear = (time - previous.time) / (next.time - previous.time);
  const alpha = clip.interpolation === "smooth" ? smoothstep(linear) : linear;

  return blendPoses(previous.pose, next.pose, alpha, rest);
}
