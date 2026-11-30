import { cn } from "cn";
import { Mic, PictureInPicture2, Send, Square } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import type { LiveDictation } from "@/features/speech/useLiveDictation.ts";

import type { LevelSignal } from "./level-signal.ts";

export type UtteranceOrigin = "speech" | "typed";

export interface MeetingControls {
  /** Tab audio capture + floating windows exist (Chrome or Edge on a computer). */
  readonly supported: boolean;
  readonly active: boolean;
  readonly start: () => void;
  readonly stop: () => void;
}

interface TalkPanelProps {
  readonly disabled: boolean;
  readonly dictation: LiveDictation;
  readonly level: LevelSignal;
  readonly meeting: MeetingControls;
  /** A typed message. */
  readonly onTyped: (text: string) => void;
}

function LevelMeter({ level, active }: { readonly level: LevelSignal; readonly active: boolean }) {
  const [rms, setRms] = useState(0);

  useEffect(() => level.subscribe(setRms), [level]);

  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full bg-primary transition-[width] duration-75"
        style={{ width: `${active ? Math.min(100, rms * 400) : 0}%` }}
      />
    </div>
  );
}

/** The hearing side: speak (any language) or type, or sign a meeting from another tab. */
export function TalkPanel({ disabled, dictation, level, meeting, onTyped }: TalkPanelProps) {
  const [typed, setTyped] = useState("");
  const { status, partialText, error, streaming, source, start, stop } = dictation;
  const busy = status === "connecting" || status === "listening";
  const micActive = busy && source === "microphone";

  const statusLine = (): string => {
    if (status === "connecting") {
      return meeting.active
        ? "Pick the meeting's tab and keep its audio on…"
        : "Starting microphone…";
    }

    if (status === "finishing") {
      return "Transcribing…";
    }

    if (status === "listening") {
      if (partialText !== "") {
        return partialText;
      }

      if (meeting.active) {
        return "Listening to the meeting. The avatar floats on top; drag it to any corner.";
      }

      return streaming ? "Listening — signing as you speak." : "Listening…";
    }

    return streaming
      ? "Tap to talk. Any language, signed as you speak."
      : "Tap to talk. Any language.";
  };

  const meetingHint = !meeting.supported
    ? "Needs Chrome or Edge on a computer."
    : streaming
      ? "Signs a meeting running in another tab. Share that tab with its audio; the avatar floats over it."
      : "Needs realtime speech (SARVAM_API_KEY on the server).";

  return (
    <section aria-label="Speak or type" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Button
          size="lg"
          aria-label={micActive ? "Stop listening" : "Start listening"}
          className={cn(
            "size-16 shrink-0 rounded-full shadow-lg transition-transform hover:scale-105",
            micActive ? "ring-4 shadow-destructive/25 ring-destructive/30" : "shadow-primary/20",
          )}
          variant={micActive ? "destructive" : "default"}
          disabled={disabled || status === "finishing" || meeting.active}
          onClick={() => {
            if (micActive) {
              stop();
            } else {
              start("microphone");
            }
          }}
        >
          {micActive ? <Square className="size-6" /> : <Mic className="size-7" />}
        </Button>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm font-medium">
            {meeting.active ? "Meeting" : micActive ? "Listening" : "Microphone"}
          </p>
          <LevelMeter level={level} active={busy} />
          <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
            {statusLine()}
          </p>
        </div>
      </div>

      {error === null ? null : <p className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] p-3 backdrop-blur-md">
        <PictureInPicture2 aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Meeting mode</p>
          <p className="text-xs text-muted-foreground">{meetingHint}</p>
        </div>
        <Button
          size="sm"
          className="rounded-lg"
          variant={meeting.active ? "destructive" : "secondary"}
          disabled={
            disabled ||
            !meeting.supported ||
            !streaming ||
            status === "finishing" ||
            (busy && !meeting.active)
          }
          onClick={meeting.active ? meeting.stop : meeting.start}
        >
          {meeting.active ? "Stop" : "Start"}
        </Button>
      </div>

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
          className="h-10 rounded-xl border-white/15 bg-white/[0.05] backdrop-blur-md"
          placeholder="Or type a message"
          value={typed}
          disabled={disabled}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
        />
        <Button
          type="submit"
          size="lg"
          variant="secondary"
          className="h-10 rounded-xl px-4"
          disabled={disabled}
        >
          <Send />
          Sign it
        </Button>
      </form>
    </section>
  );
}
