import { cn } from "cn";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

interface AnimatedGradientBackgroundProps {
  readonly className?: string;
  readonly children?: ReactNode;
  readonly intensity?: "subtle" | "medium" | "strong";
}

interface Beam {
  x: number;
  y: number;
  width: number;
  length: number;
  angle: number;
  speed: number;
  opacity: number;
  hue: number;
  pulse: number;
  pulseSpeed: number;
}

const MINIMUM_BEAMS = 20;

const OPACITY_MAP: Record<"subtle" | "medium" | "strong", number> = {
  subtle: 0.7,
  medium: 0.85,
  strong: 1,
};

// Cost controls. The beams are soft blurry light, so they are drawn into a tiny canvas (1/8 of the
// viewport per side, 1/64 of the pixels) and the browser's smooth upscaling does most of the
// blurring. The old version blurred a full-resolution canvas every frame, blurred it again with
// CSS, and put a full-screen backdrop blur on top, which made the whole page lag.
/** Canvas pixels per CSS pixel. */
const RESOLUTION = 1 / 8;
/** Blur applied in the small canvas (canvas pixels); about the old 35px + 15px at full size. */
const BLUR_PX = 6;
/** Beams drift slowly; 30 frames a second looks the same as 60 for half the work. */
const FRAME_MS = 1000 / 30;
/** The original tuned speeds were "per frame at 60 fps". */
const REFERENCE_FRAME_MS = 1000 / 60;

function createBeam(width: number, height: number): Beam {
  const angle = -35 + Math.random() * 10;

  return {
    x: Math.random() * width * 1.5 - width * 0.25,
    y: Math.random() * height * 1.5 - height * 0.25,
    width: 30 + Math.random() * 60,
    length: height * 2.5,
    angle,
    speed: 0.6 + Math.random() * 1.2,
    opacity: 0.12 + Math.random() * 0.16,
    hue: 190 + Math.random() * 70,
    pulse: Math.random() * Math.PI * 2,
    pulseSpeed: 0.02 + Math.random() * 0.03,
  };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function BeamsBackground({
  className,
  children,
  intensity = "strong",
}: AnimatedGradientBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const beamsRef = useRef<Array<Beam>>([]);
  const animationFrameRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (canvas === null) {
      return;
    }

    const ctx = canvas.getContext("2d");

    if (ctx === null) {
      return;
    }

    function resetBeam(beam: Beam, index: number, totalBeams: number): Beam {
      const column = index % 3;
      const spacing = window.innerWidth / 3;

      beam.y = window.innerHeight + 100;
      beam.x = column * spacing + spacing / 2 + (Math.random() - 0.5) * spacing * 0.5;
      beam.width = 100 + Math.random() * 100;
      beam.speed = 0.5 + Math.random() * 0.4;
      beam.hue = 190 + (index * 70) / totalBeams;
      beam.opacity = 0.2 + Math.random() * 0.1;

      return beam;
    }

    function drawBeam(context: CanvasRenderingContext2D, beam: Beam) {
      context.save();
      context.translate(beam.x, beam.y);
      context.rotate((beam.angle * Math.PI) / 180);

      const pulsingOpacity =
        beam.opacity * (0.8 + Math.sin(beam.pulse) * 0.2) * OPACITY_MAP[intensity];

      const gradient = context.createLinearGradient(0, 0, 0, beam.length);

      gradient.addColorStop(0, `hsla(${beam.hue}, 85%, 65%, 0)`);
      gradient.addColorStop(0.1, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity * 0.5})`);
      gradient.addColorStop(0.4, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity})`);
      gradient.addColorStop(0.6, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity})`);
      gradient.addColorStop(0.9, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity * 0.5})`);
      gradient.addColorStop(1, `hsla(${beam.hue}, 85%, 65%, 0)`);

      context.fillStyle = gradient;
      context.fillRect(-beam.width / 2, 0, beam.width, beam.length);
      context.restore();
    }

    /** Draws one frame; `steps` is how many 60 fps frames of movement to apply (0 = none). */
    function draw(context: CanvasRenderingContext2D, steps: number) {
      // Clear in canvas pixels, then draw in CSS pixels scaled down to the small canvas.
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas?.width ?? 0, canvas?.height ?? 0);
      context.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0);
      context.filter = `blur(${BLUR_PX}px)`;

      const totalBeams = beamsRef.current.length;

      for (const [index, beam] of beamsRef.current.entries()) {
        beam.y -= beam.speed * steps;
        beam.pulse += beam.pulseSpeed * steps;

        if (beam.y + beam.length < -100) {
          resetBeam(beam, index, totalBeams);
        }

        drawBeam(context, beam);
      }
    }

    const still = prefersReducedMotion();

    const updateCanvasSize = () => {
      if (canvas === null || ctx === null) {
        return;
      }

      canvas.width = Math.max(1, Math.ceil(window.innerWidth * RESOLUTION));
      canvas.height = Math.max(1, Math.ceil(window.innerHeight * RESOLUTION));

      const totalBeams = MINIMUM_BEAMS * 1.5;

      beamsRef.current = Array.from({ length: totalBeams }, () =>
        createBeam(window.innerWidth, window.innerHeight),
      );

      if (still) {
        draw(ctx, 0);
      }
    };

    updateCanvasSize();
    window.addEventListener("resize", updateCanvasSize);

    let lastDraw = 0;

    function animate(now: number) {
      if (ctx === null) {
        return;
      }

      const elapsed = now - lastDraw;

      if (lastDraw === 0 || elapsed >= FRAME_MS) {
        // Cap the catch-up after a pause (hidden tab) so beams don't jump.
        draw(ctx, lastDraw === 0 ? 0 : Math.min(elapsed, 4 * FRAME_MS) / REFERENCE_FRAME_MS);
        lastDraw = now;
      }

      animationFrameRef.current = requestAnimationFrame(animate);
    }

    if (!still) {
      animationFrameRef.current = requestAnimationFrame(animate);
    }

    return () => {
      window.removeEventListener("resize", updateCanvasSize);

      if (animationFrameRef.current !== 0) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [intensity]);

  return (
    <div className={cn("relative min-h-screen w-full overflow-x-hidden bg-neutral-950", className)}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 size-full"
      />

      {/* A slow darkening pulse. Opacity-only, so the compositor animates it for free (the old
          full-screen 50px backdrop blur here re-blurred the whole page every frame). */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-neutral-950/5"
        animate={{ opacity: [0.05, 0.15, 0.05] }}
        transition={{ duration: 10, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY }}
      />

      <div className="relative z-10 min-h-screen w-full">{children}</div>
    </div>
  );
}
