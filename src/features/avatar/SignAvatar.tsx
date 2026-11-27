import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from "@pixiv/three-vrm";
import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { REST_POSE } from "@/features/signing/clips/rest.ts";
import type { Pose } from "@/features/signing/pose.ts";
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
}

const BLINK_INTERVAL = 4;
const BLINK_DURATION = 0.15;

const prepared = new WeakSet<VRM>();

export function SignAvatar({ url, request, onGlossChange, onRigReady }: SignAvatarProps) {
  const gltf = useLoader(GLTFLoader, url, (loader) => {
    loader.register((parser) => new VRMLoaderPlugin(parser));
  });
  const vrm = useMemo(() => prepareVrm(gltf), [gltf]);
  const startedAt = useRef<{ id: number; time: number } | null>(null);
  const lastGloss = useRef<string | null>(null);
  const rig = useMemo(() => extractRig(vrm), [vrm]);

  useEffect(() => {
    onRigReady(rig);
  }, [rig, onRigReady]);

  useFrame((state, delta) => {
    const now = state.clock.elapsedTime;
    let pose: Pose = REST_POSE;
    let gloss: string | null = null;

    if (request !== null) {
      if (startedAt.current?.id !== request.id) {
        startedAt.current = { id: request.id, time: now };
      }

      const frame = sampleTimeline(
        request.timeline,
        request.frozenAt ?? now - startedAt.current.time,
      );

      pose = frame.pose;
      gloss = frame.gloss;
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
