import { z } from "zod";

import type { SignClip } from "./clip.ts";
import { landmarkClipSchema, toSignClip } from "./retarget/landmark-clip.ts";
import type { RestRig } from "./retarget/rig.ts";

const signEntrySchema = z.object({
  id: z.string(),
  gloss: z.string(),
  /** English words and phrases this sign stands for. */
  english: z.array(z.string()),
  duration: z.number(),
});

export type SignEntry = z.infer<typeof signEntrySchema>;

/**
 * Loads the sign index and individual sign clips from `/signs`, retargets them onto the
 * current avatar and caches the result.
 */
export function createSignLibrary(rig: RestRig, baseUrl = "/signs") {
  const clips = new Map<string, Promise<SignClip>>();

  async function fetchJson(path: string) {
    const response = await fetch(`${baseUrl}/${path}`);

    if (!response.ok) {
      throw new Error(`Could not load ${baseUrl}/${path} (${response.status}).`);
    }

    // Validated by the caller's zod schema.
    const body: unknown = await response.json();

    return body;
  }

  return {
    rootRotation: rig.rootRotation,

    async index(): Promise<ReadonlyArray<SignEntry>> {
      return z.array(signEntrySchema).parse(await fetchJson("index.json"));
    },

    clip(id: string): Promise<SignClip> {
      let clip = clips.get(id);

      if (clip === undefined) {
        clip = fetchJson(`${encodeURIComponent(id)}.json`).then((body) =>
          toSignClip(landmarkClipSchema.parse(body), rig),
        );
        clips.set(id, clip);
        // Forget failures so a later request can retry.
        clip.catch(() => clips.delete(id));
      }

      return clip;
    },
  };
}

export type SignLibrary = ReturnType<typeof createSignLibrary>;
