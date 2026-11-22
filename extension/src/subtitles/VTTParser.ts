import { SubtitleParseError } from "./SubtitleParseError";
import type { SubtitleCue, SubtitleParserOptions, SubtitleTrack } from "./models";
import {
  createTrack,
  normalizeCueText,
  normalizeSubtitleSource,
  parseTimestamp,
  uniqueCueId,
} from "./parser-utils";


const VTT_TIMING_PATTERN =
  /^((?:\d{1,3}:)?\d{1,2}:\d{2}[.]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d{2}[.]\d{1,3})(?:\s+.*)?$/;


export class VTTParser {
  parse(input: string, options: SubtitleParserOptions): SubtitleTrack {
    const normalized = normalizeSubtitleSource(input);
    const lines = normalized.split("\n");

    if (!/^WEBVTT(?:[ \t].*)?$/.test(lines[0]?.trim() ?? "")) {
      throw new SubtitleParseError("Missing WEBVTT header", "WebVTT", 1);
    }

    let cursor = 1;
    while (cursor < lines.length && lines[cursor].trim() !== "") {
      cursor += 1;
    }

    const usedIds = new Map<string, number>();
    const cues: SubtitleCue[] = [];

    while (cursor < lines.length) {
      while (cursor < lines.length && lines[cursor].trim() === "") {
        cursor += 1;
      }
      if (cursor >= lines.length) break;

      const blockStart = cursor;
      const block: string[] = [];
      while (cursor < lines.length && lines[cursor].trim() !== "") {
        block.push(lines[cursor]);
        cursor += 1;
      }

      const firstLine = block[0]?.trim() ?? "";
      if (
        firstLine === "STYLE" ||
        firstLine === "REGION" ||
        firstLine === "NOTE" ||
        firstLine.startsWith("NOTE ")
      ) {
        continue;
      }

      const timingIndex = block.findIndex((line) => line.includes("-->"));
      if (timingIndex < 0) {
        throw new SubtitleParseError(
          "WebVTT cue is missing a timing line",
          "WebVTT",
          blockStart + 1,
        );
      }

      const timingLineNumber = blockStart + timingIndex + 1;
      const match = VTT_TIMING_PATTERN.exec(block[timingIndex].trim());
      if (!match) {
        throw new SubtitleParseError(
          "Invalid WebVTT timing line",
          "WebVTT",
          timingLineNumber,
        );
      }

      const start = parseTimestamp(match[1], "WebVTT", timingLineNumber);
      const end = parseTimestamp(match[2], "WebVTT", timingLineNumber);
      if (end <= start) {
        throw new SubtitleParseError(
          "Subtitle cue must end after it starts",
          "WebVTT",
          timingLineNumber,
        );
      }

      const sourceId = timingIndex > 0 ? block[timingIndex - 1] : undefined;
      const original = normalizeCueText(block.slice(timingIndex + 1));
      if (!original) {
        throw new SubtitleParseError(
          "Subtitle cue contains no text",
          "WebVTT",
          timingLineNumber + 1,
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
