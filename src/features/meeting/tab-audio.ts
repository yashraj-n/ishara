/** Meeting mode needs tab-audio capture and floating windows: Chrome or Edge on a computer. */
export function meetingModeSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.documentPictureInPicture !== undefined &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function"
  );
}

/**
 * Asks the person to share the browser tab their meeting runs in, with its sound. Call it
 * synchronously from a click: the browser only shows the picker during a user gesture. The
 * meeting keeps playing out loud; only a copy of the audio is captured.
 */
export async function captureTabAudio(): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    // Chrome requires video; a tab at 1 fps keeps it cheap (the picture is never shown).
    video: { displaySurface: "browser", frameRate: 1 },
    audio: true,
    preferCurrentTab: false,
    selfBrowserSurface: "exclude",
    surfaceSwitching: "include",
    systemAudio: "exclude",
    monitorTypeSurfaces: "exclude",
  });

  if (stream.getAudioTracks().length === 0) {
    for (const track of stream.getTracks()) {
      track.stop();
    }

    throw new Error(
      "That share has no sound. Share the meeting's Chrome tab and keep “Also share tab audio” on.",
    );
  }

  return stream;
}
