import type { PlaybackRequest } from "@/features/avatar/SignAvatar.tsx";

export interface QueuedSentence {
  readonly utteranceId: number;
  readonly request: PlaybackRequest;
  /** What is being signed, shown as the caption while it plays. */
  readonly caption: string;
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

/** Sentences play one at a time, in the order they were spoken. */
export function signQueueReducer(state: SignQueueState, action: SignQueueAction): SignQueueState {
  switch (action.type) {
    case "enqueue": {
      return state.current === null
        ? { current: action.sentence, waiting: [] }
        : { ...state, waiting: [...state.waiting, action.sentence] };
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
