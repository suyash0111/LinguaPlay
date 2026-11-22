import { SubtitleParseError, type SubtitleFormat } from "./SubtitleParseError";
import type {
  SubtitleCue,
  SubtitleParserOptions,
  SubtitleTrack,
} from "./models";


const TIMESTAMP_PATTERN = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/;

export function normalizeSubtitleSource(input: string): string {
  return input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function parseTimestamp(
  value: string,
  format: SubtitleFormat,
  line?: number,
): number {
  const match = TIMESTAMP_PATTERN.exec(value.trim());
  if (!match) {
    throw new SubtitleParseError(`Invalid timestamp: ${value}`, format, line);
  }

  const [, hourPart, minutePart, secondPart, fractionPart] = match;
  const hours = Number(hourPart ?? 0);
  const minutes = Number(minutePart);
  const seconds = Number(secondPart);
  const milliseconds = Number(fractionPart.padEnd(3, "0"));

  if (minutes > 59 || seconds > 59) {
    throw new SubtitleParseError(`Invalid timestamp: ${value}`, format, line);
  }

  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

export function normalizeCueText(lines: string[]): string {
  return decodeEntities(lines.join("\n").replace(/<[^>]*>/g, ""))
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function createTrack(
  options: SubtitleParserOptions,
  cues: SubtitleCue[],
): SubtitleTrack {
  return {
    id: options.trackId,
    language: options.language,
    source: options.source,
    cues: cues
      .map((cue, originalIndex) => ({ cue, originalIndex }))
      .sort(
        (left, right) =>
          left.cue.start - right.cue.start ||
          left.cue.end - right.cue.end ||
          left.originalIndex - right.originalIndex,
      )
      .map(({ cue }) => cue),
  };
}

export function uniqueCueId(
  trackId: string,
  sourceId: string | undefined,
  sourceIndex: number,
  usedIds: Map<string, number>,
): string {
  const label = sourceId?.trim() || String(sourceIndex + 1);
  const baseId = `${trackId}:${label}`;
  let candidate = baseId;
  let suffix = usedIds.get(baseId) ?? 2;
  while (usedIds.has(candidate)) {
    candidate = `${baseId}:${suffix}`;
    suffix += 1;
  }
  usedIds.set(candidate, 2);
  usedIds.set(baseId, suffix);
  return candidate;
}

function decodeEntities(value: string): string {
  const namedEntities: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    nbsp: "\u00A0",
    quot: '"',
  };

  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|apos|gt|lt|nbsp|quot);/gi,
    (entity, code: string) => {
      if (code.startsWith("#x") || code.startsWith("#X")) {
        return safeCodePoint(Number.parseInt(code.slice(2), 16), entity);
      }
      if (code.startsWith("#")) {
        return safeCodePoint(Number.parseInt(code.slice(1), 10), entity);
      }
      return namedEntities[code.toLowerCase()] ?? entity;
    },
  );
}

function safeCodePoint(value: number, fallback: string): string {
  try {
    return Number.isFinite(value) ? String.fromCodePoint(value) : fallback;
  } catch {
    return fallback;
  }
}

