export interface MediaInfo {
  platform: string;
  mediaId?: string;
  title: string;
  url: string | null;
}

export interface VideoSnapshot {
  detected: boolean;
  currentTime: number;
  duration: number;
  paused: boolean;
  playbackRate: number;
  seeking?: boolean;
  ended?: boolean;
}

export interface VideoAdapter {
  readonly name: string;

  detect(): boolean;
  getVideo(): HTMLVideoElement | null;
  getOverlayHost(): HTMLElement | null;
  positionOverlay?(overlay: HTMLElement): void;
  isAdPlaying?(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  play(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;
  seekTo(seconds: number): void;
  setPlaybackRate(rate: number): void;
  getMediaInfo(): MediaInfo;
  getSnapshot(): VideoSnapshot;
}
