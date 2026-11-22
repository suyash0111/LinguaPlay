export type CueDirection = "previous" | "replay" | "next";
export type AutoPauseMode = "off" | "every" | "unknown" | "long";

export type LearningCommand =
  | { command: "jumpToCue"; direction: CueDirection }
  | { command: "toggleLoop" }
  | { command: "setAutoPause"; mode: AutoPauseMode };

export interface LearningPlaybackStatus {
  loop: boolean;
  canLoop: boolean;
  autoPause: AutoPauseMode;
  vocabularyUnavailable: boolean;
  vocabularyChecking?: boolean;
}

export type ShortcutAction = CueDirection | "togglePlay" | "slow" | "normal" | "fast";
export type PlaybackShortcutKeys = Record<ShortcutAction, string | null>;

export type PlaybackBackendRequest =
  | { type: "LINGUAPLAY_CHECK_CUE_VOCABULARY"; text: string }
  | { type: "LINGUAPLAY_GET_PLAYBACK_SHORTCUTS" };
