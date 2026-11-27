import { useCallback, useEffect, useRef, useState } from "react";

import type { SilenceOptions } from "./silence.ts";
import { DEFAULT_SILENCE_OPTIONS } from "./silence.ts";
import { getWisprClientToken } from "./token.functions.ts";
import type { DictationStatus, WisprSession } from "./wispr-session.ts";
import { startWisprSession } from "./wispr-session.ts";

export type { DictationStatus } from "./wispr-session.ts";

export interface UseWisprDictationOptions {
  /** Called once per utterance with Wispr's final transcript. */
  readonly onFinal?: (text: string) => void;
  /**
   * End the utterance after speech followed by silence (RMS based). `true` uses
   * `DEFAULT_SILENCE_OPTIONS`; an object overrides parts of it. Off by default (push-to-talk).
   */
  readonly autoStop?: boolean | Partial<SilenceOptions>;
  /** Microphone RMS level (0-1), about 20 times a second while recording. */
  readonly onLevel?: (rms: number) => void;
  /** ISO 639-1 codes the speaker may use. Unset (the default) lets Wispr auto-detect. */
  readonly language?: ReadonlyArray<string>;
  /** Uncommon names or words likely to come up, to help Wispr spell them. */
  readonly dictionary?: ReadonlyArray<string>;
}

export interface WisprDictation {
  readonly status: DictationStatus;
  /** Latest non-final transcript of the current utterance; cleared on start and on final. */
  readonly partialText: string;
  readonly error: string | null;
  /** Start recording. Call from a click or key handler. No-op while a session is active. */
  readonly start: () => void;
  /** Stop recording and wait for the final transcript (delivered through `onFinal`). */
  readonly stop: () => void;
}

/** Refresh the token when it has less than this left. */
const TOKEN_MARGIN_MS = 60_000;

let cachedToken: { readonly token: string; readonly expiresAt: number } | undefined;

async function fetchWisprToken(): Promise<string> {
  if (cachedToken !== undefined && cachedToken.expiresAt - Date.now() > TOKEN_MARGIN_MS) {
    return cachedToken.token;
  }

  const { token, expiresInSeconds } = await getWisprClientToken();
  cachedToken = { token, expiresAt: Date.now() + expiresInSeconds * 1000 };

  return token;
}

function resolveAutoStop(
  autoStop: UseWisprDictationOptions["autoStop"],
): SilenceOptions | undefined {
  if (autoStop === undefined || autoStop === false) {
    return undefined;
  }

  return autoStop === true ? DEFAULT_SILENCE_OPTIONS : { ...DEFAULT_SILENCE_OPTIONS, ...autoStop };
}

/**
 * Push-to-talk dictation with Wispr Flow. Browser only: render the calling component inside
 * `<ClientOnly>`. Options are read when `start()` is called, callbacks on every event.
 */
export function useWisprDictation(options: UseWisprDictationOptions = {}): WisprDictation {
  const [status, setStatus] = useState<DictationStatus>("idle");
  const [partialText, setPartialText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useRef(options);
  const sessionRef = useRef<WisprSession | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    // Mint a token ahead of the first press so starting is quick.
    fetchWisprToken().catch(() => undefined);

    return () => {
      sessionRef.current?.cancel();
      sessionRef.current = null;
    };
  }, []);

  const start = useCallback(() => {
    if (sessionRef.current !== null) {
      return;
    }

    const { autoStop, language, dictionary } = optionsRef.current;
    setError(null);
    setPartialText("");
    setStatus("connecting");

    // Handlers only fire asynchronously, after `session` is initialized.
    const session = startWisprSession(
      {
        onStatus: (next) => {
          setStatus(next);

          if ((next === "idle" || next === "error") && sessionRef.current === session) {
            sessionRef.current = null;
          }
        },
        onPartial: setPartialText,
        onFinal: (text) => {
          setPartialText("");
          optionsRef.current.onFinal?.(text);
        },
        onError: (message) => {
          // A rejected token is the usual cause; mint a fresh one next time.
          cachedToken = undefined;
          setError(message);
        },
        onLevel: (rms) => {
          optionsRef.current.onLevel?.(rms);
        },
      },
      { getToken: fetchWisprToken, autoStop: resolveAutoStop(autoStop), language, dictionary },
    );
    sessionRef.current = session;
  }, []);

  const stop = useCallback(() => {
    sessionRef.current?.stop();
  }, []);

  return { status, partialText, error, start, stop };
}
