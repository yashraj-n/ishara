import type { PlaybackRequest } from "@/features/avatar/SignAvatar.tsx";

export interface QueuedSentence {
  readonly utteranceId: number;
  readonly request: PlaybackRequest;
  /** What is being signed, shown as the caption while it plays. */
  readonly caption: string;
  /**
   * A piece of live speech. When live pieces pile up the avatar speeds up, and past a limit the
   * oldest waiting ones are skipped so signing stays close to the speaker. Typed messages are
   * never skipped.
   */
  readonly live: boolean;
}

export interface SignQueueState {
  readonly current: QueuedSentence | null;
  readonly waiting: ReadonlyArray<QueuedSentence>;
}

export type SignQueueAction =
  | { readonly type: "enqueue"; readonly sentence: QueuedSentence }
  /** Plays now, dropping whatever was playing or waiting (used for replay). */
  | { readonly type: "playNow"; readonly sentence: QueuedSentence }
  | { readonly type: "finished"; readonly requestId: number };

export const EMPTY_QUEUE: SignQueueState = { current: null, waiting: [] };

/** Live pieces allowed to wait; older ones beyond this are skipped. */
export const MAX_LIVE_WAITING = 3;

/** Extra playback rate per waiting live piece, and the most it adds up to. */
const CATCH_UP_STEP = 0.25;
const MAX_CATCH_UP = 1;

/** Drops the oldest waiting live pieces until at most `MAX_LIVE_WAITING` remain. */
function trimLive(waiting: ReadonlyArray<QueuedSentence>): ReadonlyArray<QueuedSentence> {
  let excess = waiting.filter((item) => item.live).length - MAX_LIVE_WAITING;

  if (excess <= 0) {
    return waiting;
  }

  return waiting.filter((item) => {
    if (item.live && excess > 0) {
      excess -= 1;

      return false;
    }

    return true;
  });
}

/** Playback-rate multiplier that lets the avatar catch up when live speech piles up. */
export function catchUpRate(state: SignQueueState): number {
  const liveWaiting = state.waiting.filter((item) => item.live).length;

  return 1 + Math.min(MAX_CATCH_UP, liveWaiting * CATCH_UP_STEP);
}

/** Sentences play one at a time, in the order they were spoken. */
export function signQueueReducer(state: SignQueueState, action: SignQueueAction): SignQueueState {
  switch (action.type) {
    case "enqueue": {
      return state.current === null
        ? { current: action.sentence, waiting: [] }
        : { ...state, waiting: trimLive([...state.waiting, action.sentence]) };
    }
    case "playNow": {
      return { current: action.sentence, waiting: [] };
    }
    case "finished": {
      if (state.current?.request.id !== action.requestId) {
        return state;
      }

      const [next = null, ...rest] = state.waiting;

      return { current: next, waiting: rest };
    }
  }
}
