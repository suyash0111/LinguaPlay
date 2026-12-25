export interface SubtitleToken {
  surface: string;
  lemma?: string;
  partOfSpeech?: string;
  translation?: string;
}

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  original: string;
  language?: string;
  translation?: string;
  tokens?: SubtitleToken[];
}

export interface SubtitleTrack {
  id: string;
  language: string;
  source: string;
  cues: SubtitleCue[];
}

export type SubtitleDisplayMode = "original" | "translation" | "both" | "hidden";

export interface SubtitleAppearance {
  fontSize?: "auto" | "small" | "large";
  fontWeight?: "default" | "regular" | "bold";
  position?: "bottom" | "middle" | "top";
  background?: "dark" | "dim" | "solid" | "none";
  lineSpacing?: "standard" | "compact" | "wide";
  lineOrder?: "original-first" | "translation-first";
}

export interface SubtitleParserOptions {
  trackId: string;
  language: string;
  source: string;
}

