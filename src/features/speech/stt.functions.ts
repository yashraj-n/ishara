import { createServerFn } from "@tanstack/react-start";

/** Whether realtime streaming transcription (Sarvam) is configured. The client picks its mode from this. */
export const sttStreamingAvailable = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ readonly available: boolean }> => ({
    available: (process.env.SARVAM_API_KEY?.trim() ?? "") !== "",
  }),
);
