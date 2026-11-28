// Browser APIs Meeting mode uses that TypeScript's DOM types do not cover yet (Chrome/Edge only).

/** https://wicg.github.io/document-picture-in-picture/ */
interface DocumentPictureInPictureOptions {
  readonly width?: number;
  readonly height?: number;
  readonly disallowReturnToOpener?: boolean;
}

interface DocumentPictureInPicture extends EventTarget {
  readonly window: Window | null;
  requestWindow(options?: DocumentPictureInPictureOptions): Promise<Window>;
}

interface Window {
  readonly documentPictureInPicture?: DocumentPictureInPicture;
  /** Each window has its own constructor; observers only fire while their own window renders. */
  readonly ResizeObserver: typeof ResizeObserver;
}

/** https://w3c.github.io/mediacapture-screen-share/#displaymediastreamoptions */
interface DisplayMediaStreamOptions {
  readonly preferCurrentTab?: boolean;
  readonly selfBrowserSurface?: "include" | "exclude";
  readonly surfaceSwitching?: "include" | "exclude";
  readonly systemAudio?: "include" | "exclude";
  readonly monitorTypeSurfaces?: "include" | "exclude";
}
