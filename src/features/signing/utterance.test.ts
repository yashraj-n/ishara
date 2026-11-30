import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import type { SignClip } from "./clip.ts";
import { REST_POSE } from "./clips/rest.ts";
import { fingerspellClip } from "./fingerspell.ts";
import { applyNonManual } from "./non-manual.ts";
import { IDENTITY, adaptPoseForRoot, angleBetweenDegrees } from "./pose.ts";

const sign = (id: string): SignClip => ({
  id,
  gloss: id.toUpperCase(),
  duration: 1,
  interpolation: "linear",
  keyframes: [0, 0.1, 0.2, 0.5, 1].map((time) => ({ time, pose: { bones: {}, expressions: {} } })),
});

describe("fingerspellClip", () => {
  it("spells the letters in the caption and keeps only A-Z", () => {
    expect(fingerspellClip("Ravi 2").gloss).toBe("R-A-V-I");
  });

  it("gives each letter its own keyframe and a bounded duration", () => {
    const clip = fingerspellClip("RAVI");

    expect(clip.keyframes).toHaveLength(5);
    expect(clip.duration).toBeCloseTo(4 * 0.32);
    expect(fingerspellClip("A").duration).toBe(0.8);
    expect(fingerspellClip("SUBRAHMANYAMSWAMI").duration).toBe(3.2);
  });
});

/** Largest head turn in a clip, in degrees. */
function turned(clip: SignClip | undefined): number {
  return Math.max(
    ...(clip?.keyframes ?? []).map((keyframe) =>
      angleBetweenDegrees(keyframe.pose.bones.head ?? IDENTITY, IDENTITY),
    ),
  );
}

describe("applyNonManual", () => {
  it("raises the brows over every sign of a question", () => {
    const clips = applyNonManual([sign("you"), sign("name")], "question");

    for (const clip of clips) {
      for (const keyframe of clip.keyframes) {
        expect(keyframe.pose.expressions.surprised).toBeGreaterThan(0);
      }
    }
  });

  it("shakes the head on the last sign of a negation only", () => {
    const [first, last] = applyNonManual([sign("go"), sign("not")], "negation");
    expect(turned(first)).toBe(0);
    expect(turned(last)).toBeGreaterThan(5);
  });

  it("leaves plain statements unchanged", () => {
    const clips = [sign("hello")];

    expect(applyNonManual(clips, "none")).toEqual(clips);
  });
});

describe("adaptPoseForRoot", () => {
  it("leaves VRM 1.0 poses unchanged when rootRotation is identity", () => {
    expect(adaptPoseForRoot(REST_POSE, IDENTITY)).toBe(REST_POSE);
  });

  it("drops VRM 0.x rest arms downward in world space instead of raising them", () => {
    // VRM 0.x models have root rotated 180° around Y, so leftUpperArm points along -X locally.
    const vrm0Root = [0, 1, 0, 0] as const;
    const adapted = adaptPoseForRoot(REST_POSE, vrm0Root);
    const leftArm = adapted.bones.leftUpperArm;

    expect(leftArm).toBeDefined();
    const worldDir = new Vector3(-1, 0, 0)
      .applyQuaternion(new Quaternion(...(leftArm ?? IDENTITY)))
      .applyQuaternion(new Quaternion(...vrm0Root));

    expect(worldDir.y).toBeLessThan(-0.9);
  });
});
