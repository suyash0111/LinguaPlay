import type { SubtitleProvider, SubtitleTrackInfo } from "../adapters/subtitles/SubtitleProvider";
import type { VideoAdapter } from "../adapters/video/VideoAdapter";
import type { LookupWord } from "../shared/wordLookup";
import type { SaveVocabulary, SaveWord } from "../shared/vocabulary";
import type { LearningCommand, LearningPlaybackStatus } from "../shared/learningPlayback";
import type { TranslationLanguage } from "../shared/translation";
import { LearningPlayback } from "./LearningPlayback";
import { SubtitleEngine } from "./SubtitleEngine";
import { AudioCaptionHistory } from "./AudioCaptionHistory";
import { SubtitleRenderer } from "./SubtitleRenderer";
import { parseSubtitleFile } from "./fileImport";
import type { SubtitleAppearance, SubtitleCue, SubtitleDisplayMode, SubtitleTrack } from "./models";
import { detectSubtitleLanguage, translationLanguage } from "./translationLanguage";


type TimedTrackState = "ready" | "transcript" | "file" | "generated";

export type SubtitleSessionState = TimedTrackState
  | "idle"
  | "discovering"
  | "loading"
  | "live"
  | "listening"
  | "unavailable"
  | "error";

export interface SubtitleSessionStatus {
  state: SubtitleSessionState;
  provider: string;
  displayMode: SubtitleDisplayMode;
  appearance: SubtitleAppearance;
  learning: LearningPlaybackStatus;
  trackId?: string;
  language?: string;
  cueCount?: number;
  filename?: string;
  canImportTranscript?: boolean;
  translationId?: string;
  translationSource?: TranslationLanguage;
  translatedCueCount?: number;
  error?: string;
}

export interface TranslationTrack {
  id: string;
  source: TranslationLanguage;
  texts: string[];
}

type StatusListener = (status: SubtitleSessionStatus) => void;
type TrackStatus = Omit<SubtitleSessionStatus, "displayMode" | "appearance" | "learning">;


export class SubtitleSession {
  private status: TrackStatus;
  private displayMode: SubtitleDisplayMode = "both";
  private appearance: SubtitleAppearance = {};
  private readonly learning: LearningPlayback;
  private generation = 0;
  private frameId: number | null = null;
  private overlay: HTMLDivElement | null = null;
  private renderer: SubtitleRenderer | null = null;
  private engine: SubtitleEngine | null = null;
  private timedTrack: { id: string; mediaKey: string | null; track: SubtitleTrack } | null = null;
  private findingEnglishTrack: number | undefined;
  private englishTrackId: string | undefined;
  private unsubscribeTracksChanged: (() => void) | null = null;
  private unsubscribeLiveTrack: (() => void) | null = null;
  private heardSpeech: { mediaKey: string | null; history: AudioCaptionHistory } | undefined;

  constructor(
    private readonly videoAdapter: VideoAdapter,
    private readonly subtitleProvider: SubtitleProvider,
    private readonly onStatus: StatusListener = () => undefined,
    private readonly documentRef: Document = document,
    private readonly windowRef: Window = window,
    private readonly lookupWord?: LookupWord,
    private readonly saveVocabulary?: SaveVocabulary,
    containsUnknown?: (text: string) => Promise<boolean>,
  ) {
    this.learning = new LearningPlayback(videoAdapter, async (text) => {
      const language = this.timedTrack?.track.language.toLowerCase().split("-")[0];
      if (!containsUnknown || (language !== "de" && language !== "und")) {
        throw new Error("German vocabulary analysis is unavailable.");
      }
      return containsUnknown(text);
    });
    this.status = {
      state: "idle",
      provider: subtitleProvider.name,
    };
  }

  async start(): Promise<void> {
    if (!this.unsubscribeTracksChanged && this.subtitleProvider.onTracksChanged) {
      this.unsubscribeTracksChanged = this.subtitleProvider.onTracksChanged((reason) => {
        if (this.status.state === "listening" && reason === "captions") return;
        if (reason === "captions" && (this.findingEnglishTrack === this.generation ||
            (this.englishTrackId && this.timedTrack?.id === this.englishTrackId))) return;
        if (reason === "captions" && (this.status.state === "file" || this.timedTrack?.track.source === "tab-audio")) return;
        const generation = ++this.generation;
        this.stopRendering();
        this.windowRef.setTimeout(() => {
          if (generation === this.generation) void this.reload();
        }, 250);
      });
    }
    await this.reload();
  }

  stop(): void {
    this.generation += 1;
    this.stopRendering();
    this.unsubscribeTracksChanged?.();
    this.unsubscribeTracksChanged = null;
    this.setStatus({ state: "idle", provider: this.subtitleProvider.name });
  }

  getStatus(): SubtitleSessionStatus {
    return {
      ...this.status,
      displayMode: this.displayMode,
      appearance: { ...this.appearance },
      learning: this.learning.getStatus(),
    };
  }

  controlLearning(command: LearningCommand): boolean {
    return this.learning.run(command, this.engine?.getSynchronizer() ?? null);
  }

  setDisplayMode(mode: SubtitleDisplayMode): void {
    this.displayMode = mode;
    this.renderer?.setDisplayMode(mode);
    this.onStatus(this.getStatus());
  }

  updateAppearance(changes: SubtitleAppearance): void {
    this.appearance = { ...this.appearance, ...changes };
    this.renderer?.setAppearance(this.appearance);
    this.onStatus(this.getStatus());
  }

  getTranslationTrack(): TranslationTrack {
    const selected = this.timedTrack;
    const source = this.status.translationSource;
    if (!selected || !source || selected.mediaKey !== this.getMediaKey()) {
      throw new Error("Load a timed track and choose its original language.");
    }
    return { id: selected.id, source, texts: selected.track.cues.map((cue) => cue.original) };
  }

  async inferSourceLanguage(): Promise<void> {
    const selected = this.timedTrack;
    if (!selected || selected.track.language !== "und") return;
    const language = await detectSubtitleLanguage(selected.track.cues);
    if (language && this.timedTrack === selected && selected.mediaKey === this.getMediaKey()) {
      this.setSourceLanguage(selected.id, language);
    }
  }

  setSourceLanguage(id: string, language: TranslationLanguage): void {
    const selected = this.timedTrack;
    const { state, filename } = this.status;
    if (!selected || selected.id !== id || selected.mediaKey !== this.getMediaKey() ||
        (state !== "ready" && state !== "transcript" && state !== "file" && state !== "generated")) {
      throw new Error("The subtitle track changed. Select its original language again.");
    }
    if (language !== "de" && language !== "en") throw new Error("Choose German or English.");
    if (this.status.translationSource === language) return;

    const cues = selected.track.cues.map((cue) => ({ ...cue, translation: undefined }));
    const track = { ...selected.track, language, cues };
    const generation = ++this.generation;
    this.stopRendering();
    this.showTimedTrack(track, state, generation, filename);
  }

  applyTranslations(id: string, translations: string[]): void {
    const selected = this.timedTrack;
    if (!selected || !this.engine || id !== selected.id || selected.mediaKey !== this.getMediaKey()) {
      throw new Error("The subtitle track changed. Translate the current track again.");
    }
    if (translations.length !== selected.track.cues.length ||
        translations.some((text) => typeof text !== "string" || !text.trim())) {
      throw new Error("The translation response did not match the subtitle track.");
    }
    const cues = selected.track.cues.map((cue, index) => ({
      ...cue,
      translation: translations[index],
    }));
    selected.track = { ...selected.track, cues };
    this.engine.setTrack(selected.track);
    this.engine.update(this.videoAdapter.isAdPlaying?.() ? NaN : this.videoAdapter.getCurrentTime());
    this.setStatus({ ...this.status, translatedCueCount: cues.length });
  }

  getTimedCues(): readonly SubtitleCue[] {
    return this.timedTrack?.track.cues ?? [];
  }

  getCurrentCueId(): string | undefined {
    return this.engine?.getSynchronizer().getCurrentCue()?.id;
  }

  importOpenTrack(): void {
    if (this.videoAdapter.isAdPlaying?.()) {
      throw new Error("Wait for the video to start, then import the transcript.");
    }
    const track = this.subtitleProvider.readOpenTrack?.(this.videoAdapter.getDuration());
    if (!track?.cues.length) {
      throw new Error("Open the video's transcript and wait for timestamped rows to load.");
    }
    this.replaceTimedTrack(track, "transcript");
  }

  importFile(filename: string, text: string): void {
    this.replaceTimedTrack(parseSubtitleFile(filename, text), "file", filename);
  }

  importGeneratedTrack(track: SubtitleTrack): void {
    this.replaceTimedTrack(track, "generated");
  }

  async selectTrackForEnglish(): Promise<void> {
    if (this.videoAdapter.isAdPlaying?.()) throw new Error("Wait for the ad to finish before preparing subtitles.");
    if (this.status.state === "listening") throw new Error("Stop audio captions before preparing a timed subtitle track.");
    if (this.status.state === "loading" || this.status.state === "discovering") {
      throw new Error("The video’s subtitle tracks are still loading. Try again in a moment.");
    }

    const selected = this.timedTrack;
    if (selected && selected.mediaKey === this.getMediaKey() && selected.track.source !== "tab-audio") {
      if (translationLanguage(selected.track.language)) {
        this.englishTrackId = selected.id;
        return;
      }
      if (this.status.state === "file" || this.status.state === "transcript") {
        throw new Error("Choose German or English as the original caption language, then prepare the track again.");
      }
    }

    if (this.findingEnglishTrack === this.generation) throw new Error("The subtitle track is already being prepared.");
    const generation = this.generation;
    const mediaKey = this.getMediaKey();
    const checkSelection = () => {
      if (generation !== this.generation || mediaKey !== this.getMediaKey()) {
        throw new Error("The video or subtitle track changed. Prepare it again for the current video.");
      }
    };
    this.findingEnglishTrack = generation;
    try {
      const descriptors = await this.subtitleProvider.discoverTracks(["de", "en"]).catch(() => []);
      checkSelection();
      const candidates = ["de", "en"].flatMap(language =>
        descriptors.filter(info => translationLanguage(info.language) === language));
      for (const candidate of candidates) {
        const track = await this.subtitleProvider.loadTrack(candidate).catch(() => null);
        checkSelection();
        if (track?.cues.length) {
          this.replaceTimedTrack(track, "ready");
          this.englishTrackId = this.timedTrack?.id;
          return;
        }
      }
      const transcript = this.subtitleProvider.readOpenTrack?.(this.videoAdapter.getDuration());
      if (transcript?.cues.length) {
        const language = translationLanguage(transcript.language) ?? await detectSubtitleLanguage(transcript.cues);
        checkSelection();
        this.replaceTimedTrack(language ? { ...transcript, language } : transcript, "transcript");
        if (!language) throw new Error("Choose the original caption language for the transcript and try again.");
        this.englishTrackId = this.timedTrack?.id;
        return;
      }
      throw new Error(this.subtitleProvider.readOpenTrack
        ? "Open the video’s German transcript, or import a matching German or English SRT/VTT file."
        : "This player has no readable timed German or English track. Import a matching SRT/VTT file.");
    } finally {
      if (this.findingEnglishTrack === generation) this.findingEnglishTrack = undefined;
    }
  }

  showPreparedEnglish(id: string): void {
    const selected = this.timedTrack;
    if (!selected || id !== selected.id || id !== this.englishTrackId || selected.mediaKey !== this.getMediaKey()) {
      throw new Error("The video or subtitle track changed. Prepare it again for the current video.");
    }
    if (this.status.translationSource === "en") {
      this.setDisplayMode("original");
      return;
    }
    if (this.status.translationSource !== "de" || this.status.translatedCueCount !== selected.track.cues.length) {
      throw new Error("Wait until all English subtitles have been translated.");
    }
    this.setDisplayMode(this.displayMode === "both" ? "both" : "translation");
  }

  beginAudioCaptions() {
    const saved = this.timedTrack;
    const previous = this.status;
    const mediaKey = this.getMediaKey();
    const fromAudio = saved?.track.source === "tab-audio";
    const history = this.heardSpeech?.mediaKey === mediaKey
      ? this.heardSpeech.history : new AudioCaptionHistory();
    this.heardSpeech = { mediaKey, history };
    const generation = ++this.generation;
    this.stopRendering();
    const renderer = this.mountRenderer();
    let preview: SubtitleCue | undefined;
    let previewUntil = 0;
    let latestShownStart = -Infinity;
    let displayed: SubtitleCue | null = null;
    const update = () => {
      const time = this.videoAdapter.getCurrentTime();
      const timed = history.clock.getCueAt(time);
      const ad = this.videoAdapter.isAdPlaying?.();
      if (timed || ad || performance.now() >= previewUntil) preview = undefined;
      const cue = ad ? null : timed ??
        (performance.now() < previewUntil ? preview ?? null : null);
      if (cue !== displayed) {
        displayed = cue;
        if (cue) latestShownStart = Math.max(latestShownStart, cue.start);
        renderer.render(cue);
      }
    };
    const frame = () => {
      if (generation !== this.generation) return;
      if (this.overlay) this.videoAdapter.positionOverlay?.(this.overlay);
      update();
      this.frameId = this.windowRef.requestAnimationFrame(frame);
    };
    this.setStatus({ state: "listening", provider: "Local speech recognition" });
    frame();
    return {
      refresh: () => {
        if (generation !== this.generation) return;
        preview = undefined;
        latestShownStart = -Infinity;
        update();
      },
      add: (track: SubtitleTrack, currentPass: boolean) => {
        if (generation !== this.generation) return;
        const latest = history.add(track);
        const snapshot = this.videoAdapter.getSnapshot();
        const age = latest ? (snapshot.currentTime - latest.end) / snapshot.playbackRate : Infinity;
        if (preview && latest?.id === preview.id && performance.now() < previewUntil) {
          preview = latest;
        } else if (currentPass && latest && !snapshot.paused && age >= 0 && age < 6 &&
            latest.start > latestShownStart) {
          preview = latest;
          const readingTime = Math.max(latest.original.length, latest.translation?.length ?? 0) * 55;
          previewUntil = performance.now() + Math.min(2800, Math.max(1300, readingTime));
        }
        update();
        this.setStatus({ ...this.status, language: history.track().language, cueCount: history.track().cues.length });
      },
      close: () => {
        if (generation !== this.generation) return;
        this.stopRendering();
        if (saved && !fromAudio && saved.mediaKey === this.getMediaKey()) {
          this.showTimedTrack(saved.track, previous.state as TimedTrackState, ++this.generation, previous.filename);
        } else if (mediaKey === this.getMediaKey() && history.track().cues.length) {
          this.showTimedTrack(history.track(), "generated", ++this.generation);
        } else {
          void this.reload();
        }
      },
    };
  }

  private replaceTimedTrack(
    track: SubtitleTrack,
    state: TimedTrackState,
    filename?: string,
  ): void {
    if (!this.videoAdapter.getOverlayHost()) {
      throw new Error("The video overlay host is unavailable.");
    }

    const generation = ++this.generation;
    this.stopRendering();
    this.showTimedTrack(track, state, generation, filename);
  }

  private async reload(): Promise<void> {
    const generation = ++this.generation;
    this.stopRendering();
    this.setStatus({ state: "discovering", provider: this.subtitleProvider.name });

    try {
      const tracks = await this.subtitleProvider.discoverTracks();
      if (generation !== this.generation) return;
      const selectedTrack = selectTrack(tracks);
      if (!selectedTrack) {
        if (this.startLive(generation)) return;
        this.setStatus({
          state: "unavailable",
          provider: this.subtitleProvider.name,
        });
        return;
      }

      this.setStatus({
        state: "loading",
        provider: this.subtitleProvider.name,
        trackId: selectedTrack.id,
        language: selectedTrack.language,
      });
      const track = await this.subtitleProvider.loadTrack(selectedTrack);
      if (generation !== this.generation) return;
      if (!track.cues.length) throw new Error("The subtitle track contains no cues.");

      this.showTimedTrack(track, "ready", generation);
    } catch (error) {
      if (generation !== this.generation) return;
      this.stopRendering();
      const message = error instanceof Error ? error.message : "Subtitle loading failed.";
      if (this.startLive(generation, message)) return;
      this.setStatus({
        state: "error",
        provider: this.subtitleProvider.name,
        error: message,
      });
    }
  }

  private showTimedTrack(
    track: SubtitleTrack,
    state: TimedTrackState,
    generation: number,
    filename?: string,
  ): void {
    const language = track.language.toLowerCase().split("-")[0];
    const supportsGerman = language === "de" || language === "und";
    const lookupWord = this.lookupWord;
    const lookup: LookupWord | undefined = supportsGerman && lookupWord ? async (selection) => {
      if (this.videoAdapter.isAdPlaying?.()) throw new Error("Wait for the video to start.");
      this.videoAdapter.pause();
      return lookupWord(selection);
    } : undefined;
    const media = this.videoAdapter.getMediaInfo();
    const saveVocabulary = this.saveVocabulary;
    const saveWord: SaveWord | undefined = lookup && saveVocabulary ? async (selection, result, cue) => {
      if ((media.mediaId ?? media.url) !== this.getMediaKey() || generation !== this.generation) {
        throw new Error("The video or subtitle track changed. Open the word again.");
      }
      await saveVocabulary({
        surface: result.surface,
        lemma: result.lemma,
        meanings: result.meanings,
        meaning_source: result.meaning_source,
        sentence: selection.text,
        translation: cue.translation ?? null,
        platform: media.platform,
        media_id: media.mediaId ?? null,
        video_title: media.title,
        video_url: media.url,
        timestamp_ms: Math.round(cue.start * 1000),
        word_start: selection.start,
      });
      this.learning.refreshVocabulary();
    } : undefined;
    const renderer = this.mountRenderer(lookup, saveWord);
    const translationSource = translationLanguage(track.language);
    const targetLanguage = translationSource === "de" ? "en" : translationSource === "en" ? "de" : "";
    renderer.setLineLanguages(track.language === "und" ? "" : track.language, targetLanguage);
    this.engine = new SubtitleEngine(renderer);
    this.engine.setTrack(track);
    const translationId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    this.timedTrack = { id: translationId, mediaKey: media.mediaId ?? media.url, track };
    this.setStatus({
      state,
      provider: this.subtitleProvider.name,
      trackId: track.id,
      language: track.language,
      cueCount: track.cues.length,
      translationId: track.source === "tab-audio" ? undefined : translationId,
      translationSource,
      translatedCueCount: track.cues.filter(cue => cue.translation).length || undefined,
      filename,
    });
    this.startRendering(generation);
  }

  private mountRenderer(lookup?: LookupWord, saveWord?: SaveWord): SubtitleRenderer {
    const host = this.videoAdapter.getOverlayHost();
    if (!host) throw new Error("The video overlay host is unavailable.");

    this.documentRef.getElementById("linguaplay-subtitle-overlay")?.remove();
    this.overlay = this.documentRef.createElement("div");
    this.overlay.id = "linguaplay-subtitle-overlay";
    host.append(this.overlay);
    this.renderer = new SubtitleRenderer(this.overlay, this.displayMode, lookup, saveWord);
    this.renderer.setAppearance(this.appearance);
    this.videoAdapter.positionOverlay?.(this.overlay);
    return this.renderer;
  }

  private startLive(generation: number, error?: string): boolean {
    if (!this.subtitleProvider.watchLiveTrack || !this.videoAdapter.getOverlayHost()) {
      return false;
    }

    const renderer = this.mountRenderer();
    this.unsubscribeLiveTrack = this.subtitleProvider.watchLiveTrack((track) => {
      if (generation === this.generation) renderer.render(track.cues[0] ?? null);
    });
    if (!this.unsubscribeLiveTrack) {
      this.stopRendering();
      return false;
    }
    this.setStatus({ state: "live", provider: this.subtitleProvider.name, error });
    this.followPlayer(generation);
    return true;
  }

  private followPlayer(generation: number): void {
    if (this.videoAdapter.positionOverlay) {
      const position = () => {
        if (generation !== this.generation || !this.overlay) return;
        this.videoAdapter.positionOverlay?.(this.overlay);
        this.frameId = this.windowRef.requestAnimationFrame(position);
      };
      this.frameId = this.windowRef.requestAnimationFrame(position);
    }
  }

  private startRendering(generation: number): void {
    const renderFrame = (frame: number) => {
      if (generation !== this.generation || !this.engine) return;
      if (this.overlay) this.videoAdapter.positionOverlay?.(this.overlay);
      const time = this.learning.update(this.engine.getSynchronizer(), frame);
      this.engine.update(time);
      this.frameId = this.windowRef.requestAnimationFrame(renderFrame);
    };
    this.frameId = this.windowRef.requestAnimationFrame(renderFrame);
  }

  private stopRendering(): void {
    this.learning.resetTrack();
    this.timedTrack = null;
    this.unsubscribeLiveTrack?.();
    this.unsubscribeLiveTrack = null;
    if (this.frameId !== null) {
      this.windowRef.cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.engine?.clear();
    this.engine = null;
    this.renderer?.destroy();
    this.renderer = null;
    this.overlay?.remove();
    this.overlay = null;
  }

  private setStatus(status: TrackStatus): void {
    this.status = { ...status, canImportTranscript: Boolean(this.subtitleProvider.readOpenTrack) };
    this.onStatus(this.getStatus());
  }

  private getMediaKey(): string | null {
    const media = this.videoAdapter.getMediaInfo();
    return media.mediaId ?? media.url;
  }
}

function selectTrack(tracks: SubtitleTrackInfo[]): SubtitleTrackInfo | null {
  return tracks.find((track) => track.isDefault) ?? tracks[0] ?? null;
}

