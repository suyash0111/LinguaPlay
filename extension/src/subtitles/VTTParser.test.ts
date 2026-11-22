import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { SubtitleParseError } from "./SubtitleParseError";
import { VTTParser } from "./VTTParser";


const fixture = readFileSync(
  resolve(process.cwd(), "../tests/fixtures/sample_de.vtt"),
  "utf8",
);
const expectedCues = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "../tests/fixtures/expected_cues.json"),
    "utf8",
  ),
) as Array<{ start: number; end: number; original: string }>;


describe("VTTParser", () => {
  const parser = new VTTParser();

  it("parses identifiers, settings, metadata, markup, and entities", () => {
    const track = parser.parse(fixture, {
      trackId: "fixture-vtt",
      language: "de",
      source: "fixture",
    });

    expect(track.cues.map(({ start, end, original }) => ({ start, end, original }))).toEqual(
      expectedCues,
    );
    expect(track.cues[0].id).toBe("fixture-vtt:intro");
  });

  it("supports WebVTT timestamps without an hour component", () => {
    const track = parser.parse(
      `WEBVTT\n\n01:02.250 --> 01:04.000\nShort timestamp`,
      { trackId: "short", language: "en", source: "test" },
    );

    expect(track.cues[0]).toMatchObject({ start: 62.25, end: 64 });
  });

  it("requires a WebVTT header", () => {
    expect(() =>
      parser.parse(`00:00.000 --> 00:01.000\nMissing header`, {
        trackId: "invalid",
        language: "en",
        source: "test",
      }),
    ).toThrow(SubtitleParseError);
  });
});
