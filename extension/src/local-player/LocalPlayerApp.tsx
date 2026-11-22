import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BackendClient } from "../api/BackendClient";
import { defaultShortcuts, registerPlaybackShortcuts, validateShortcuts } from "../content/playbackShortcuts";
import type { PlaybackShortcutKeys } from "../shared/learningPlayback";
import type { ContentDiagnostics } from "../shared/messages";
import type { TranscriptionStatus } from "../shared/transcription";
import { oppositeLanguage, type TranslationLanguage } from "../shared/translation";
import { LearningControls } from "../sidepanel/LearningControls";
import { SubtitleAppearanceControls } from "../sidepanel/SubtitleAppearanceControls";
import { SubtitleTranslationControls } from "../sidepanel/SubtitleTranslationControls";
import { VocabularyPanel } from "../sidepanel/VocabularyPanel";
import type { SubtitleCue, SubtitleDisplayMode } from "../subtitles/models";
import { identifyLocalMedia, LocalPlayerSession, type LocalMedia } from "./LocalPlayerSession";

export function LocalPlayerApp() {
  const backend = useMemo(() => new BackendClient(), []);
  const fileRequest = useRef(0);
  const shortcutsEdited = useRef(false);
  const [selection, setSelection] = useState<{ key: number; media: LocalMedia } | null>(null);
  const [fileError, setFileError] = useState("");
  const [shortcuts, setShortcuts] = useState(defaultShortcuts);
  const [vocabularyRevision, setVocabularyRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void backend.loadPlaybackShortcuts().then((keys) => {
      if (active && keys && !shortcutsEdited.current) setShortcuts(validateShortcuts(keys));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [backend]);

  const selectVideo = async (file: File) => {
    const key = ++fileRequest.current;
    setFileError("");
    try {
      const media = await identifyLocalMedia(file);
      if (key === fileRequest.current) setSelection({ key, media });
    } catch (error) {
      if (key === fileRequest.current) setFileError(errorText(error, "Could not open the video."));
    }
  };

  const saveShortcuts = async (keys: PlaybackShortcutKeys) => {
    const valid = validateShortcuts(keys);
    shortcutsEdited.current = true;
    setShortcuts(valid);
    try {
      await backend.savePlaybackShortcuts(valid);
    } catch {
      throw new Error("Shortcuts changed for this page. Connect the local backend to save them.");
    }
  };

  const refreshVocabulary = useCallback(() => setVocabularyRevision((count) => count + 1), []);

  return (
    <main className="local-shell">
      <header className="local-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">L</span>
          <div><h1>Local player</h1><p>LinguaPlay</p></div>
        </div>
        <label className="local-file-button">
          Open video
          <input type="file" accept="video/*,.mp4,.webm,.m4v,.mov,.mkv,.avi" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void selectVideo(file);
          }} />
        </label>
      </header>
      {fileError && <p className="notice" role="alert">{fileError}</p>}
      {selection ? (
        <PlayerWorkspace key={selection.key} media={selection.media} backend={backend}
          shortcuts={shortcuts} saveShortcuts={saveShortcuts} onVocabularySaved={refreshVocabulary} />
      ) : (
        <section className="card local-empty" aria-label="Video player">
          <p>Open a video from your computer to import timed subtitles or generate them from the audio.</p>
        </section>
      )}
      <VocabularyPanel backend={backend} revision={vocabularyRevision} />
    </main>
  );
}

interface WorkspaceProps {
  media: LocalMedia;
  backend: BackendClient;
  shortcuts: PlaybackShortcutKeys;
  saveShortcuts: (keys: PlaybackShortcutKeys) => Promise<void>;
  onVocabularySaved: () => void;
}

function PlayerWorkspace({ media, backend, shortcuts, saveShortcuts, onVocabularySaved }: WorkspaceProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [player, setPlayer] = useState<LocalPlayerSession | null>(null);
  const [diagnostics, setDiagnostics] = useState<ContentDiagnostics | null>(null);
  const [importing, setImporting] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [generationStatus, setGenerationStatus] = useState<TranscriptionStatus | "uploading" | null>(null);
  const [subtitleError, setSubtitleError] = useState("");
  const [mediaError, setMediaError] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const session = new LocalPlayerSession(video, media, backend, onVocabularySaved);
    setPlayer(session);
    const refresh = () => {
      const info = session.adapter.getMediaInfo();
      setDiagnostics({ platform: info.platform, adapter: session.adapter.name, media: info,
        video: session.adapter.getSnapshot(), subtitles: session.subtitles.getStatus() });
    };
    refresh();
    video.addEventListener("loadedmetadata", refresh);
    const timer = window.setInterval(refresh, 250);
    return () => {
      window.clearInterval(timer);
      video.removeEventListener("loadedmetadata", refresh);
      session.close();
    };
  }, [media, backend, onVocabularySaved]);

  useEffect(() => {
    if (!player) return;
    return registerPlaybackShortcuts(window, () => shortcuts, (action) => {
      const { adapter, subtitles } = player;
      if (!adapter.detect()) return false;
      if (action === "previous" || action === "replay" || action === "next") {
        return subtitles.controlLearning({ command: "jumpToCue", direction: action });
      }
      if (action === "togglePlay") {
        if (adapter.getSnapshot().paused) {
          void adapter.play().catch((error: unknown) => setMediaError(errorText(error, "Playback failed.")));
        } else {
          adapter.pause();
        }
      } else {
        adapter.setPlaybackRate({ slow: 0.75, normal: 1, fast: 1.25 }[action]);
      }
      return true;
    });
  }, [player, shortcuts]);

  const importTrack = async (file: File) => {
    if (!player) return;
    setSubtitleError("");
    setImporting(true);
    try {
      await player.importSubtitles(file);
    } catch (error) {
      setSubtitleError(errorText(error, "Could not import the subtitle file."));
    } finally {
      setImporting(false);
    }
  };

  const translate = async (id: string) => {
    if (!player) return;
    setSubtitleError("");
    setTranslating(true);
    try {
      await player.translateSubtitles();
    } catch (error) {
      if (player.subtitles.getStatus().translationId === id) {
        setSubtitleError(errorText(error, "Could not translate the subtitles."));
      }
    } finally {
      setTranslating(false);
    }
  };

  const generate = async () => {
    if (!player || generationStatus) return;
    setSubtitleError("");
    setGenerationStatus("uploading");
    try {
      if (await player.generateSubtitles(setGenerationStatus)) {
        const status = player.subtitles.getStatus();
        if (status.translationId && status.translationSource &&
            (status.displayMode === "both" || status.displayMode === "translation")) {
          void translate(status.translationId);
        }
      }
    } catch (error) {
      setSubtitleError(errorText(error, "Could not generate subtitles from this video."));
    } finally {
      setGenerationStatus(null);
    }
  };

  const seekCue = useCallback((start: number) => player?.adapter.seekTo(start), [player]);
  const subtitleStatus = diagnostics?.subtitles;
  const ready = Boolean(diagnostics?.video.detected);

  return (
    <>
      <div className="local-watch">
        <section className="card local-video" aria-labelledby="local-video-title">
          <h2 id="local-video-title" className="local-video-title">{media.file.name}</h2>
          <div className="local-video-stage">
            <video ref={videoRef} controls preload="metadata" aria-label={media.file.name}
              onError={() => setMediaError("The browser could not play this file. Try a supported video format.")} />
          </div>
          {mediaError && <p className="notice" role="alert">{mediaError}</p>}
          <div className="local-subtitle-actions">
            <label className="local-file-button local-file-button--secondary" aria-disabled={!ready || importing}>
              Import SRT or VTT
              <input type="file" accept=".srt,.vtt" disabled={!ready || importing} onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void importTrack(file);
              }} />
            </label>
            {generationStatus ? (
              <button className="local-file-button local-file-button--secondary" disabled={generationStatus === "cancelling"}
                onClick={() => { player?.cancelGeneration(); setGenerationStatus("cancelling"); }}>Cancel generation</button>
            ) : (
              <button className="local-file-button local-file-button--secondary" disabled={!ready || importing || translating}
                onClick={() => void generate()}>Generate subtitles</button>
            )}
          </div>
          {generationStatus && <p className="notice" role="status">
            {generationStatus === "uploading" ? "Preparing the file on this computer…" :
              generationStatus === "cancelling" ? "Cancelling generation…" : "Transcribing the audio on this computer…"}
          </p>}
          {player && subtitleStatus && <SubtitleTranslationControls status={subtitleStatus} translating={translating || importing}
            onSourceChange={(id, language) => {
              setSubtitleError("");
              try { player.subtitles.setSourceLanguage(id, language); }
              catch (error) { setSubtitleError(errorText(error, "Could not change the subtitle language.")); }
            }} onTranslate={(id) => void translate(id)} />}
          {subtitleStatus?.filename && <p className="notice" role="status">{subtitleStatus.filename} · {subtitleStatus.cueCount} cues</p>}
          {subtitleStatus?.state === "generated" && <p className="notice" role="status">
            Generated from audio · {subtitleStatus.cueCount} cues
          </p>}
          {subtitleError && <p className="notice" role="alert">{subtitleError}</p>}
        </section>
        <Transcript cues={player?.subtitles.getTimedCues()} current={player?.subtitles.getCurrentCueId()} seek={seekCue}
          targetLanguage={subtitleStatus?.translationSource && oppositeLanguage(subtitleStatus.translationSource)} />
      </div>
      {player && diagnostics && (
        <div className="local-settings">
          <LearningControls diagnostics={{ ...diagnostics, shortcuts }}
            onCommand={async (command) => {
              if (!player.subtitles.controlLearning(command)) throw new Error("No matching cue at this position.");
            }}
            onRate={(rate) => player.adapter.setPlaybackRate(rate)} onSaveShortcuts={saveShortcuts} />
          <section className="card" aria-labelledby="local-display-title">
            <h2 id="local-display-title">Subtitle display</h2>
            <label className="subtitle-display">
              <span>Show</span>
              <select value={diagnostics.subtitles.displayMode} disabled={!ready}
                onChange={(event) => player.subtitles.setDisplayMode(event.currentTarget.value as SubtitleDisplayMode)}>
                <option value="original">Original</option>
                <option value="translation">Translation only</option>
                <option value="both">Both</option>
                <option value="hidden">Hidden</option>
              </select>
            </label>
            <SubtitleAppearanceControls appearance={diagnostics.subtitles.appearance} disabled={!ready}
              onChange={(changes) => player.subtitles.updateAppearance(changes)} />
          </section>
        </div>
      )}
    </>
  );
}

const Transcript = memo(function Transcript({ cues, current, seek, targetLanguage }: {
  cues?: readonly SubtitleCue[];
  current?: string;
  seek: (start: number) => void;
  targetLanguage?: TranslationLanguage;
}) {
  return (
    <section className="card local-transcript" aria-labelledby="local-transcript-title">
      <h2 id="local-transcript-title">Transcript</h2>
      {cues?.length ? (
        <ol className="local-cues">
          {cues.map((cue) => (
            <li key={cue.id}>
              <button aria-current={current === cue.id ? "true" : undefined} onClick={() => seek(cue.start)}>
                <time dateTime={`PT${cue.start}S`}>{cueTime(cue.start)}</time>
                <span>{cue.original}{cue.translation && <span className="local-cue-translation" lang={targetLanguage}>{cue.translation}</span>}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : <p className="notice">Import a subtitle file or generate subtitles from the audio.</p>}
    </section>
  );
});

function cueTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
