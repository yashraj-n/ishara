import type { Pose } from "../pose.ts";
import { combine, fromEulerDegrees, mirror } from "../pose.ts";

const leftFingerCurl = fromEulerDegrees(0, 0, -12);
const rightFingerCurl = fromEulerDegrees(0, 0, 12);

/** Neutral standing pose: arms relaxed at the sides, fingers slightly curled. */
export const REST_POSE: Pose = {
  bones: {
    leftUpperArm: fromEulerDegrees(0, 0, -72),
    rightUpperArm: fromEulerDegrees(0, 0, 72),
    leftLowerArm: fromEulerDegrees(0, -12, 0),
    rightLowerArm: fromEulerDegrees(0, 12, 0),
    leftIndexProximal: leftFingerCurl,
    leftMiddleProximal: leftFingerCurl,
    leftRingProximal: leftFingerCurl,
    leftLittleProximal: leftFingerCurl,
    leftIndexIntermediate: leftFingerCurl,
    leftMiddleIntermediate: leftFingerCurl,
    leftRingIntermediate: leftFingerCurl,
    leftLittleIntermediate: leftFingerCurl,
    rightIndexProximal: rightFingerCurl,
    rightMiddleProximal: rightFingerCurl,
    rightRingProximal: rightFingerCurl,
    rightLittleProximal: rightFingerCurl,
    rightIndexIntermediate: rightFingerCurl,
    rightMiddleIntermediate: rightFingerCurl,
    rightRingIntermediate: rightFingerCurl,
    rightLittleIntermediate: rightFingerCurl,
  },
  expressions: {},
};

const rightNeutralArm = {
  rightUpperArm: combine(fromEulerDegrees(-20, 0, 70), fromEulerDegrees(34, 0, 0)),
  rightLowerArm: fromEulerDegrees(0, 95, 0),
} as const;

/** Hands relaxed in front of the lower chest: the waypoint between signs that are far apart. */
export const NEUTRAL_SIGNING_POSE: Pose = {
  bones: {
    ...REST_POSE.bones,
    ...rightNeutralArm,
    leftUpperArm: mirror(rightNeutralArm.rightUpperArm),
    leftLowerArm: mirror(rightNeutralArm.rightLowerArm),
  },
  expressions: {},
};
