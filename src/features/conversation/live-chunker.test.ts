import { describe, expect, it } from "vitest";

import { createLiveChunker } from "./live-chunker.ts";

describe("createLiveChunker", () => {
  it("holds the newest word back until the next one arrives", () => {
    const chunker = createLiveChunker();

    expect(chunker.push("hello", 0)).toEqual([]);
    expect(chunker.push("hello hello", 100)).toEqual([]);
    expect(chunker.push("hello hello hello", 200)).toEqual([]);
    expect(chunker.push("hello hello hello hello", 300)).toEqual(["hello hello hello"]);
  });

  it("keeps signing while the person keeps talking, without a pause", () => {
    const chunker = createLiveChunker();
    const words = "my mother is sick she has a fever since yesterday".split(" ");
    const sent: Array<string> = [];

    for (let count = 1; count <= words.length; count += 1) {
      sent.push(...chunker.push(words.slice(0, count).join(" "), count * 300));
    }

    expect(sent).toEqual(["my mother is", "sick she has", "a fever since"]);
    expect(chunker.finish(words.join(" "))).toBe("yesterday");
  });

  it("chunks Devanagari speech the same way (the LLM translates each chunk)", () => {
    const chunker = createLiveChunker();

    expect(chunker.push("माझी आई आजारी आहे", 0)).toEqual(["माझी आई आजारी"]);
    expect(chunker.finish("माझी आई आजारी आहे")).toBe("आहे");
  });

  it("sends at the end of a clause without waiting for a full chunk", () => {
    const chunker = createLiveChunker();

    expect(chunker.push("नमस्ते डॉक्टर, मेरी", 0)).toEqual(["नमस्ते डॉक्टर,"]);
    expect(chunker.push("नमस्ते डॉक्टर, मेरी माँ", 100)).toEqual([]);
  });

  it("flushes settled words when speech is slow", () => {
    const chunker = createLiveChunker();

    expect(chunker.push("water please", 0)).toEqual([]);
    expect(chunker.push("water please now", 1500)).toEqual(["water please"]);
  });

  it("never re-sends words a later partial rewrites", () => {
    const chunker = createLiveChunker();

    expect(chunker.push("I want to go", 0)).toEqual(["I want to"]);
    expect(chunker.push("Eye want two go home", 100)).toEqual([]);
    expect(chunker.finish("I want to go home.")).toBe("go home.");
  });

  it("returns nothing on finish when everything was already sent, then starts over", () => {
    const chunker = createLiveChunker();

    chunker.push("one two three four", 0);

    expect(chunker.finish("one two three")).toBeNull();
    expect(chunker.push("five six seven eight", 100)).toEqual(["five six seven"]);
  });
});
