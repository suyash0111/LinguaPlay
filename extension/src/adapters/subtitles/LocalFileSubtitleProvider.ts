import type { TranscriptionResult } from "../../shared/transcription";
import type { SubtitleTrack } from "../../subtitles/models";
import { createTrack } from "../../subtitles/parser-utils";
import type { SubtitleProvider } from "./SubtitleProvider";

export const localFileSubtitleProvider: SubtitleProvider = {
  name: "Local subtitle file",
  isAvailable: () => true,
  discoverTracks: async () => [],
  loadTrack: async () => {
    throw new Error("Select an SRT or VTT file to load local subtitles.");
  },
};

export function normalizeTranscription(jobId: string, result: TranscriptionResult): SubtitleTrack {
  const trackId = `local-transcription:${jobId}`;
  const language = /^[a-z]{2,3}$/i.test(result.language) ? result.language.toLowerCase() : "und";
  const cues = result.segments.flatMap(({ start, end, text }, number) => {
    const original = text.trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= end || !original) return [];
    return [{ id: `${trackId}:${number + 1}`, start, end, original }];
  });
  if (!cues.length) throw new Error("Speech recognition returned no timed subtitles.");
  return createTrack({ trackId, language, source: "local-transcription" }, cues);
}
