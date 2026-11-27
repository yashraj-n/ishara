import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import type { BoneRotations, Quat } from "../pose.ts";
import { IDENTITY, angleBetweenDegrees } from "../pose.ts";
import type { RestRig, Vec3 } from "./rig.ts";
import type { BodyPoints, LandmarkFrame } from "./solve.ts";
import { solveFrame } from "./solve.ts";

const SQRT_HALF = Math.SQRT1_2;

/** T-pose skeleton facing +Z: left arm along +X, right arm along -X, thumbs angled forward. */
const rig: RestRig = {
  rootRotation: IDENTITY,
  forward: [0, 0, 1],
  directions: {
    leftUpperArm: [1, 0, 0],
    leftLowerArm: [1, 0, 0],
    rightUpperArm: [-1, 0, 0],
    rightLowerArm: [-1, 0, 0],
    leftIndexProximal: [1, 0, 0],
    leftIndexIntermediate: [1, 0, 0],
    leftIndexDistal: [1, 0, 0],
    leftThumbMetacarpal: [SQRT_HALF, 0, SQRT_HALF],
  },
  hands: {
    left: { forward: [1, 0, 0], across: [0, 0, 1] },
    right: { forward: [-1, 0, 0], across: [0, 0, 1] },
  },
};

const head = { nose: [0, 1.6, 0.1], leftEar: [0.08, 1.62, 0], rightEar: [-0.08, 1.62, 0] } as const;

function body(overrides: Partial<BodyPoints> = {}): BodyPoints {
  return {
    ...head,
    leftShoulder: [0.2, 1.4, 0],
    rightShoulder: [-0.2, 1.4, 0],
    leftElbow: [0.5, 1.4, 0],
    rightElbow: [-0.5, 1.4, 0],
    leftWrist: [0.8, 1.4, 0],
    rightWrist: [-0.8, 1.4, 0],
    ...overrides,
  };
}

/** A flat left hand at `wrist`, fingers along `forward`, index side toward `across`. */
function flatHand(wrist: Vec3, forward: Vector3, across: Vector3): Array<Vec3> {
  const at = (along: number, side: number): Vec3 => {
    const p = new Vector3(...wrist).addScaledVector(forward, along).addScaledVector(across, side);

    return [p.x, p.y, p.z];
  };
  const fingerSide = [0.03, 0.02, 0, -0.02, -0.03];

  return [
    at(0, 0),
    ...[1, 2, 3, 4].map((i) => at(0.02 * i, 0.04 + 0.01 * i)),
    ...[1, 2, 3, 4].flatMap((finger) =>
      [0.1, 0.13, 0.15, 0.17].map((along) => at(along, fingerSide[finger] ?? 0)),
    ),
  ];
}

function frame(overrides: Partial<LandmarkFrame> = {}): LandmarkFrame {
  return { body: body(), leftHand: null, rightHand: null, ...overrides };
}

/** World rotation of a bone chain, from root to the last bone listed. */
function worldOf(bones: BoneRotations, chain: ReadonlyArray<keyof BoneRotations>): Quaternion {
  const world = new Quaternion();

  for (const name of chain) {
    world.multiply(new Quaternion(...(bones[name] ?? IDENTITY)));
  }

  return world;
}

function expectParallel(actual: Vector3, expected: Vector3) {
  expect(actual.clone().normalize().angleTo(expected.clone().normalize())).toBeLessThan(0.01);
}

function quatAngle(q: Quat | undefined): number {
  return angleBetweenDegrees(q ?? IDENTITY, IDENTITY);
}

describe("solveFrame", () => {
  it("leaves a T-pose at rest", () => {
    const tPose = frame({
      leftHand: flatHand([0.8, 1.4, 0], new Vector3(1, 0, 0), new Vector3(0, 0, 1)),
    });
    const bones = solveFrame(tPose, rig, tPose);

    for (const name of [
      "leftUpperArm",
      "leftLowerArm",
      "rightUpperArm",
      "leftHand",
      "head",
    ] as const) {
      expect(quatAngle(bones[name]), name).toBeLessThan(1);
    }
  });

  it("points the arm bones along the tracked arm", () => {
    const shoulder = new Vector3(0.2, 1.4, 0);
    const elbow = new Vector3(0.28, 1.15, 0.1);
    const wrist = new Vector3(0.25, 1.3, 0.32);
    const bent = frame({
      body: body({
        leftElbow: [elbow.x, elbow.y, elbow.z],
        leftWrist: [wrist.x, wrist.y, wrist.z],
      }),
    });
    const bones = solveFrame(bent, rig, bent);
    const upperWorld = worldOf(bones, ["leftUpperArm"]);
    const lowerWorld = worldOf(bones, ["leftUpperArm", "leftLowerArm"]);

    expectParallel(new Vector3(1, 0, 0).applyQuaternion(upperWorld), elbow.clone().sub(shoulder));
    expectParallel(new Vector3(1, 0, 0).applyQuaternion(lowerWorld), wrist.clone().sub(elbow));
  });

  it("bends the elbow only around its natural hinge axis", () => {
    const bent = frame({
      body: body({ leftElbow: [0.3, 1.15, 0.05], leftWrist: [0.2, 1.3, 0.3] }),
    });
    const lower = new Quaternion(...(solveFrame(bent, rig, bent).leftLowerArm ?? IDENTITY));
    const axis = new Vector3(lower.x, lower.y, lower.z).normalize();
    // Rest hinge axis for the left arm: (+X) × forward(+Z) = -Y.
    expect(Math.abs(axis.dot(new Vector3(0, -1, 0)))).toBeGreaterThan(0.99);
  });

  it("orients the hand to match the palm", () => {
    const forward = new Vector3(0.2, 0.9, 0.4).normalize();
    const across = new Vector3(0, -0.4, 0.9).addScaledVector(forward, -0.1).normalize();
    const wrist: Vec3 = [0.3, 1.5, 0.3];
    const signing = frame({
      body: body({ leftElbow: [0.35, 1.2, 0.1], leftWrist: wrist }),
      leftHand: flatHand(wrist, forward, across),
    });
    const bones = solveFrame(signing, rig, signing);
    const handWorld = worldOf(bones, ["leftUpperArm", "leftLowerArm", "leftHand"]);

    expectParallel(new Vector3(1, 0, 0).applyQuaternion(handWorld), forward);
    expect(
      new Vector3(0, 0, 1)
        .applyQuaternion(handWorld)
        .dot(across.clone().addScaledVector(forward, -across.dot(forward)).normalize()),
    ).toBeGreaterThan(0.99);
  });

  it("aims finger bones at the next tracked joint", () => {
    const forward = new Vector3(1, 0, 0);
    const across = new Vector3(0, 0, 1);
    const hand = flatHand([0.8, 1.4, 0], forward, across);
    // Curl the index fingertip downward (toward the palm).
    hand[8] = [0.8 + 0.15, 1.4 - 0.04, 0.02];
    const bones = solveFrame(frame({ leftHand: hand }), rig, frame());
    const distalWorld = worldOf(bones, [
      "leftUpperArm",
      "leftLowerArm",
      "leftHand",
      "leftIndexProximal",
      "leftIndexIntermediate",
      "leftIndexDistal",
    ]);
    const [, , , dip, tip] = [0, 0, 0, hand[7], hand[8]];

    expectParallel(
      new Vector3(1, 0, 0).applyQuaternion(distalWorld),
      new Vector3(...(tip ?? [0, 0, 0])).sub(new Vector3(...(dip ?? [0, 0, 0]))),
    );
  });

  it("leaves arms listed as resting to the rest pose", () => {
    const bones = solveFrame(frame(), rig, frame(), ["left"]);

    expect(bones.leftUpperArm).toBeUndefined();
    expect(bones.leftLowerArm).toBeUndefined();
    expect(bones.rightUpperArm).toBeDefined();
  });

  it("skips hand and finger bones when the hand was not tracked", () => {
    const bones = solveFrame(frame(), rig, frame());

    expect(bones.leftHand).toBeUndefined();
    expect(bones.leftIndexProximal).toBeUndefined();
  });

  it("turns the head relative to the neutral frame, clamped to 40°", () => {
    const turn = (degrees: number): LandmarkFrame => {
      const rotation = new Quaternion().setFromAxisAngle(
        new Vector3(0, 1, 0),
        (degrees * Math.PI) / 180,
      );
      const centre = new Vector3(0, 1.62, 0);
      const move = (p: Vec3): Vec3 => {
        const v = new Vector3(...p).sub(centre).applyQuaternion(rotation).add(centre);

        return [v.x, v.y, v.z];
      };

      return frame({
        body: body({
          nose: move(head.nose),
          leftEar: move(head.leftEar),
          rightEar: move(head.rightEar),
        }),
      });
    };

    expect(quatAngle(solveFrame(turn(25), rig, frame()).head)).toBeCloseTo(25, 0);
    expect(quatAngle(solveFrame(turn(70), rig, frame()).head)).toBeCloseTo(40, 0);
  });
});
