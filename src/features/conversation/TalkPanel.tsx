import { cn } from "cn";
import { Mic, Send, Square } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { useLiveDictation } from "@/features/speech/useLiveDictation.ts";

export type UtteranceOrigin = "speech" | "typed";

interface TalkPanelProps {
  readonly disabled: boolean;
  /** Live interim transcript while speaking (streaming mode). */
  readonly onPartial: (text: string) => void;
  /** A completed spoken sentence. */
  readonly onSpeechFinal: (text: string) => void;
  /** A typed message. */
  readonly onTyped: (text: string) => void;
}

/** The hearing person's side: speak (any language) or type. */
export function TalkPanel({ disabled, onPartial, onSpeechFinal, onTyped }: TalkPanelProps) {
  const [level, setLevel] = useState(0);
  const [typed, setTyped] = useState("");
  const { status, partialText, error, streaming, start, stop } = useLiveDictation({
    onPartial,
    onFinal: onSpeechFinal,
    onLevel: setLevel,
  });
  const active = status === "connecting" || status === "listening";

  const statusLine = (): string => {
    if (status === "connecting") {
      return "Starting microphone…";
    }

    if (status === "finishing") {
      return "Transcribing…";
    }

    if (status === "listening") {
      if (partialText !== "") {
        return partialText;
      }

      return streaming ? "Listening — signing as you speak." : "Listening…";
    }

    return streaming
      ? "Tap to talk. Any language, signed as you speak."
      : "Tap to talk. Any language.";
  };

  const toggle = () => {
    if (active) {
      stop();
    } else {
      start();
    }
  };

  return (
    <section aria-label="Speak or type" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Button
          size="lg"
          aria-label={active ? "Stop listening" : "Start listening"}
          className={cn("size-16 shrink-0 rounded-full", active && "ring-4 ring-primary/30")}
          variant={active ? "destructive" : "default"}
          disabled={disabled || status === "finishing"}
          onClick={toggle}
        >
          {active ? <Square className="size-6" /> : <Mic className="size-7" />}
        </Button>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm font-medium">{active ? "Listening" : "Microphone"}</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-[width] duration-75"
              style={{ width: `${active ? Math.min(100, level * 400) : 0}%` }}
            />
          </div>
          <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
            {statusLine()}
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
            onTyped(text);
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
