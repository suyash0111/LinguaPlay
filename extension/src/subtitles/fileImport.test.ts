import { MAX_SUBTITLE_FILE_BYTES, parseSubtitleFile } from "./fileImport";

describe("parseSubtitleFile", () => {
  it.each([
    ["Lesson.SRT", "\uFEFF1\r\n00:00:01,125 --> 00:00:02,375\r\n<i>Hello</i>"],
    ["Lesson.vtt", "WEBVTT\n\n00:01.125 --> 00:02.375\n<i>Hello</i>"],
  ])("imports %s with millisecond precision", (filename, content) => {
    expect(parseSubtitleFile(filename, content)).toMatchObject({
      language: "und",
      source: "subtitle-file",
      cues: [{ start: 1.125, end: 2.375, original: "Hello" }],
    });
  });

  it("rejects unsupported, oversized, empty, and malformed files", () => {
    expect(() => parseSubtitleFile("video.txt", "")).toThrow(".srt or .vtt");
    expect(() => parseSubtitleFile("large.vtt", "x".repeat(MAX_SUBTITLE_FILE_BYTES + 1)))
      .toThrow("2 MiB");
    expect(() => parseSubtitleFile("empty.vtt", "WEBVTT\n")).toThrow("no timed cues");
    expect(() => parseSubtitleFile("broken.srt", "1\nOops")).toThrow("timing line");
  });
});
