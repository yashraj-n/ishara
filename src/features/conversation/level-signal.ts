/**
 * Microphone level updates (~20 per second) delivered straight to the meter that draws them, so
 * they do not re-render the whole conversation screen.
 */
export interface LevelSignal {
  readonly emit: (rms: number) => void;
  readonly subscribe: (listener: (rms: number) => void) => () => void;
}

export function createLevelSignal(): LevelSignal {
  const listeners = new Set<(rms: number) => void>();

  return {
    emit: (rms) => {
      for (const listener of listeners) {
        listener(rms);
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}
