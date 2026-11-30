import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from "@pixiv/three-vrm";
import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Vector3 } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { REST_POSE } from "@/features/signing/clips/rest.ts";
import type { Pose } from "@/features/signing/pose.ts";
import { adaptPoseForRoot } from "@/features/signing/pose.ts";
import type { RestRig } from "@/features/signing/retarget/rig.ts";
import type { Timeline } from "@/features/signing/timeline.ts";
import { sampleTimeline } from "@/features/signing/timeline.ts";

import { extractRig } from "./extract-rig.ts";

export interface PlaybackRequest {
  /** Changes on every request so replaying the same sentence restarts it. */
  readonly id: number;
  readonly timeline: Timeline;
  /** Hold the timeline at this time (seconds) instead of playing it. */
  readonly frozenAt?: number;
}

interface SignAvatarProps {
  readonly url: string;
  readonly request: PlaybackRequest | null;
  readonly onGlossChange: (gloss: string | null) => void;
  /** Called once the avatar has loaded, with its skeleton for retargeting sign clips. */
  readonly onRigReady: (rig: RestRig) => void;
  /** Called once when a (non-frozen) request has played to the end. */
  readonly onFinished?: (requestId: number) => void;
  /** Playback rate; 1 is the original signer's speed. */
  readonly speed?: number;
  /** Called with the head bone's world-Y after the VRM loads, so the camera can frame it. */
  readonly onHeadY?: (y: number) => void;
}

const BLINK_INTERVAL = 4;
const BLINK_DURATION = 0.15;
/** Caps the step after a long pause (hidden tab) so playback doesn't jump ahead. */
const MAX_FRAME_SECONDS = 0.1;

const prepared = new WeakSet<VRM>();

export function SignAvatar({
  url,
  request,
  onGlossChange,
  onRigReady,
  onFinished,
  speed = 1,
  onHeadY,
}: SignAvatarProps) {
  const gltf = useLoader(GLTFLoader, url, (loader) => {
    loader.register((parser) => new VRMLoaderPlugin(parser));
  });
  const vrm = useMemo(() => prepareVrm(gltf), [gltf]);
  const playback = useRef<{ id: number; elapsed: number; finished: boolean } | null>(null);
  const lastGloss = useRef<string | null>(null);
  const rig = useMemo(() => extractRig(vrm), [vrm]);
  const restPose = useMemo(() => adaptPoseForRoot(REST_POSE, rig.rootRotation), [rig.rootRotation]);

  useEffect(() => {
    onRigReady(rig);
  }, [rig, onRigReady]);

  // Report the head bone Y so the stage can aim the camera correctly per-model.
  useEffect(() => {
    if (onHeadY === undefined) {
      return;
    }
    const head = vrm.humanoid.getNormalizedBoneNode("head");
    if (head === null) {
      return;
    }
    vrm.scene.updateMatrixWorld(true);
    const y = head.getWorldPosition(new Vector3()).y;
    onHeadY(y);
  }, [vrm, onHeadY]);

  useFrame((state, delta) => {
    const now = state.clock.elapsedTime;
    let pose: Pose = restPose;
    let gloss: string | null = null;

    if (request !== null) {
      if (playback.current?.id === request.id) {
        playback.current.elapsed += Math.min(delta, MAX_FRAME_SECONDS) * speed;
      } else {
        playback.current = { id: request.id, elapsed: 0, finished: false };
      }

      const current = playback.current;
      const time = request.frozenAt ?? current.elapsed;
      const frame = sampleTimeline(request.timeline, time);

      pose = frame.pose;
      gloss = frame.gloss;

      if (
        request.frozenAt === undefined &&
        !current.finished &&
        time >= request.timeline.duration
      ) {
        current.finished = true;
        onFinished?.(request.id);
      }
    }

    applyPose(vrm, pose, request?.frozenAt === undefined ? blinkWeight(now) : 0);
    vrm.lookAt?.lookAt(state.camera.position);
    vrm.update(delta);

    if (gloss !== lastGloss.current) {
      lastGloss.current = gloss;
      onGlossChange(gloss);
    }
  });

  return <primitive object={vrm.scene} />;
}

function prepareVrm(gltf: GLTF): VRM {
  const candidate: unknown = gltf.userData.vrm;

  // oxlint-disable-next-line @nkzw/no-instanceof -- VRMLoaderPlugin stores an instance of this exact VRM class.
  if (!(candidate instanceof VRM)) {
    throw new TypeError("The loaded model is not a VRM avatar.");
  }

  if (!prepared.has(candidate)) {
    prepared.add(candidate);
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(candidate);
    candidate.scene.traverse((object) => {
      object.frustumCulled = false;
    });
  }

  return candidate;
}

function applyPose(vrm: VRM, pose: Pose, blink: number) {
  vrm.humanoid.resetNormalizedPose();

  for (const name of Object.values(VRMHumanBoneName)) {
    const rotation = pose.bones[name];

    if (rotation !== undefined) {
      vrm.humanoid.getNormalizedBoneNode(name)?.quaternion.fromArray(rotation);
    }
  }

  const expressions = vrm.expressionManager;

  if (!expressions) {
    return;
  }

  for (const name of Object.values(VRMExpressionPresetName)) {
    expressions.setValue(name, pose.expressions[name] ?? 0);
  }

  expressions.setValue(VRMExpressionPresetName.Blink, blink);
}

function blinkWeight(time: number): number {
  const phase = time % BLINK_INTERVAL;

  return phase < BLINK_DURATION ? Math.sin((phase / BLINK_DURATION) * Math.PI) : 0;
}
