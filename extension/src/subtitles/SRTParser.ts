import { SubtitleParseError } from "./SubtitleParseError";
import type { SubtitleCue, SubtitleParserOptions, SubtitleTrack } from "./models";
import {
  createTrack,
  normalizeCueText,
  normalizeSubtitleSource,
  parseTimestamp,
  uniqueCueId,
} from "./parser-utils";


const SRT_TIMING_PATTERN =
  /^(\d{1,3}:\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,3}:\d{1,2}:\d{2}[,.]\d{1,3})(?:\s+.*)?$/;


export class SRTParser {
  parse(input: string, options: SubtitleParserOptions): SubtitleTrack {
    const normalized = normalizeSubtitleSource(input).trim();
    if (!normalized) {
      return createTrack(options, []);
    }

    const blocks = normalized.split(/(\n{2,})/);
    const usedIds = new Map<string, number>();
    const cues: SubtitleCue[] = [];
    let nextLine = 1;
    for (let index = 0; index < blocks.length; index += 2) {
      const lines = blocks[index].split("\n");
      const blockLine = nextLine;
      nextLine += lines.length - 1 + (blocks[index + 1]?.length ?? 0);
      const timingIndex = lines.findIndex((line) => line.includes("-->"));
      const approximateLine = blockLine + timingIndex;

      if (timingIndex < 0) {
        throw new SubtitleParseError(
          "Subtitle cue is missing a timing line",
          "SRT",
          blockLine,
        );
      }
      if (timingIndex > 1) {
        throw new SubtitleParseError(
          "SRT timing line must follow at most one cue identifier",
          "SRT",
          approximateLine,
        );
      }

      const match = SRT_TIMING_PATTERN.exec(lines[timingIndex].trim());
      if (!match) {
        throw new SubtitleParseError(
          "Invalid SRT timing line",
          "SRT",
          approximateLine,
        );
      }

      const start = parseTimestamp(match[1], "SRT", approximateLine);
      const end = parseTimestamp(match[2], "SRT", approximateLine);
      if (end <= start) {
        throw new SubtitleParseError(
          "Subtitle cue must end after it starts",
          "SRT",
          approximateLine,
        );
      }

      const sourceId = timingIndex > 0 ? lines[timingIndex - 1] : undefined;
      const original = normalizeCueText(lines.slice(timingIndex + 1));
      if (!original) {
        throw new SubtitleParseError(
          "Subtitle cue contains no text",
          "SRT",
          approximateLine + 1,
        );
      }

      cues.push({
        id: uniqueCueId(options.trackId, sourceId, cues.length, usedIds),
        start,
        end,
        original,
      });
    }

    return createTrack(options, cues);
  }
}
