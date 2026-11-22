export type SubtitleFormat = "SRT" | "WebVTT";


export class SubtitleParseError extends Error {
  constructor(
    message: string,
    readonly format: SubtitleFormat,
    readonly line?: number,
  ) {
    super(line === undefined ? message : `${message} (line ${line})`);
    this.name = "SubtitleParseError";
  }
}

