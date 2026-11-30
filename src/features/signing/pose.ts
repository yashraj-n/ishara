import { VRMExpressionPresetName, VRMHumanBoneName } from "@pixiv/three-vrm";
import type { EulerOrder } from "three";
import { Euler, MathUtils, Quaternion } from "three";

/** Rotation as `[x, y, z, w]`, in the VRM normalized humanoid space (T-pose = identity). */
export type Quat = readonly [x: number, y: number, z: number, w: number];

export type BoneRotations = Partial<Record<VRMHumanBoneName, Quat>>;

export type ExpressionWeights = Partial<Record<VRMExpressionPresetName, number>>;

export interface Pose {
  readonly bones: BoneRotations;
  readonly expressions: ExpressionWeights;
}

export const IDENTITY: Quat = [0, 0, 0, 1];

const BONE_NAMES = Object.values(VRMHumanBoneName);

const EXPRESSION_NAMES = Object.values(VRMExpressionPresetName);

const scratch = new Quaternion();

/**
 * Builds a rotation from Euler angles in degrees.
 * Normalized VRM bones face +Z: X points to the avatar's left, Y up, Z forward.
 * With the default "XYZ" order the Z rotation is applied first, then Y, then X.
 */
export function fromEulerDegrees(x: number, y: number, z: number, order: EulerOrder = "XYZ"): Quat {
  scratch.setFromEuler(
    new Euler(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), order),
  );

  return [scratch.x, scratch.y, scratch.z, scratch.w];
}

/**
 * Combines rotations, outermost first: `combine(a, b)` applies `b` in the bone's own frame,
 * then `a`. Useful for "drop the arm, then twist it along its length".
 */
export function combine(...rotations: ReadonlyArray<Quat>): Quat {
  const result = new Quaternion();

  for (const rotation of rotations) {
    result.multiply(new Quaternion(...rotation));
  }

  return [result.x, result.y, result.z, result.w];
}

/** Angle in degrees between two rotations. */
export function angleBetweenDegrees(a: Quat, b: Quat): number {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);

  return MathUtils.radToDeg(2 * Math.acos(Math.min(1, dot)));
}

/** Mirrors a rotation across the body's midline, e.g. a right-arm rotation into a left-arm one. */
export function mirror(rotation: Quat): Quat {
  return [rotation[0], -rotation[1], -rotation[2], rotation[3]];
}

/**
 * Adapts a VRM 1.0 pose into a rig whose normalized root has `rootRotation`
 * (e.g. 180° around Y for VRM 0.x models) via `root⁻¹ * q * root`.
 */
export function adaptPoseForRoot(pose: Pose, rootRotation: Quat): Pose {
  if (
    rootRotation[0] === 0 &&
    rootRotation[1] === 0 &&
    rootRotation[2] === 0 &&
    Math.abs(rootRotation[3]) === 1
  ) {
    return pose;
  }

  const root = new Quaternion(...rootRotation);
  const invRoot = root.clone().invert();
  const q = new Quaternion();
  const bones: BoneRotations = {};

  for (const name of BONE_NAMES) {
    const rotation = pose.bones[name];

    if (rotation !== undefined) {
      q.set(...rotation);
      q.premultiply(invRoot).multiply(root);
      bones[name] = [q.x, q.y, q.z, q.w];
    }
  }

  return { bones, expressions: pose.expressions };
}

export function slerp(a: Quat, b: Quat, alpha: number): Quat {
  const out = [0, 0, 0, 1];

  Quaternion.slerpFlat(out, 0, [...a], 0, [...b], 0, alpha);

  return [out[0] ?? 0, out[1] ?? 0, out[2] ?? 0, out[3] ?? 1];
}

/** Ease-in-out curve for natural-looking motion between two poses. */
export function smoothstep(alpha: number): number {
  const t = MathUtils.clamp(alpha, 0, 1);

  return t * t * (3 - 2 * t);
}

/**
 * Blends two poses. A bone or expression missing from one side is read from `base`
 * (usually the rest pose), so partial poses always blend against something sensible.
 */
export function blendPoses(from: Pose, to: Pose, alpha: number, base: Pose): Pose {
  const poses = [base, from, to];
  const bones: BoneRotations = {};

  for (const name of BONE_NAMES) {
    if (poses.every((pose) => pose.bones[name] === undefined)) {
      continue;
    }

    const start = from.bones[name] ?? base.bones[name] ?? IDENTITY;
    const end = to.bones[name] ?? base.bones[name] ?? IDENTITY;

    bones[name] = slerp(start, end, alpha);
  }

  const expressions: ExpressionWeights = {};

  for (const name of EXPRESSION_NAMES) {
    if (poses.every((pose) => pose.expressions[name] === undefined)) {
      continue;
    }

    const start = from.expressions[name] ?? base.expressions[name] ?? 0;
    const end = to.expressions[name] ?? base.expressions[name] ?? 0;

    expressions[name] = MathUtils.lerp(start, end, alpha);
  }

  return { bones, expressions };
}
