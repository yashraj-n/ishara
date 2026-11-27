import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useEffect } from "react";

import type { RestRig } from "@/features/signing/retarget/rig.ts";

import type { PlaybackRequest } from "./SignAvatar.tsx";
import { SignAvatar } from "./SignAvatar.tsx";

interface SignStageProps {
  readonly avatarUrl: string;
  readonly request: PlaybackRequest | null;
  readonly onGlossChange: (gloss: string | null) => void;
  readonly onRigReady: (rig: RestRig) => void;
  readonly onFinished?: (requestId: number) => void;
  readonly speed?: number;
}

/** Frames head to waist: the space where signing happens. */
export default function SignStage({
  avatarUrl,
  request,
  onGlossChange,
  onRigReady,
  onFinished,
  speed,
}: SignStageProps) {
  return (
    <Canvas camera={{ position: [0, 1.28, 1.85], fov: 30, near: 0.1, far: 20 }} dpr={[1, 2]}>
      <LookAt x={0} y={1.24} z={0} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[1, 2, 2]} intensity={1.8} />
      <Suspense fallback={null}>
        <SignAvatar
          url={avatarUrl}
          request={request}
          onGlossChange={onGlossChange}
          onRigReady={onRigReady}
          onFinished={onFinished}
          speed={speed}
        />
      </Suspense>
    </Canvas>
  );
}

function LookAt({ x, y, z }: { readonly x: number; readonly y: number; readonly z: number }) {
  const camera = useThree((state) => state.camera);

  useEffect(() => {
    camera.lookAt(x, y, z);
  }, [camera, x, y, z]);

  return null;
}
