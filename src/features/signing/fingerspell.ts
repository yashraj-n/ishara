import type { SignClip, SignKeyframe } from "./clip.ts";
import type { BoneRotations, Pose, Quat } from "./pose.ts";
import { IDENTITY, adaptPoseForRoot, combine, fromEulerDegrees } from "./pose.ts";

const SECONDS_PER_LETTER = 0.32;
const MIN_SECONDS = 0.8;
const MAX_SECONDS = 3.2;

/** Right hand raised in front of the shoulder, where fingerspelling happens. */
const SPELLING_ARM: BoneRotations = {
  rightUpperArm: combine(fromEulerDegrees(-30, 0, 72), fromEulerDegrees(60, 0, 0)),
  rightLowerArm: fromEulerDegrees(0, 118, 0),
};

const curl = (degrees: number) => fromEulerDegrees(0, 0, degrees);

/** Two alternating hand shapes, so each letter reads as a distinct movement. */
const HAND_SHAPES: ReadonlyArray<BoneRotations> = [
  {
    rightIndexProximal: IDENTITY,
    rightMiddleProximal: IDENTITY,
    rightRingProximal: curl(70),
    rightLittleProximal: curl(70),
    rightRingIntermediate: curl(80),
    rightLittleIntermediate: curl(80),
  },
  {
    rightIndexProximal: curl(60),
    rightMiddleProximal: curl(60),
    rightRingProximal: IDENTITY,
    rightLittleProximal: IDENTITY,
    rightIndexIntermediate: curl(70),
    rightMiddleIntermediate: curl(70),
  },
];

/**
 * A stand-in for ISL fingerspelling: the hand moves through one shape per letter while the
 * caption shows the letters. Real alphabet clips should replace this.
 */
export function fingerspellClip(text: string, rootRotation: Quat = IDENTITY): SignClip {
  const letters = text.toUpperCase().replaceAll(/[^A-Z]/g, "");
  const duration = Math.min(
    MAX_SECONDS,
    Math.max(MIN_SECONDS, letters.length * SECONDS_PER_LETTER),
  );
  const steps = Math.max(1, letters.length);
  const keyframes: Array<SignKeyframe> = [];

  for (let step = 0; step <= steps; step += 1) {
    const pose: Pose = adaptPoseForRoot(
      {
        bones: { ...SPELLING_ARM, ...HAND_SHAPES[step % HAND_SHAPES.length] },
        expressions: {},
      },
      rootRotation,
    );

    keyframes.push({ time: (step / steps) * duration, pose });
  }

  return {
    id: `fingerspell:${letters}`,
    gloss: letters.split("").join("-"),
    duration,
    interpolation: "smooth",
    keyframes,
  };
}
