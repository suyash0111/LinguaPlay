import type { SubtitleCue } from "../subtitles/models";
import type { WordLookupResult, WordSelection } from "./wordLookup";

export interface VocabularyDraft {
  surface: string;
  lemma: string | null;
  meanings: string[];
  meaning_source: WordLookupResult["meaning_source"];
  sentence: string;
  translation: string | null;
  platform: string;
  media_id: string | null;
  video_title: string;
  video_url: string | null;
  timestamp_ms: number;
  word_start: number;
}

export interface SavedVocabulary extends VocabularyDraft {
  id: number;
  saved_at: string;
}

export interface VocabularyItem extends SavedVocabulary {
  seen_count: number;
}

export interface VocabularyPage {
  entries: VocabularyItem[];
  next_before_id: number | null;
}

export type SaveVocabulary = (draft: VocabularyDraft) => Promise<void>;

export type SaveWord = (selection: WordSelection, result: WordLookupResult, cue: SubtitleCue) => Promise<void>;

export interface SaveVocabularyRequest {
  type: "LINGUAPLAY_SAVE_VOCABULARY";
  draft: VocabularyDraft;
}

export type SaveVocabularyResponse = { ok: true } | { ok: false; error: string };
