import type { SignClip } from "@/features/signing/clip.ts";
import { fingerspellClip } from "@/features/signing/fingerspell.ts";
import type { SignLibrary } from "@/features/signing/library.ts";
import { applyNonManual } from "@/features/signing/non-manual.ts";
import type { Translation } from "@/features/translation/types.ts";

/** Turns a translation into the clips the avatar plays, in order. */
export async function composeUtterance(
  translation: Translation,
  library: SignLibrary,
): Promise<Array<SignClip>> {
  const clips = await Promise.all(
    translation.tokens.map((token) =>
      token.kind === "sign"
        ? // A sign that fails to load is spelled out rather than dropped.
          library.clip(token.id).catch(() => fingerspellClip(token.id))
        : Promise.resolve(fingerspellClip(token.text)),
    ),
  );

  return applyNonManual(clips, translation.nonManual);
}
