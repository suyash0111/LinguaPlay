import type { MediaInfo, VideoSnapshot } from "../adapters/video/VideoAdapter";
import type { SubtitleSessionStatus, TranslationTrack } from "../subtitles/SubtitleSession";
import type { SubtitleAppearance, SubtitleDisplayMode } from "../subtitles/models";
import type { LearningCommand, PlaybackShortcutKeys } from "./learningPlayback";
import type { TranslationLanguage } from "./translation";


export type VideoCommand =
  | { command: "play" }
  | { command: "pause" }
  | { command: "seek"; seconds: number }
  | { command: "setPlaybackRate"; rate: number };

export type ContentRequest =
  | { type: "LINGUAPLAY_GET_DIAGNOSTICS" }
  | { type: "LINGUAPLAY_IMPORT_OPEN_TRACK" }
  | { type: "LINGUAPLAY_IMPORT_SUBTITLE_FILE"; mediaKey: string; filename: string; text: string }
  | { type: "LINGUAPLAY_GET_TRANSLATION_TRACK" }
  | { type: "LINGUAPLAY_SELECT_ENGLISH_TRACK"; mediaKey: string }
  | { type: "LINGUAPLAY_SHOW_PREPARED_ENGLISH"; id: string }
  | { type: "LINGUAPLAY_SET_SOURCE_LANGUAGE"; id: string; language: TranslationLanguage }
  | { type: "LINGUAPLAY_APPLY_TRANSLATIONS"; id: string; translations: string[] }
  | { type: "LINGUAPLAY_SET_SUBTITLE_DISPLAY"; mode: SubtitleDisplayMode }
  | { type: "LINGUAPLAY_UPDATE_SUBTITLE_APPEARANCE"; changes: SubtitleAppearance }
  | { type: "LINGUAPLAY_LEARNING_COMMAND"; payload: LearningCommand }
  | { type: "LINGUAPLAY_SET_PLAYBACK_SHORTCUTS"; keys: PlaybackShortcutKeys }
  | { type: "LINGUAPLAY_VIDEO_COMMAND"; payload: VideoCommand };

export interface ContentDiagnostics {
  platform: string;
  adapter: string;
  media: MediaInfo | null;
  video: VideoSnapshot;
  subtitles: SubtitleSessionStatus;
  shortcuts?: PlaybackShortcutKeys;
}

export type ContentResponse =
  | { ok: true; diagnostics: ContentDiagnostics; translationTrack?: TranslationTrack }
  | { ok: false; error: string };
