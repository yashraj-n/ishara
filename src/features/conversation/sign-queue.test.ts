import { describe, expect, it } from "vitest";

import { REST_POSE } from "@/features/signing/clips/rest.ts";
import { buildTimeline } from "@/features/signing/timeline.ts";

import type { QueuedSentence } from "./sign-queue.ts";
import { EMPTY_QUEUE, MAX_LIVE_WAITING, catchUpRate, signQueueReducer } from "./sign-queue.ts";

const sentence = (utteranceId: number, live = false): QueuedSentence => ({
  utteranceId,
  request: { id: utteranceId * 10, timeline: buildTimeline([], REST_POSE, { transition: 0.3 }) },
  caption: `sentence ${utteranceId}`,
  live,
});

const enqueueAll = (items: ReadonlyArray<QueuedSentence>) =>
  items.reduce(
    (state, item) => signQueueReducer(state, { type: "enqueue", sentence: item }),
    EMPTY_QUEUE,
  );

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

  it("skips the oldest waiting live pieces so signing stays close to the speaker", () => {
    const state = enqueueAll([1, 2, 3, 4, 5, 6].map((id) => sentence(id, true)));

    expect(state.current?.utteranceId).toBe(1);
    expect(state.waiting.map((item) => item.utteranceId)).toEqual([4, 5, 6]);
    expect(state.waiting).toHaveLength(MAX_LIVE_WAITING);
  });

  it("never skips typed messages", () => {
    const state = enqueueAll([
      sentence(1, true),
      sentence(2),
      sentence(3, true),
      sentence(4, true),
      sentence(5, true),
      sentence(6, true),
    ]);

    expect(state.waiting.map((item) => item.utteranceId)).toEqual([2, 4, 5, 6]);
  });

  it("speeds up while live pieces wait, up to double speed", () => {
    expect(catchUpRate(EMPTY_QUEUE)).toBe(1);
    expect(catchUpRate(enqueueAll([sentence(1, true), sentence(2, true)]))).toBe(1.25);
    expect(catchUpRate(enqueueAll([sentence(1), sentence(2), sentence(3)]))).toBe(1);
    expect(
      catchUpRate(enqueueAll([1, 2, 3, 4, 5, 6, 7].map((id) => sentence(id, true)))),
    ).toBeLessThanOrEqual(2);
  });
});
