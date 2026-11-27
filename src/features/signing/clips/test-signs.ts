import type { SignClip } from "../clip.ts";
import type { BoneRotations } from "../pose.ts";
import { IDENTITY, combine, fromEulerDegrees } from "../pose.ts";

/*
 * Hand-posed motions for testing the playback engine. They are NOT verified ISL signs.
 * Real signs will come from pose extraction of ISL dictionary videos.
 */

const straightRightFingers: BoneRotations = {
  rightIndexProximal: IDENTITY,
  rightMiddleProximal: IDENTITY,
  rightRingProximal: IDENTITY,
  rightLittleProximal: IDENTITY,
  rightIndexIntermediate: IDENTITY,
  rightMiddleIntermediate: IDENTITY,
  rightRingIntermediate: IDENTITY,
  rightLittleIntermediate: IDENTITY,
};

// Upper arm dropped slightly and twisted so the elbow bends upward; palm faces forward.
const raisedRightArm: BoneRotations = {
  ...straightRightFingers,
  rightUpperArm: fromEulerDegrees(-90, 0, 20, "ZYX"),
  rightLowerArm: fromEulerDegrees(0, 110, 0),
};

function waveKey(time: number, wristAngle: number) {
  return {
    time,
    pose: {
      bones: { ...raisedRightArm, rightHand: fromEulerDegrees(0, wristAngle, 0) },
      expressions: { happy: 0.6 },
    },
  };
}

export const HELLO_TEST: SignClip = {
  id: "hello",
  gloss: "HELLO",
  duration: 1.4,
  interpolation: "smooth",
  keyframes: [
    waveKey(0, 0),
    waveKey(0.35, 22),
    waveKey(0.7, -22),
    waveKey(1.05, 22),
    waveKey(1.4, 0),
  ],
};

export const THANK_YOU_TEST: SignClip = {
  id: "thank-you",
  gloss: "THANK YOU",
  duration: 1.1,
  interpolation: "smooth",
  keyframes: [
    {
      time: 0,
      pose: {
        bones: {
          ...straightRightFingers,
          // Arm down and forward, twisted inward so the bent forearm brings the hand to the chin.
          rightUpperArm: combine(fromEulerDegrees(-58, 0, 72), fromEulerDegrees(62, 0, 0)),
          rightLowerArm: fromEulerDegrees(0, 148, 0),
        },
        expressions: { relaxed: 0.5 },
      },
    },
    {
      time: 1.1,
      pose: {
        bones: {
          ...straightRightFingers,
          rightUpperArm: combine(fromEulerDegrees(-55, 0, 66), fromEulerDegrees(35, 0, 0)),
          rightLowerArm: fromEulerDegrees(0, 65, 0),
        },
        expressions: { happy: 0.7 },
      },
    },
  ],
};

export const TEST_SIGNS: ReadonlyArray<SignClip> = [HELLO_TEST, THANK_YOU_TEST];
