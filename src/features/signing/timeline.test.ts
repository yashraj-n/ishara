import { describe, expect, it } from "vitest";

import type { SignClip } from "./clip.ts";
import { sampleClip } from "./clip.ts";
import type { Pose, Quat } from "./pose.ts";
import { fromEulerDegrees } from "./pose.ts";
import { armDistance, buildTimeline, sampleTimeline } from "./timeline.ts";

const rest: Pose = {
  bones: { rightUpperArm: fromEulerDegrees(0, 0, 70) },
  expressions: {},
};

const raised = fromEulerDegrees(0, 0, -20);

const wave: SignClip = {
  id: "wave",
  gloss: "WAVE",
  duration: 1,
  interpolation: "linear",
  keyframes: [
    { time: 0, pose: { bones: { rightUpperArm: raised }, expressions: { happy: 0 } } },
    {
      time: 1,
      pose: { bones: { rightUpperArm: rest.bones.rightUpperArm }, expressions: { happy: 1 } },
    },
  ],
};

function expectQuat(actual: Quat | undefined, expected: Quat | undefined) {
  expect(actual).toBeDefined();
  expect(expected).toBeDefined();

  for (const [index, value] of (expected ?? []).entries()) {
    expect(actual?.[index]).toBeCloseTo(value, 5);
  }
}

describe("sampleClip", () => {
  it("returns keyframe values at keyframe times", () => {
    expectQuat(sampleClip(wave, 0, rest).bones.rightUpperArm, raised);
    expectQuat(sampleClip(wave, 1, rest).bones.rightUpperArm, rest.bones.rightUpperArm);
  });

  it("interpolates expressions between keyframes", () => {
    expect(sampleClip(wave, 0.25, rest).expressions.happy).toBeCloseTo(0.25);
  });

  it("holds the first and last keyframe outside the clip", () => {
    expectQuat(sampleClip(wave, -1, rest).bones.rightUpperArm, raised);
    expect(sampleClip(wave, 5, rest).expressions.happy).toBe(1);
  });

  it("fills bones the keyframe leaves out from the rest pose", () => {
    const clip: SignClip = {
      ...wave,
      keyframes: [{ time: 0, pose: { bones: {}, expressions: {} } }],
    };

    expectQuat(sampleClip(clip, 0, rest).bones.rightUpperArm, rest.bones.rightUpperArm);
  });
});

describe("timeline", () => {
  const timeline = buildTimeline([wave, wave], rest, { transition: 0.25 });

  it("adds a transition before, between and after the signs", () => {
    expect(timeline.duration).toBeCloseTo(0.25 + 1 + 0.25 + 1 + 0.25);
  });

  it("starts and ends at the rest pose", () => {
    expectQuat(sampleTimeline(timeline, 0).pose.bones.rightUpperArm, rest.bones.rightUpperArm);
    expectQuat(sampleTimeline(timeline, 10).pose.bones.rightUpperArm, rest.bones.rightUpperArm);
    expect(sampleTimeline(timeline, 10).gloss).toBeNull();
  });

  it("reports the gloss only while a sign is playing", () => {
    expect(sampleTimeline(timeline, 0.1).gloss).toBeNull();
    expect(sampleTimeline(timeline, 0.5).gloss).toBe("WAVE");
    expect(sampleTimeline(timeline, 1.3).gloss).toBeNull();
  });

  it("plays the clip pose during the clip segment", () => {
    expectQuat(sampleTimeline(timeline, 0.25).pose.bones.rightUpperArm, raised);
  });

  it("is an empty rest timeline when there are no signs", () => {
    const empty = buildTimeline([], rest, { transition: 0.25 });

    expect(empty.duration).toBe(0);
    expect(sampleTimeline(empty, 0).gloss).toBeNull();
  });
});

describe("waypoint between distant signs", () => {
  const neutral: Pose = {
    bones: { rightUpperArm: fromEulerDegrees(0, 0, 30) },
    expressions: {},
  };
  const via = { pose: neutral, minAngle: 45, durationScale: 2 };

  it("measures how far apart two arm poses are", () => {
    expect(armDistance(rest, rest, rest)).toBeCloseTo(0);
    expect(
      armDistance(rest, { bones: { rightUpperArm: raised }, expressions: {} }, rest),
    ).toBeCloseTo(90);
  });

  it("routes through the waypoint when consecutive signs are far apart", () => {
    // `wave` ends at rest and starts raised (90° apart), so the second transition uses the waypoint.
    const timeline = buildTimeline([wave, wave], rest, { transition: 0.25, via });

    expect(timeline.duration).toBeCloseTo(0.25 + 1 + 0.5 + 1 + 0.25);

    const halfway = sampleTimeline(timeline, 0.25 + 1 + 0.25);

    expectQuat(halfway.pose.bones.rightUpperArm, neutral.bones.rightUpperArm);
  });

  it("does not use the waypoint from or to the rest pose", () => {
    const timeline = buildTimeline([wave], rest, { transition: 0.25, via });

    expect(timeline.duration).toBeCloseTo(0.25 + 1 + 0.25);
  });

  it("skips the waypoint when signs are close", () => {
    const timeline = buildTimeline([wave, wave], rest, {
      transition: 0.25,
      via: { ...via, minAngle: 120 },
    });

    expect(timeline.duration).toBeCloseTo(0.25 + 1 + 0.25 + 1 + 0.25);
  });
});
