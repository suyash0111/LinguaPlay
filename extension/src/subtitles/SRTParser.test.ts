import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { SubtitleParseError } from "./SubtitleParseError";
import { SRTParser } from "./SRTParser";


const fixture = readFileSync(
  resolve(process.cwd(), "../tests/fixtures/sample.srt"),
  "utf8",
);
const expectedCues = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "../tests/fixtures/expected_cues.json"),
    "utf8",
  ),
) as Array<{ start: number; end: number; original: string }>;


describe("SRTParser", () => {
  const parser = new SRTParser();

  it("normalizes a realistic SRT fixture into universal cues", () => {
    const track = parser.parse(fixture, {
      trackId: "fixture-srt",
      language: "de",
      source: "fixture",
    });

    expect(track).toMatchObject({
      id: "fixture-srt",
      language: "de",
      source: "fixture",
    });
    expect(track.cues.map(({ start, end, original }) => ({ start, end, original }))).toEqual(
      expectedCues,
    );
    expect(new Set(track.cues.map((cue) => cue.id)).size).toBe(3);
  });

  it("sorts cues deterministically when source blocks are out of order", () => {
    const track = parser.parse(
      `2\n00:00:05,000 --> 00:00:06,000\nLater\n\n1\n00:00:01,000 --> 00:00:02,000\nEarlier`,
      { trackId: "unordered", language: "en", source: "test" },
    );

    expect(track.cues.map((cue) => cue.original)).toEqual(["Earlier", "Later"]);
  });

  it("rejects invalid cue ranges with a typed parse error", () => {
    expect(() =>
      parser.parse(`1\n00:00:03,000 --> 00:00:02,000\nInvalid`, {
        trackId: "invalid",
        language: "en",
        source: "test",
      }),
    ).toThrow(SubtitleParseError);
  });

  it("reports the source line after extra blank lines", () => {
    expect(() => parser.parse(
      "1\n00:00:01,000 --> 00:00:02,000\nFirst\n\n\n\n2\nBad --> timing",
      { trackId: "lines", language: "en", source: "test" },
    )).toThrow("Invalid SRT timing line (line 8)");
  });
});
