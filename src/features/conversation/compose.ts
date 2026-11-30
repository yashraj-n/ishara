import type { SignClip } from "@/features/signing/clip.ts";
import { fingerspellClip } from "@/features/signing/fingerspell.ts";
import type { SignLibrary } from "@/features/signing/library.ts";
import { applyNonManual } from "@/features/signing/non-manual.ts";
import type { SignToken, Translation } from "@/features/translation/types.ts";

/** Loads the clip for each token (a sign that fails to load is spelled out rather than dropped). */
export async function composeTokens(
  tokens: ReadonlyArray<SignToken>,
  library: SignLibrary,
): Promise<Array<SignClip>> {
  return Promise.all(
    tokens.map((token) =>
      token.kind === "sign"
        ? library.clip(token.id).catch(() => fingerspellClip(token.id, library.rootRotation))
        : Promise.resolve(fingerspellClip(token.text, library.rootRotation)),
    ),
  );
}

/** Turns a translation into the clips the avatar plays, in order, with facial grammar applied. */
export async function composeUtterance(
  translation: Translation,
  library: SignLibrary,
): Promise<Array<SignClip>> {
  return applyNonManual(await composeTokens(translation.tokens, library), translation.nonManual);
}
