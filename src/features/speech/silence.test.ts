import { describe, expect, it } from "vitest";

import { createSilenceDetector } from "./silence.ts";

const options = { threshold: 0.1, minSpeechMs: 200, silenceMs: 500 };

function feed(levels: ReadonlyArray<number>, frameMs = 100): Array<boolean> {
  const detector = createSilenceDetector(options);

  return levels.map((level) => detector.push(level, frameMs));
}

describe("createSilenceDetector", () => {
  it("ends after enough speech followed by enough silence", () => {
    const results = feed([0.2, 0.2, 0, 0, 0, 0, 0, 0]);

    expect(results.indexOf(true)).toBe(6);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("ignores leading silence", () => {
    expect(feed([0, 0, 0, 0, 0, 0, 0, 0]).some(Boolean)).toBe(false);
  });

  it("ignores blips shorter than the minimum speech", () => {
    expect(feed([0.2, 0, 0, 0, 0, 0, 0]).some(Boolean)).toBe(false);
  });

  it("resets the silence run when speech resumes", () => {
    const results = feed([0.2, 0.2, 0, 0, 0, 0.2, 0, 0, 0, 0, 0]);

    expect(results.indexOf(true)).toBe(10);
  });
});
