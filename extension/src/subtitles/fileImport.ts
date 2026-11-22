import type { SubtitleTrack } from "./models";
import { SRTParser } from "./SRTParser";
import { VTTParser } from "./VTTParser";

export const MAX_SUBTITLE_FILE_BYTES = 2 * 1024 * 1024;

export function parseSubtitleFile(filename: string, text: string): SubtitleTrack {
  const extension = /\.(srt|vtt)$/i.exec(filename)?.[1].toLowerCase();
  if (!extension) throw new Error("Choose an .srt or .vtt subtitle file.");
  if (text.length > MAX_SUBTITLE_FILE_BYTES) {
    throw new Error("Choose a subtitle file no larger than 2 MiB.");
  }

  const parser = extension === "srt" ? new SRTParser() : new VTTParser();
  const track = parser.parse(text, {
    trackId: `file:${filename}`,
    language: "und",
    source: "subtitle-file",
  });
  if (track.cues.length === 0) throw new Error("The subtitle file contains no timed cues.");
  return track;
}
