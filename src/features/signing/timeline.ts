import type { SignClip } from "./clip.ts";
import { sampleClip } from "./clip.ts";
import type { Pose } from "./pose.ts";
import { IDENTITY, angleBetweenDegrees, blendPoses, smoothstep } from "./pose.ts";

type Segment =
  | {
      readonly kind: "transition";
      readonly start: number;
      readonly duration: number;
      readonly from: Pose;
      readonly to: Pose;
      /** Passed through halfway, so the hands take a safe route instead of crossing the face. */
      readonly via?: Pose;
    }
  | {
      readonly kind: "clip";
      readonly start: number;
      readonly duration: number;
      readonly clip: SignClip;
    };

/** A sentence of signs laid out in time: rest → sign → sign → … → rest. */
export interface Timeline {
  readonly segments: ReadonlyArray<Segment>;
  readonly duration: number;
  readonly rest: Pose;
}

export interface TimelineFrame {
  readonly pose: Pose;
  /** Gloss of the sign being performed, or null while resting or moving between signs. */
  readonly gloss: string | null;
}

export interface TimelineOptions {
  /** Seconds spent moving from one pose to the next. */
  readonly transition: number;
  /**
   * Between two signs whose arm poses differ by more than `minAngle` degrees, move through
   * this pose (hands in front of the chest). Transitions through it take `durationScale`
   * times longer.
   */
  readonly via?: { readonly pose: Pose; readonly minAngle: number; readonly durationScale: number };
}

const ARM_BONES = [
  "leftUpperArm",
  "leftLowerArm",
  "leftHand",
  "rightUpperArm",
  "rightLowerArm",
  "rightHand",
] as const;

/** Largest rotation difference across the arm bones, in degrees. */
export function armDistance(a: Pose, b: Pose, rest: Pose): number {
  let largest = 0;

  for (const bone of ARM_BONES) {
    const from = a.bones[bone] ?? rest.bones[bone] ?? IDENTITY;
    const to = b.bones[bone] ?? rest.bones[bone] ?? IDENTITY;

    largest = Math.max(largest, angleBetweenDegrees(from, to));
  }

  return largest;
}

export function buildTimeline(
  clips: ReadonlyArray<SignClip>,
  rest: Pose,
  options: TimelineOptions,
): Timeline {
  const segments: Array<Segment> = [];
  let cursor = 0;
  let previousEnd = rest;

  for (const [index, clip] of clips.entries()) {
    const start = sampleClip(clip, 0, rest);
    const { via } = options;
    const useVia =
      via !== undefined && index > 0 && armDistance(previousEnd, start, rest) > via.minAngle;
    const duration = useVia ? options.transition * via.durationScale : options.transition;

    segments.push({
      kind: "transition",
      start: cursor,
      duration,
      from: previousEnd,
      to: start,
      via: useVia ? via.pose : undefined,
    });
    cursor += duration;

    segments.push({ kind: "clip", start: cursor, duration: clip.duration, clip });
    cursor += clip.duration;
    previousEnd = sampleClip(clip, clip.duration, rest);
  }

  if (clips.length > 0) {
    segments.push({
      kind: "transition",
      start: cursor,
      duration: options.transition,
      from: previousEnd,
      to: rest,
    });
    cursor += options.transition;
  }

  return { segments, duration: cursor, rest };
}

export function sampleTimeline(timeline: Timeline, time: number): TimelineFrame {
  const segment = timeline.segments.find(
    (candidate) => time >= candidate.start && time < candidate.start + candidate.duration,
  );

  if (segment === undefined) {
    return { pose: timeline.rest, gloss: null };
  }

  const local = time - segment.start;

  if (segment.kind === "clip") {
    return { pose: sampleClip(segment.clip, local, timeline.rest), gloss: segment.clip.gloss };
  }

  const alpha = segment.duration > 0 ? smoothstep(local / segment.duration) : 1;

  if (segment.via === undefined) {
    return { pose: blendPoses(segment.from, segment.to, alpha, timeline.rest), gloss: null };
  }

  const pose =
    alpha < 0.5
      ? blendPoses(segment.from, segment.via, alpha * 2, timeline.rest)
      : blendPoses(segment.via, segment.to, (alpha - 0.5) * 2, timeline.rest);

  return { pose, gloss: null };
}
