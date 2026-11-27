import type { VRMHumanBoneName } from "@pixiv/three-vrm";

import type { Quat } from "../pose.ts";

export type Vec3 = readonly [x: number, y: number, z: number];

export type Side = "left" | "right";

export const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Little"] as const;

export type Finger = (typeof FINGERS)[number];

/** The three bones of each finger, from the knuckle outward. */
export function fingerBones(
  side: Side,
  finger: Finger,
): readonly [VRMHumanBoneName, VRMHumanBoneName, VRMHumanBoneName] {
  return finger === "Thumb"
    ? [`${side}ThumbMetacarpal`, `${side}ThumbProximal`, `${side}ThumbDistal`]
    : [`${side}${finger}Proximal`, `${side}${finger}Intermediate`, `${side}${finger}Distal`];
}

/**
 * The avatar's skeleton in its rest (T-)pose, as the solver needs it. Plain data, so it can be
 * read from a loaded VRM (see `extractRig`) or written by hand in tests.
 *
 * Every vector is in the bone's own local frame. In the VRM normalized rig all bones have
 * identity rest rotations, so each bone's rest world rotation equals `rootRotation`.
 */
export interface RestRig {
  /** World rotation of the normalized skeleton's root (180° about Y for VRM 0.x models). */
  readonly rootRotation: Quat;
  /** Direction from each bone to its child joint, for arm and finger bones. */
  readonly directions: Partial<Record<VRMHumanBoneName, Vec3>>;
  /** For each hand: wrist → middle knuckle, and little knuckle → index knuckle. */
  readonly hands: Readonly<Record<Side, { readonly forward: Vec3; readonly across: Vec3 }>>;
  /** The avatar's forward direction (toward the viewer), in the root's local frame. */
  readonly forward: Vec3;
}
