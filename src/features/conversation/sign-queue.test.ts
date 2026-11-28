import { describe, expect, it } from "vitest";

import { REST_POSE } from "@/features/signing/clips/rest.ts";
import { buildTimeline } from "@/features/signing/timeline.ts";

import type { QueuedSentence } from "./sign-queue.ts";
import { EMPTY_QUEUE, signQueueReducer } from "./sign-queue.ts";

const sentence = (utteranceId: number): QueuedSentence => ({
  utteranceId,
  request: { id: utteranceId * 10, timeline: buildTimeline([], REST_POSE, { transition: 0.3 }) },
  caption: `sentence ${utteranceId}`,
});

describe("signQueueReducer", () => {
  it("plays the first sentence immediately and queues the rest", () => {
    const state = [1, 2, 3].reduce(
      (current, id) => signQueueReducer(current, { type: "enqueue", sentence: sentence(id) }),
      EMPTY_QUEUE,
    );

    expect(state.current?.utteranceId).toBe(1);
    expect(state.waiting.map((item) => item.utteranceId)).toEqual([2, 3]);
  });

  it("moves to the next sentence when the current one finishes", () => {
    let state = signQueueReducer(EMPTY_QUEUE, { type: "enqueue", sentence: sentence(1) });

    state = signQueueReducer(state, { type: "enqueue", sentence: sentence(2) });
    state = signQueueReducer(state, { type: "finished", requestId: 10 });

    expect(state.current?.utteranceId).toBe(2);
    expect(state.waiting).toEqual([]);

    state = signQueueReducer(state, { type: "finished", requestId: 20 });

    expect(state.current).toBeNull();
  });

  it("ignores a finish report for a sentence that is no longer playing", () => {
    const state = signQueueReducer(EMPTY_QUEUE, { type: "enqueue", sentence: sentence(1) });

    expect(signQueueReducer(state, { type: "finished", requestId: 999 })).toBe(state);
  });

  it("replays immediately, dropping the queue", () => {
    let state = signQueueReducer(EMPTY_QUEUE, { type: "enqueue", sentence: sentence(1) });

    state = signQueueReducer(state, { type: "enqueue", sentence: sentence(2) });
    state = signQueueReducer(state, { type: "playNow", sentence: sentence(3) });

    expect(state.current?.utteranceId).toBe(3);
    expect(state.waiting).toEqual([]);
  });
});
