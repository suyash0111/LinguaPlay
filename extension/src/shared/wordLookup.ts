export interface WordSelection {
  text: string;
  start: number;
  end: number;
}

export interface WordLookupResult {
  surface: string;
  lemma: string | null;
  part_of_speech: string | null;
  morphology: Record<string, string>;
  meanings: string[];
  meaning_source: "freedict" | "machine" | null;
}

export type LookupWord = (selection: WordSelection) => Promise<WordLookupResult>;

export interface LookupWordRequest {
  type: "LINGUAPLAY_LOOKUP_WORD";
  selection: WordSelection;
}

export type LookupWordResponse =
  | { ok: true; result: WordLookupResult }
  | { ok: false; error: string };
