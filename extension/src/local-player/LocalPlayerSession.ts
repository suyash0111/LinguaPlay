import { localFileSubtitleProvider, normalizeTranscription } from "../adapters/subtitles/LocalFileSubtitleProvider";
import { LocalFileVideoAdapter } from "../adapters/video/LocalFileVideoAdapter";
import type { BackendClient } from "../api/BackendClient";
import type { TranscriptionStatus } from "../shared/transcription";
import { SubtitleSession } from "../subtitles/SubtitleSession";
import { MAX_SUBTITLE_FILE_BYTES } from "../subtitles/fileImport";

export interface LocalMedia {
  file: File;
  id: string;
}

export async function identifyLocalMedia(file: File): Promise<LocalMedia> {
  if (!file.size) throw new Error("The selected video file is empty.");
  const attributes = JSON.stringify([file.name, file.size, file.lastModified]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(attributes));
  const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { file, id: `local:${id}` };
}

export class LocalPlayerSession {
  readonly adapter: LocalFileVideoAdapter;
  readonly subtitles: SubtitleSession;
  private readonly source: string;
  private closed = false;
  private importRequest = 0;
  private generation: { controller: AbortController; id?: string } | null = null;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly media: LocalMedia,
    private readonly backend: BackendClient,
    onVocabularySaved: () => void,
  ) {
    this.adapter = new LocalFileVideoAdapter(video, media.file.name, media.id);
    this.subtitles = new SubtitleSession(
      this.adapter,
      localFileSubtitleProvider,
      undefined,
      video.ownerDocument,
      video.ownerDocument.defaultView ?? window,
      (selection) => this.backend.lookupGerman(selection),
      async (draft) => {
        await this.backend.saveVocabulary(draft);
        if (!this.closed) onVocabularySaved();
      },
      (cue) => this.backend.checkCueVocabulary(cue),
    );
    this.source = URL.createObjectURL(media.file);
    video.src = this.source;
  }

  async importSubtitles(file: File): Promise<void> {
    const request = ++this.importRequest;
    if (file.size > MAX_SUBTITLE_FILE_BYTES) {
      throw new Error("Choose a subtitle file no larger than 2 MiB.");
    }
    const text = await file.text();
    if (this.closed || request !== this.importRequest) return;
    this.cancelGeneration();
    this.subtitles.importFile(file.name, text);
    await this.subtitles.inferSourceLanguage();
  }

  async generateSubtitles(onStatus: (status: TranscriptionStatus) => void): Promise<boolean> {
    if (this.closed || this.generation) return false;
    const generation: { controller: AbortController; id?: string } = { controller: new AbortController() };
    this.generation = generation;
    const { signal } = generation.controller;
    try {
      let job = await this.backend.startTranscription(this.media.file, signal);
      generation.id = job.id;
      if (signal.aborted) {
        void this.backend.cancelTranscription(job.id).catch(() => undefined);
        return false;
      }
      while (job.status === "queued" || job.status === "transcribing" || job.status === "cancelling") {
        onStatus(job.status);
        await new Promise((resolve) => window.setTimeout(resolve, 700));
        signal.throwIfAborted();
        job = await this.backend.readTranscription(job.id, signal);
      }
      if (signal.aborted || job.status === "cancelled") return false;
      if (job.status !== "complete" || !job.track) {
        throw new Error(job.error ?? "Could not generate subtitles from this file.");
      }
      this.subtitles.importGeneratedTrack(normalizeTranscription(job.id, job.track));
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      throw error;
    } finally {
      this.generation = null;
    }
  }

  cancelGeneration(): void {
    const generation = this.generation;
    if (!generation || generation.controller.signal.aborted) return;
    generation.controller.abort();
    if (generation.id) void this.backend.cancelTranscription(generation.id).catch(() => undefined);
  }

  async translateSubtitles(): Promise<void> {
    const track = this.subtitles.getTranslationTrack();
    const translations = await this.backend.translateSubtitles(track.source, track.texts);
    if (!this.closed) this.subtitles.applyTranslations(track.id, translations);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.cancelGeneration();
    this.subtitles.stop();
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    URL.revokeObjectURL(this.source);
  }
}
