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
  /**
   * Window whose display drives the animation. Pass the floating window when the stage is shown
   * there: the page's own frames stop while its tab is in the background.
   */
  readonly frameWindow?: Window | null;
}

/** Frames head to waist: the space where signing happens. */
export default function SignStage({
  avatarUrl,
  request,
  onGlossChange,
  onRigReady,
  onFinished,
  speed,
  frameWindow = null,
}: SignStageProps) {
  return (
    <Canvas
      camera={{ position: [0, 1.28, 1.85], fov: 30, near: 0.1, far: 20 }}
      dpr={[1, 2]}
      frameloop={frameWindow === null ? "always" : "never"}
      // Size changes must be observed by the window the canvas lives in: a background tab's
      // observers stop firing, which left the canvas at a stale size (off-centre avatar).
      resize={frameWindow === null ? undefined : { polyfill: frameWindow.ResizeObserver }}
    >
      {frameWindow === null ? null : <FrameDriver target={frameWindow} />}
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

/** Renders on another window's animation frames (see `frameWindow`). */
function FrameDriver({ target }: { readonly target: Window }) {
  const advance = useThree((state) => state.advance);
  const get = useThree((state) => state.get);

  useEffect(() => {
    let frame = 0;
    let origin: number | null = null;
    const base = get().clock.elapsedTime;
    const tick = (time: number) => {
      origin ??= time;
      // requestAnimationFrame gives milliseconds; R3F's clock (and every useFrame delta) runs in
      // seconds. Passing milliseconds made each frame hit the avatar's max step (~6x too fast).
      advance(base + (time - origin) / 1000);
      frame = target.requestAnimationFrame(tick);
    };

    frame = target.requestAnimationFrame(tick);

    return () => {
      target.cancelAnimationFrame(frame);
    };
  }, [target, advance, get]);

  return null;
}
