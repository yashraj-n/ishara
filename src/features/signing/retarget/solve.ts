import { Matrix4, Quaternion, Vector3 } from "three";

import type { BoneRotations, Quat } from "../pose.ts";
import type { Finger, RestRig, Side, Vec3 } from "./rig.ts";
import { FINGERS, fingerBones } from "./rig.ts";

/** Body points one frame provides, in avatar space (x = avatar's left, y = up, z = toward viewer). */
export interface BodyPoints {
  readonly nose: Vec3;
  readonly leftEar: Vec3;
  readonly rightEar: Vec3;
  readonly leftShoulder: Vec3;
  readonly rightShoulder: Vec3;
  readonly leftElbow: Vec3;
  readonly rightElbow: Vec3;
  readonly leftWrist: Vec3;
  readonly rightWrist: Vec3;
}

export interface LandmarkFrame {
  readonly body: BodyPoints;
  /** 21 MediaPipe hand points, or null when the hand was not tracked. */
  readonly leftHand: ReadonlyArray<Vec3> | null;
  readonly rightHand: ReadonlyArray<Vec3> | null;
}

/** MediaPipe hand point indices for each finger, knuckle to tip. */
const FINGER_POINTS: Readonly<Record<Finger, readonly [number, number, number, number]>> = {
  Thumb: [1, 2, 3, 4],
  Index: [5, 6, 7, 8],
  Middle: [9, 10, 11, 12],
  Ring: [13, 14, 15, 16],
  Little: [17, 18, 19, 20],
};

const WRIST = 0;
const INDEX_KNUCKLE = 5;
const MIDDLE_KNUCKLE = 9;
const LITTLE_KNUCKLE = 17;
const MAX_HEAD_DEGREES = 40;

const vec = (v: Vec3) => new Vector3(v[0], v[1], v[2]);

const toQuat = (q: Quaternion): Quat => [q.x, q.y, q.z, q.w];

/** Orthonormal basis whose first axis is `a` and whose second lies in the plane of `a` and `b`. */
function basis(a: Vector3, b: Vector3): Matrix4 {
  const e1 = a.clone().normalize();
  const e2 = b.clone().addScaledVector(e1, -b.dot(e1)).normalize();
  const e3 = new Vector3().crossVectors(e1, e2);

  return new Matrix4().makeBasis(e1, e2, e3);
}

/** Rotation that takes the frame spanned by (restA, restB) onto the one spanned by (targetA, targetB). */
function alignFrames(
  restA: Vector3,
  restB: Vector3,
  targetA: Vector3,
  targetB: Vector3,
): Quaternion {
  const rest = basis(restA, restB);
  const target = basis(targetA, targetB);

  return new Quaternion().setFromRotationMatrix(target.multiply(rest.transpose()));
}

function swing(restDirection: Vec3, target: Vector3): Quaternion {
  return new Quaternion().setFromUnitVectors(
    vec(restDirection).normalize(),
    target.clone().normalize(),
  );
}

/** Expresses a world-space direction in the frame of a bone whose world rotation is `world`. */
function intoFrame(world: Quaternion, direction: Vector3): Vector3 {
  return direction.clone().applyQuaternion(world.clone().invert());
}

function solveArm(
  side: Side,
  frame: LandmarkFrame,
  rig: RestRig,
  root: Quaternion,
  bones: BoneRotations,
): void {
  const shoulder = vec(frame.body[`${side}Shoulder`]);
  const elbow = vec(frame.body[`${side}Elbow`]);
  const wrist = vec(frame.body[`${side}Wrist`]);
  const upperRest = rig.directions[`${side}UpperArm`];
  const lowerRest = rig.directions[`${side}LowerArm`];

  if (upperRest === undefined || lowerRest === undefined) {
    return;
  }

  const upperTarget = intoFrame(root, elbow.clone().sub(shoulder));
  const lowerTarget = intoFrame(root, wrist.clone().sub(elbow));
  const bendAxis = new Vector3().crossVectors(upperTarget, lowerTarget);

  // Twist the upper arm so the elbow bends in its natural plane. A nearly straight arm has
  // no reliable bend plane, so fall back to the shortest rotation.
  const upper =
    bendAxis.length() > 0.15 * upperTarget.length() * lowerTarget.length()
      ? alignFrames(
          vec(upperRest),
          new Vector3().crossVectors(vec(upperRest), vec(rig.forward)),
          upperTarget,
          bendAxis,
        )
      : swing(upperRest, upperTarget);
  const upperWorld = root.clone().multiply(upper);
  const lower = swing(lowerRest, intoFrame(upperWorld, wrist.clone().sub(elbow)));
  const lowerWorld = upperWorld.clone().multiply(lower);

  bones[`${side}UpperArm`] = toQuat(upper);
  bones[`${side}LowerArm`] = toQuat(lower);

  const hand = frame[`${side}Hand`];

  if (hand !== null) {
    solveHand(side, hand, rig, lowerWorld, bones);
  }
}

function solveHand(
  side: Side,
  points: ReadonlyArray<Vec3>,
  rig: RestRig,
  parentWorld: Quaternion,
  bones: BoneRotations,
): void {
  const point = (index: number) => vec(points[index] ?? [0, 0, 0]);
  const forward = point(MIDDLE_KNUCKLE).sub(point(WRIST));
  const across = point(INDEX_KNUCKLE).sub(point(LITTLE_KNUCKLE));
  const rest = rig.hands[side];
  const hand = alignFrames(
    vec(rest.forward),
    vec(rest.across),
    intoFrame(parentWorld, forward),
    intoFrame(parentWorld, across),
  );
  const handWorld = parentWorld.clone().multiply(hand);

  bones[`${side}Hand`] = toQuat(hand);

  for (const finger of FINGERS) {
    const indices = FINGER_POINTS[finger];
    let world = handWorld;

    for (const [segment, bone] of fingerBones(side, finger).entries()) {
      const restDirection = rig.directions[bone];
      const from = indices[segment];
      const to = indices[segment + 1];

      if (restDirection === undefined || from === undefined || to === undefined) {
        break;
      }

      const rotation = swing(restDirection, intoFrame(world, point(to).sub(point(from))));

      bones[bone] = toQuat(rotation);
      world = world.clone().multiply(rotation);
    }
  }
}

function headFrame(body: BodyPoints): Matrix4 {
  const side = vec(body.leftEar).sub(vec(body.rightEar)).normalize();
  const middle = vec(body.leftEar).add(vec(body.rightEar)).multiplyScalar(0.5);
  const forward = vec(body.nose).sub(middle);
  const front = forward.addScaledVector(side, -forward.dot(side)).normalize();
  const up = new Vector3().crossVectors(front, side);

  return new Matrix4().makeBasis(side, up, front);
}

/**
 * Head rotation relative to `neutral` (usually the clip's first frame, where the signer looks
 * straight ahead), so each signer's resting head tilt does not leak into the avatar.
 */
function solveHead(frame: LandmarkFrame, neutral: LandmarkFrame, root: Quaternion): Quat {
  const current = headFrame(frame.body);
  const start = headFrame(neutral.body);
  const relative = new Quaternion().setFromRotationMatrix(current.multiply(start.transpose()));
  const maxAngle = (MAX_HEAD_DEGREES * Math.PI) / 180;
  const angle = 2 * Math.acos(Math.min(1, Math.abs(relative.w)));

  if (angle > maxAngle) {
    relative.slerp(new Quaternion(), 1 - maxAngle / angle);
  }

  return toQuat(root.clone().invert().multiply(relative).multiply(root));
}

/**
 * Bone rotations for one frame of tracked points. Bones it cannot solve, and the arms listed in
 * `restArms`, are left out so the rest pose fills them.
 */
export function solveFrame(
  frame: LandmarkFrame,
  rig: RestRig,
  neutral: LandmarkFrame,
  restArms: ReadonlyArray<Side> = [],
): BoneRotations {
  const root = new Quaternion(...rig.rootRotation);
  const bones: BoneRotations = {};

  for (const side of ["left", "right"] as const) {
    if (!restArms.includes(side)) {
      solveArm(side, frame, rig, root, bones);
    }
  }
  bones.head = solveHead(frame, neutral, root);

  return bones;
}
