import type { WordLookupResult, WordSelection } from "../shared/wordLookup";
import type { SavedVocabulary, VocabularyDraft, VocabularyPage } from "../shared/vocabulary";
import type { PlaybackShortcutKeys } from "../shared/learningPlayback";
import type { SpokenLanguage, TranscriptionJob } from "../shared/transcription";
import { oppositeLanguage, type TranslationLanguage } from "../shared/translation";

export interface BackendHealth {
  status: "ok" | "degraded";
  version: string;
  database: {
    status: "ready" | "unavailable";
  };
}


export class BackendClient {
  constructor(private readonly baseUrl = "http://127.0.0.1:8765") {}

  async health(signal?: AbortSignal): Promise<BackendHealth> {
    const response = await fetch(`${this.baseUrl}/health`, { signal });
    if (!response.ok) {
      throw new Error(`Backend returned HTTP ${response.status}.`);
    }
    return (await response.json()) as BackendHealth;
  }

  startTranscription(file: File, signal: AbortSignal, liveLanguage?: SpokenLanguage): Promise<TranscriptionJob> {
    const query = new URLSearchParams();
    if (liveLanguage) query.set("live", "true");
    if (liveLanguage && liveLanguage !== "auto") query.set("language", liveLanguage);
    return this.transcriptionRequest(liveLanguage ? `?${query}` : "", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
      signal,
    });
  }

  readTranscription(id: string, signal: AbortSignal): Promise<TranscriptionJob> {
    return this.transcriptionRequest(`/${encodeURIComponent(id)}`, { signal });
  }

  async warmSpeech(signal: AbortSignal): Promise<void> {
    await fetch(`${this.baseUrl}/transcription/warm-up`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal,
    });
  }

  async transcribeWindow(audio: File, signal: AbortSignal, language: SpokenLanguage = "auto") {
    // Let the bounded upload return its job ID so a concurrent stop can cancel it.
    signal.throwIfAborted();
    let job = await this.startTranscription(audio, AbortSignal.timeout(8_000), language);
    const id = job.id;
    try {
      signal.throwIfAborted();
      while (["queued", "transcribing", "cancelling"].includes(job.status)) {
        signal.throwIfAborted();
        job = await this.readTranscription(id, signal);
        if (job.status === "queued" || job.status === "transcribing" || job.status === "cancelling") {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
      if (job.status === "complete" && job.track) return job.track;
      if (job.error === "No speech was detected in this file.") return null;
      throw new Error(job.error || "Local speech recognition stopped.");
    } finally {
      if (signal.aborted) void this.cancelTranscription(id).catch(() => undefined);
    }
  }

  async cancelTranscription(id: string): Promise<void> {
    await this.transcriptionRequest(`/${encodeURIComponent(id)}`, {
      method: "DELETE", signal: AbortSignal.timeout(8_000),
    });
  }

  private async transcriptionRequest(path: string, options: RequestInit): Promise<TranscriptionJob> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/transcription${path}`, options);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new Error("Connect to the local LinguaPlay backend to generate subtitles.");
    }
    if (response.status === 404 && options.method === "POST") {
      throw new Error("Restart the local backend to enable subtitle generation.");
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(typeof result?.detail === "string" ? result.detail : "Could not generate subtitles.");
    }
    if (!result?.id || !result.status) throw new Error("Invalid response from local speech recognition.");
    return result as TranscriptionJob;
  }

  async lookupGerman(selection: WordSelection): Promise<WordLookupResult> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/dictionary/lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selection),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new Error("Word lookup timed out. Try again.");
      }
      throw new Error("Start the local LinguaPlay backend and try again.");
    }
    if (response.status === 404) throw new Error("Restart the backend to enable word lookup.");
    if (response.status === 422) throw new Error("This subtitle word could not be analyzed.");
    if (!response.ok) throw new Error("Local word lookup failed. Try again.");
    return await response.json() as WordLookupResult;
  }

  async saveVocabulary(draft: VocabularyDraft): Promise<void> {
    await this.vocabularyRequest("/vocabulary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
  }

  async listVocabulary(beforeId?: number): Promise<VocabularyPage> {
    return this.vocabularyRequest<VocabularyPage>(`/vocabulary${beforeId ? `?before_id=${beforeId}` : ""}`);
  }

  async listVocabularyContexts(id: number, beforeId?: number): Promise<SavedVocabulary[]> {
    return this.vocabularyRequest<SavedVocabulary[]>(
      `/vocabulary/${id}/contexts${beforeId ? `?before_id=${beforeId}` : ""}`,
    );
  }

  async checkCueVocabulary(text: string): Promise<boolean> {
    const result = await this.playbackRequest<{ unknown: boolean | null }>("/vocabulary/check-cue", "POST", { text });
    if (typeof result.unknown !== "boolean") throw new Error("The local German model is unavailable.");
    return result.unknown;
  }

  async loadPlaybackShortcuts(): Promise<PlaybackShortcutKeys | null> {
    return this.playbackRequest<PlaybackShortcutKeys | null>("/settings/playback-shortcuts");
  }

  async savePlaybackShortcuts(keys: PlaybackShortcutKeys): Promise<void> {
    await this.playbackRequest("/settings/playback-shortcuts", "PUT", keys);
  }

  private async playbackRequest<T>(path: string, method = "GET", payload?: object): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error("The local backend could not complete the playback request.");
    return await response.json() as T;
  }

  private async vocabularyRequest<T>(path: string, options?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { ...options, signal: AbortSignal.timeout(8000) });
    } catch {
      throw new Error("Connect to the local LinguaPlay backend and try again.");
    }
    if (response.status === 404) throw new Error("Restart the backend to enable vocabulary.");
    if (response.status === 422) throw new Error("The word or its subtitle context could not be saved.");
    if (!response.ok) throw new Error("Local vocabulary is unavailable. Try again.");
    return await response.json() as T;
  }

  async translateSubtitles(source: TranslationLanguage, texts: string[], signal?: AbortSignal): Promise<string[]> {
    const translations: string[] = [];
    for (let start = 0; start < texts.length; start += 32) {
      const batch = texts.slice(start, start + 32);
      let response: Response;
      try {
        response = await fetch(`${this.baseUrl}/translate/batch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source, target: oppositeLanguage(source), texts: batch }),
          signal: signal ?? AbortSignal.timeout(120_000),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "TimeoutError") {
          throw new Error("Local translation timed out. Try again.");
        }
        throw new Error("Start the local LinguaPlay backend, then try again.");
      }
      if (response.status === 404) {
        throw new Error("Restart the backend to load the translation endpoints.");
      }
      if (response.status === 422) {
        throw new Error("Translation requires nonempty cues of up to 2,048 characters.");
      }
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof result?.detail === "string"
          ? result.detail : `Translation returned HTTP ${response.status}.`);
      }
      if (!Array.isArray(result?.translations) || result.translations.length !== batch.length ||
          result.translations.some((text: unknown) => typeof text !== "string" || !text.trim())) {
        throw new Error("The backend returned an incomplete translation.");
      }
      translations.push(...result.translations);
    }
    return translations;
  }
}

