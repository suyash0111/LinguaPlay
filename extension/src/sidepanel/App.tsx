import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BackendClient, type BackendHealth } from "../api/BackendClient";
import type {
  ContentDiagnostics,
  ContentRequest,
  ContentResponse,
  VideoCommand,
} from "../shared/messages";
import type { SubtitleDisplayMode } from "../subtitles/models";
import { SubtitleAppearanceControls } from "./SubtitleAppearanceControls";
import { SubtitleTranslationControls } from "./SubtitleTranslationControls";
import { VocabularyPanel } from "./VocabularyPanel";
import { LearningControls } from "./LearningControls";
import { AudioCaptionControl } from "./AudioCaptionControl";
import { findPlayerFrame, type PlayerFrame } from "./playerFrame";
import type { LearningCommand, PlaybackShortcutKeys } from "../shared/learningPlayback";
import { isTabEnabled, type TabStateResponse } from "../shared/tabState";


const EMPTY_DIAGNOSTICS: ContentDiagnostics = {
  platform: "Waiting for a supported tab",
  adapter: "None",
  media: null,
  video: {
    detected: false,
    currentTime: 0,
    duration: 0,
    paused: true,
    playbackRate: 1,
  },
  subtitles: {
    state: "idle",
    provider: "None",
    displayMode: "both",
    appearance: {},
    learning: { loop: false, canLoop: false, autoPause: "off", vocabularyUnavailable: false },
  },
};

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "00:00";
  const totalSeconds = Math.floor(value);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const clock = `${minutes.toString().padStart(2, "0")}:${seconds
    .toString()
    .padStart(2, "0")}`;
  return hours > 0 ? `${hours.toString().padStart(2, "0")}:${clock}` : clock;
}

async function activeTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) {
    throw new Error("No active browser tab is available.");
  }
  return tab.id;
}

async function requestContent(request: ContentRequest, target: PlayerFrame | null) {
  if (!target || (request.type !== "LINGUAPLAY_APPLY_TRANSLATIONS" && target.tabId !== await activeTabId())) {
    throw new Error("Select the tab containing the video.");
  }
  const response = (await chrome.tabs.sendMessage(
    target.tabId,
    request,
    { documentId: target.documentId },
  )) as ContentResponse;
  if (!response.ok) {
    throw new Error(response.error);
  }
  return response;
}

export function App() {
  const backendClient = useMemo(() => new BackendClient(), []);
  const [diagnostics, setDiagnostics] = useState(EMPTY_DIAGNOSTICS);
  const [backend, setBackend] = useState<BackendHealth | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [selectedTab, setSelectedTab] = useState<{ id: number; enabled: boolean } | null>(null);
  const [switchingTabState, setSwitchingTabState] = useState(false);
  const [tabStateError, setTabStateError] = useState<string | null>(null);
  const [subtitleImportError, setSubtitleImportError] = useState<string | null>(null);
  const [subtitleDisplayError, setSubtitleDisplayError] = useState<string | null>(null);
  const [importingFile, setImportingFile] = useState(false);
  const [translationJob, setTranslationJob] = useState<{ id: string; running: boolean; error?: string } | null>(null);
  const [englishPreparation, setEnglishPreparation] = useState<{
    mediaKey: string; documentId: string; state: "working" | "ready" | "error"; trackId?: string; error?: string;
  } | null>(null);
  const attemptedTranslations = useRef(new Set<string>());
  const pendingTranslations = useRef(new Map<string, Promise<boolean>>());
  const fileInput = useRef<HTMLInputElement>(null);
  const player = useRef<PlayerFrame | null>(null);
  const tabStateRevision = useRef(0);
  const changingTabState = useRef(false);
  const sendToContent = useCallback(async (request: ContentRequest, target = player.current) =>
    (await requestContent(request, target)).diagnostics, []);

  const refreshVideo = useCallback(async () => {
    if (changingTabState.current) return;
    const revision = tabStateRevision.current;
    const current = () => revision === tabStateRevision.current;
    try {
      const tabId = await activeTabId();
      const enabled = await isTabEnabled(tabId);
      if (await activeTabId() !== tabId || !current()) return;
      setSelectedTab({ id: tabId, enabled });
      if (!enabled) {
        player.current = null;
        setDiagnostics(EMPTY_DIAGNOSTICS);
        setContentError(null);
        return;
      }
      const target = await findPlayerFrame(tabId, player.current?.documentId);
      if (await activeTabId() !== tabId || !current()) return;
      const old = player.current;
      if (old?.tabId === tabId && old.documentId !== target?.documentId) {
        void chrome.tabs.sendMessage(tabId, { type: "LINGUAPLAY_RELEASE" }, { documentId: old.documentId }).catch(() => undefined);
      }
      player.current = target;
      const next = target ? await sendToContent({ type: "LINGUAPLAY_GET_DIAGNOSTICS" }, target) : EMPTY_DIAGNOSTICS;
      if (!current()) return;
      setDiagnostics(next);
      setContentError(target ? null : "Start playback or scroll the video into view so LinguaPlay can detect it.");
    } catch (error) {
      if (!current()) return;
      player.current = null;
      setDiagnostics(EMPTY_DIAGNOSTICS);
      setContentError(error instanceof Error ? error.message : "Open a video page and refresh the tab.");
    }
  }, [sendToContent]);

  const toggleTab = async () => {
    if (!selectedTab || changingTabState.current) return;
    changingTabState.current = true;
    tabStateRevision.current++;
    setSwitchingTabState(true);
    setTabStateError(null);
    const { id, enabled } = selectedTab;
    try {
      if (await activeTabId() !== id) throw new Error("Select the video tab and try again.");
      const reply: TabStateResponse = await chrome.runtime.sendMessage({
        type: "LINGUAPLAY_SET_TAB_STATE", tabId: id, enabled: !enabled,
      });
      if (!reply.ok) throw new Error(reply.error);
      player.current = null;
      setDiagnostics(EMPTY_DIAGNOSTICS);
      setSelectedTab({ id, enabled: reply.enabled });
    } catch (error) {
      setTabStateError(error instanceof Error ? error.message : "Could not change LinguaPlay’s tab setting.");
    } finally {
      changingTabState.current = false;
      setSwitchingTabState(false);
      void refreshVideo();
    }
  };

  const refreshBackend = useCallback(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 2000);
    try {
      setBackend(await backendClient.health(controller.signal));
      setBackendError(null);
    } catch {
      setBackend(null);
      setBackendError("Click the LinguaPlay toolbar icon to start the backend. If it stays offline, check the automatic startup setup or run scripts/start-backend.ps1.");
    } finally {
      window.clearTimeout(timeout);
    }
  }, [backendClient]);

  useEffect(() => {
    let stopped = false;
    let timer: number;
    const refresh = async () => {
      await refreshVideo();
      if (!stopped) timer = window.setTimeout(refresh, 750);
    };
    void refresh();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [refreshVideo]);

  useEffect(() => {
    void refreshBackend();
    const timer = window.setInterval(() => void refreshBackend(), 3000);
    return () => window.clearInterval(timer);
  }, [refreshBackend]);

  const controlVideo = async (payload: VideoCommand) => {
    try {
      setDiagnostics(
        await sendToContent({ type: "LINGUAPLAY_VIDEO_COMMAND", payload }),
      );
      setContentError(null);
    } catch (error) {
      setContentError(error instanceof Error ? error.message : "Video control failed.");
    }
  };

  const video = diagnostics.video;
  const tabDisabled = selectedTab?.enabled === false;
  const subtitles = diagnostics.subtitles;
  const mediaKey = diagnostics.media?.mediaId ?? diagnostics.media?.url;

  const controlLearning = async (payload: LearningCommand) => {
    setDiagnostics(await sendToContent({ type: "LINGUAPLAY_LEARNING_COMMAND", payload }));
  };

  const saveShortcuts = async (keys: PlaybackShortcutKeys) => {
    setDiagnostics(await sendToContent({ type: "LINGUAPLAY_SET_PLAYBACK_SHORTCUTS", keys }));
    try {
      await backendClient.savePlaybackShortcuts(keys);
    } catch {
      throw new Error("Shortcuts changed for this page. Reconnect the local backend to save them across reloads.");
    }
  };

  useEffect(() => setSubtitleImportError(null), [mediaKey]);
  useEffect(() => setSubtitleDisplayError(null), [mediaKey]);

  const changeSubtitleDisplay = async (request: Extract<ContentRequest, {
    type: "LINGUAPLAY_SET_SUBTITLE_DISPLAY" | "LINGUAPLAY_UPDATE_SUBTITLE_APPEARANCE" | "LINGUAPLAY_SET_SOURCE_LANGUAGE";
  }>) => {
    setSubtitleDisplayError(null);
    try {
      setDiagnostics(await sendToContent(request));
    } catch (error) {
      setSubtitleDisplayError(error instanceof Error ? error.message : "Could not change subtitle display.");
    }
  };

  const translateSubtitles = useCallback((id: string, target = player.current): Promise<boolean> => {
    const pending = pendingTranslations.current.get(id);
    if (pending) return pending;
    attemptedTranslations.current.add(id);
    setTranslationJob({ id, running: true });
    const job = (async () => {
      let error: string | undefined;
      try {
        const { translationTrack } = await requestContent({ type: "LINGUAPLAY_GET_TRANSLATION_TRACK" }, target);
        if (translationTrack?.id !== id) throw new Error("The subtitle track changed. Try again for the current video.");
        const translations = await backendClient.translateSubtitles(translationTrack.source, translationTrack.texts);
        const next = await sendToContent({
          type: "LINGUAPLAY_APPLY_TRANSLATIONS", id, translations,
        }, target);
        if (target?.documentId === player.current?.documentId) {
          setDiagnostics((current) => current.subtitles.translationId === id ? next : current);
        }
        return true;
      } catch (failure) {
        error = failure instanceof Error ? failure.message : "Could not translate the subtitles.";
        return false;
      } finally {
        pendingTranslations.current.delete(id);
        setTranslationJob(current => current?.id === id ? { id, running: false, error } : current);
      }
    })();
    pendingTranslations.current.set(id, job);
    return job;
  }, [backendClient, sendToContent]);

  const { translationId, translationSource, displayMode, translatedCueCount } = subtitles;
  const activeTranslation = translationJob && translationJob.id === translationId ? translationJob : null;
  const backendReady = backend?.status === "ok";
  const preparation = englishPreparation?.mediaKey === mediaKey &&
    englishPreparation?.documentId === player.current?.documentId ? englishPreparation : null;
  const preparingEnglish = preparation?.state === "working";
  useEffect(() => {
    if (!preparingEnglish && backendReady && translationId && translationSource && !translatedCueCount &&
        (displayMode === "both" || displayMode === "translation") &&
        !attemptedTranslations.current.has(translationId)) {
      void translateSubtitles(translationId);
    }
  }, [preparingEnglish, backendReady, translationId, translationSource, translatedCueCount, displayMode, translateSubtitles]);

  const prepareEnglish = async () => {
    const target = player.current;
    if (!target || !mediaKey || preparingEnglish) return;
    const request = { mediaKey, documentId: target.documentId, state: "working" as const };
    setEnglishPreparation(request);
    const updateDiagnostics = (next: ContentDiagnostics) => {
      setDiagnostics(current => player.current?.documentId === target.documentId &&
        (current.media?.mediaId ?? current.media?.url) === mediaKey ? next : current);
    };
    try {
      const selected = await sendToContent({ type: "LINGUAPLAY_SELECT_ENGLISH_TRACK", mediaKey }, target);
      updateDiagnostics(selected);
      const track = selected.subtitles;
      if (!track.translationId) throw new Error("The video has no timed track to prepare.");
      if (track.translationSource === "de" && track.translatedCueCount !== track.cueCount &&
          !await translateSubtitles(track.translationId, target)) {
        throw new Error("English preparation could not finish. Check the translation status below.");
      }
      const ready = await sendToContent({ type: "LINGUAPLAY_SHOW_PREPARED_ENGLISH", id: track.translationId }, target);
      updateDiagnostics(ready);
      setEnglishPreparation(current => current === request ? { ...request, state: "ready", trackId: track.translationId } : current);
    } catch (failure) {
      const error = failure instanceof Error ? failure.message : "Could not prepare English subtitles.";
      setEnglishPreparation(current => current === request ? { ...request, state: "error", error } : current);
    }
  };

  const importTranscript = async () => {
    try {
      setDiagnostics(await sendToContent({ type: "LINGUAPLAY_IMPORT_OPEN_TRACK" }));
      setSubtitleImportError(null);
    } catch (error) {
      setSubtitleImportError(error instanceof Error ? error.message : "Could not import the transcript.");
    }
  };

  const importSubtitleFile = async (file: File) => {
    if (!mediaKey || importingFile) return;
    setImportingFile(true);
    setSubtitleImportError(null);
    try {
      if (file.size > 2 * 1024 * 1024) {
        throw new Error("Choose a subtitle file no larger than 2 MiB.");
      }
      const target = player.current;
      const text = await file.text();
      setDiagnostics(await sendToContent({
        type: "LINGUAPLAY_IMPORT_SUBTITLE_FILE", mediaKey, filename: file.name, text,
      }, target));
    } catch (error) {
      setSubtitleImportError(error instanceof Error ? error.message : "Could not import the subtitle file.");
    } finally {
      setImportingFile(false);
    }
  };

  return (
    <main className="panel-shell">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">L</span>
        <div>
          <h1>LinguaPlay</h1>
          <p>Local-first video learning</p>
        </div>
      </header>

      <div className="controls controls--single">
        <button disabled={!selectedTab || switchingTabState} onClick={() => void toggleTab()}>
          {tabDisabled ? "Turn on LinguaPlay in this tab" : "Turn off LinguaPlay in this tab"}
        </button>
      </div>
      {tabStateError && <p className="notice" role="status">{tabStateError}</p>}
      {tabDisabled ? <p className="notice" role="status">LinguaPlay is off in this tab.</p> : <>
      <AudioCaptionControl target={player.current} mediaKey={mediaKey} backend={backendClient} connected={backendReady} />
      <a className="open-local-player" href="./local-player.html" target="_blank" rel="noopener">Open local player</a>

      <section className="card" aria-labelledby="now-playing-title">
        <div className="section-heading">
          <h2 id="now-playing-title">Now playing</h2>
          <StatusBadge ready={video.detected} readyText="Detected" idleText="Waiting" />
        </div>
        <p className="media-title">{diagnostics.media?.title ?? "No video detected"}</p>
        <dl className="diagnostic-grid">
          <DiagnosticRow label="Platform" value={diagnostics.platform} />
          <DiagnosticRow label="Adapter" value={diagnostics.adapter} />
          <DiagnosticRow
            label="Time"
            value={`${formatTime(video.currentTime)} / ${formatTime(video.duration)}`}
          />
          <DiagnosticRow label="Speed" value={`${video.playbackRate.toFixed(2)}×`} />
        </dl>

        <div className="controls" aria-label="Video controls">
          <button disabled={!video.detected} onClick={() => void controlVideo({ command: "seek", seconds: -5 })}>
            ◀ 5 sec
          </button>
          <button
            className="primary-button"
            disabled={!video.detected || (preparingEnglish && video.paused)}
            onClick={() => void controlVideo({ command: video.paused ? "play" : "pause" })}
          >
            {video.paused ? "Play" : "Pause"}
          </button>
          <button disabled={!video.detected} onClick={() => void controlVideo({ command: "seek", seconds: 5 })}>
            5 sec ▶
          </button>
        </div>
        {contentError && <p className="notice">{contentError}</p>}
      </section>

      <section className="card" aria-labelledby="system-title">
        <div className="section-heading">
          <h2 id="system-title">Local system</h2>
          <StatusBadge ready={backend?.status === "ok"} readyText="Connected" idleText="Offline" />
        </div>
        <dl className="diagnostic-grid">
          <DiagnosticRow label="Backend" value={backend ? `v${backend.version}` : "Unavailable"} />
          <DiagnosticRow label="Database" value={backend?.database.status ?? "Unavailable"} />
          <DiagnosticRow label="Address" value="127.0.0.1:8765" />
        </dl>
        {backendError && <p className="notice">{backendError}</p>}
      </section>

      <section className="card" aria-labelledby="subtitles-title">
        <div className="section-heading">
          <h2 id="subtitles-title">Subtitles</h2>
          <StatusBadge
            ready={["ready", "live", "listening", "transcript", "file", "generated"].includes(subtitles.state)}
            readyText={subtitles.state === "generated" ? "Generated" : subtitles.state === "listening" ? "Tab audio" : subtitles.state === "live"
              ? "Live CC"
              : subtitles.state === "transcript" ? "Transcript"
                : subtitles.state === "file" ? "Imported file" : "Ready"}
            idleText={subtitles.state}
          />
        </div>
        <div className="controls controls--single">
          <button disabled={!video.detected || preparingEnglish || importingFile} onClick={() => void prepareEnglish()}>
            {preparingEnglish ? "Preparing English subtitles…" : "Prepare English before playback"}
          </button>
        </div>
        {preparingEnglish && <p className="notice" role="status">Wait for English subtitles to be ready before starting the video.</p>}
        {preparation?.state === "ready" && preparation.trackId === translationId && (
          <p className="notice" role="status">English subtitles ready.{video.paused ? " Press Play when you’re ready." : ""}</p>
        )}
        {preparation?.state === "error" && <p className="notice" role="status">{preparation.error}</p>}
        <label className="subtitle-display">
          <span>Subtitle display</span>
          <select
            value={subtitles.displayMode}
            disabled={!video.detected}
            aria-describedby={subtitles.displayMode === "translation" ? "translation-fallback" : undefined}
            onChange={(event) => void changeSubtitleDisplay({
              type: "LINGUAPLAY_SET_SUBTITLE_DISPLAY",
              mode: event.currentTarget.value as SubtitleDisplayMode,
            })}
          >
            <option value="original">Original</option>
            <option value="translation">Translation only</option>
            <option value="both">Both</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        {subtitles.displayMode === "translation" && (
          <p className="notice" id="translation-fallback">Shows the original until the translation is available.</p>
        )}
        <SubtitleTranslationControls status={subtitles} translating={activeTranslation?.running ?? false}
          error={activeTranslation?.error}
          onSourceChange={(id, language) => void changeSubtitleDisplay({ type: "LINGUAPLAY_SET_SOURCE_LANGUAGE", id, language })}
          onTranslate={(id) => void translateSubtitles(id)} />
        <SubtitleAppearanceControls
          appearance={subtitles.appearance ?? {}}
          disabled={!video.detected}
          onChange={(changes) => void changeSubtitleDisplay({
            type: "LINGUAPLAY_UPDATE_SUBTITLE_APPEARANCE", changes,
          })}
        />
        {subtitleDisplayError && <p className="notice" role="status">{subtitleDisplayError}</p>}
        <dl className="diagnostic-grid">
          <DiagnosticRow label="Provider" value={subtitles.provider} />
          {subtitles.filename && (
            <DiagnosticRow label="File" value={subtitles.filename} />
          )}
          <DiagnosticRow label="Language" value={subtitles.language === "und" ? "Unknown" : subtitles.language ?? "Unavailable"} />
          <DiagnosticRow
            label="Cue count"
            value={subtitles.state === "live"
              ? "Live only"
              : subtitles.cueCount?.toLocaleString() ?? "Unavailable"}
          />
        </dl>
        {subtitles.state === "live" && (
          <p className="notice">Turn on captions in the player. Import a timed subtitle file{subtitles.canImportTranscript ? " or the open transcript" : ""} to add a second language.</p>
        )}
        {video.detected && subtitles.state === "unavailable" && (
          <p className="notice">The player has no readable caption track. Generate captions from tab audio or import a matching subtitle file.</p>
        )}
        {subtitles.state === "transcript" && (
          <p className="notice">Transcript timing is approximate. Turn off player CC to hide duplicate text.</p>
        )}
        {subtitles.state === "file" && (
          <p className="notice">Turn off player CC to hide duplicate text.</p>
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".srt,.vtt"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void importSubtitleFile(file);
          }}
        />
        <div className="controls controls--single">
          <button disabled={!video.detected || !mediaKey || importingFile}
            onClick={() => fileInput.current?.click()}>
            {importingFile ? "Reading subtitle file…" : "Import SRT or VTT"}
          </button>
        </div>
        {subtitles.canImportTranscript && (
          <>
            <div className="controls controls--single">
              <button disabled={!video.detected || importingFile} onClick={() => void importTranscript()}>
                Use open transcript
              </button>
            </div>
            <p className="notice">Open the video's transcript before importing.</p>
          </>
        )}
        {subtitleImportError && <p className="notice" role="status">{subtitleImportError}</p>}
        {subtitles.error && (
          <p className="notice">{subtitles.error}</p>
        )}
      </section>

      <LearningControls diagnostics={diagnostics} onCommand={controlLearning} onSaveShortcuts={saveShortcuts}
        onRate={(rate) => void controlVideo({ command: "setPlaybackRate", rate })} />
      <VocabularyPanel backend={backendClient} />
      </>}
    </main>
  );
}

function DiagnosticRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function StatusBadge({
  ready,
  readyText,
  idleText,
}: {
  ready: boolean;
  readyText: string;
  idleText: string;
}) {
  return (
    <span className={ready ? "status ready" : "status idle"}>
      <span aria-hidden="true" />
      {ready ? readyText : idleText}
    </span>
  );
}
