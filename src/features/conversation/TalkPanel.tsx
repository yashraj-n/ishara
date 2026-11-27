import { cn } from "cn";
import { Mic, Send, Square } from "lucide-react";
import type { PointerEvent } from "react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import type { DictationStatus } from "@/features/speech/useDictation.ts";
import { useDictation } from "@/features/speech/useDictation.ts";

/** Presses longer than this are push-to-talk (stop on release); shorter ones toggle. */
const HOLD_MS = 300;

const STATUS_LABEL: Record<DictationStatus, string> = {
  idle: "Hold to speak",
  connecting: "Starting microphone…",
  listening: "Listening…",
  finishing: "Transcribing…",
  error: "Hold to speak",
};

export type UtteranceOrigin = "speech" | "typed";

interface TalkPanelProps {
  readonly disabled: boolean;
  readonly onUtterance: (text: string, origin: UtteranceOrigin) => void;
}

/** The hearing person's side: speak (any language) or type. */
export function TalkPanel({ disabled, onUtterance }: TalkPanelProps) {
  const [level, setLevel] = useState(0);
  const [typed, setTyped] = useState("");
  const press = useRef<{ readonly downAt: number; readonly wasActive: boolean } | null>(null);
  const { status, error, start, stop } = useDictation({
    autoStop: true,
    onFinal: (text) => {
      onUtterance(text, "speech");
    },
    onLevel: setLevel,
  });
  const active = status === "connecting" || status === "listening";

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { downAt: performance.now(), wasActive: active };

    if (!active) {
      start();
    }
  };

  const onPointerUp = () => {
    const current = press.current;

    press.current = null;

    if (current !== null && (current.wasActive || performance.now() - current.downAt >= HOLD_MS)) {
      stop();
    }
  };

  return (
    <section aria-label="Speak or type" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Button
          size="lg"
          aria-label={active ? "Stop listening" : "Start listening"}
          className={cn(
            "size-16 shrink-0 touch-none rounded-full",
            active && "ring-4 ring-primary/30",
          )}
          variant={active ? "destructive" : "default"}
          disabled={disabled || status === "finishing"}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={(event) => {
            // Keyboard activation (Enter/Space) arrives as a click with detail 0: toggle.
            if (event.detail === 0) {
              if (active) {
                stop();
              } else {
                start();
              }
            }
          }}
        >
          {active ? <Square className="size-6" /> : <Mic className="size-7" />}
        </Button>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm font-medium">{STATUS_LABEL[status]}</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-[width] duration-75"
              style={{ width: `${active ? Math.min(100, level * 400) : 0}%` }}
            />
          </div>
          <p aria-live="polite" className="min-h-5 truncate text-sm text-muted-foreground">
            {status === "listening"
              ? "Pause to send, or tap again."
              : "Any language. Pauses send automatically."}
          </p>
        </div>
      </div>

      {error === null ? null : <p className="text-sm text-destructive">{error}</p>}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const text = typed.trim();

          if (text !== "") {
            onUtterance(text, "typed");
            setTyped("");
          }
        }}
      >
        <Input
          aria-label="Type a message"
          className="h-10"
          placeholder="Or type a message"
          value={typed}
          disabled={disabled}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
        />
        <Button type="submit" size="lg" variant="outline" className="h-10" disabled={disabled}>
          <Send />
          Sign it
        </Button>
      </form>
    </section>
  );
}
