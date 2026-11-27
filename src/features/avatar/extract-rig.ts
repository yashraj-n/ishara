import type { VRM, VRMHumanBoneName } from "@pixiv/three-vrm";
import { Quaternion, Vector3 } from "three";

import type { RestRig, Side, Vec3 } from "@/features/signing/retarget/rig.ts";
import { FINGERS, fingerBones } from "@/features/signing/retarget/rig.ts";

const toTuple = (v: Vector3): Vec3 => [v.x, v.y, v.z];

/** Reads the avatar's rest skeleton so sign clips can be retargeted onto it. */
export function extractRig(vrm: VRM): RestRig {
  vrm.humanoid.resetNormalizedPose();
  vrm.scene.updateMatrixWorld(true);

  const root = vrm.humanoid.normalizedHumanBonesRoot.getWorldQuaternion(new Quaternion());
  const toRoot = root.clone().invert();
  const position = (bone: VRMHumanBoneName) =>
    vrm.humanoid.getNormalizedBoneNode(bone)?.getWorldPosition(new Vector3());
  const direction = (from: VRMHumanBoneName, to: VRMHumanBoneName): Vec3 | undefined => {
    const start = position(from);
    const end = position(to);

    return start === undefined || end === undefined
      ? undefined
      : toTuple(end.sub(start).applyQuaternion(toRoot).normalize());
  };

  const directions: Partial<Record<VRMHumanBoneName, Vec3>> = {};
  const hand = (side: Side) => ({
    forward: direction(`${side}Hand`, `${side}MiddleProximal`) ?? [side === "left" ? 1 : -1, 0, 0],
    across: direction(`${side}LittleProximal`, `${side}IndexProximal`) ?? [0, 0, 1],
  });

  for (const side of ["left", "right"] as const) {
    directions[`${side}UpperArm`] = direction(`${side}UpperArm`, `${side}LowerArm`);
    directions[`${side}LowerArm`] = direction(`${side}LowerArm`, `${side}Hand`);

    for (const finger of FINGERS) {
      const [first, second, third] = fingerBones(side, finger);
      const middle = direction(second, third);

      directions[first] = direction(first, second);
      directions[second] = middle;
      // The last bone has no child joint; it continues the middle bone's direction.
      directions[third] = middle;
    }
  }

  return {
    rootRotation: [root.x, root.y, root.z, root.w],
    directions,
    hands: { left: hand("left"), right: hand("right") },
    forward: toTuple(new Vector3(0, 0, 1).applyQuaternion(toRoot)),
  };
}
