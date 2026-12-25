export type SpokenLanguage = "auto" | "de" | "en";

export interface TranscribedSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptionResult {
  language: string;
  segments: TranscribedSegment[];
}

export type TranscriptionStatus = "queued" | "transcribing" | "cancelling" | "complete" | "failed" | "cancelled";

export interface TranscriptionJob {
  id: string;
  status: TranscriptionStatus;
  track: TranscriptionResult | null;
  error: string | null;
}
