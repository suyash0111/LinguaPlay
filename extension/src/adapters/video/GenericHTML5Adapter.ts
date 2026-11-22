import type {
  MediaInfo,
  VideoAdapter,
  VideoSnapshot,
} from "./VideoAdapter";


export class GenericHTML5Adapter implements VideoAdapter {
  readonly name: string = "GenericHTML5Adapter";

  constructor(protected readonly documentRef: Document = document) {}

  detect(): boolean {
    return this.getVideo() !== null;
  }

  getVideo(): HTMLVideoElement | null {
    return this.documentRef.querySelector("video");
  }

  getOverlayHost(): HTMLElement | null {
    return this.getVideo()?.parentElement ?? null;
  }

  getCurrentTime(): number {
    return this.getVideo()?.currentTime ?? 0;
  }

  getDuration(): number {
    const duration = this.getVideo()?.duration ?? 0;
    return Number.isFinite(duration) ? duration : 0;
  }

  async play(): Promise<void> {
    const video = this.requireVideo();
    await video.play();
  }

  pause(): void {
    this.requireVideo().pause();
  }

  seek(seconds: number): void {
    this.seekTo(this.getCurrentTime() + seconds);
  }

  seekTo(seconds: number): void {
    if (!Number.isFinite(seconds)) throw new Error("Invalid playback position.");
    const video = this.requireVideo();
    const maximum = Number.isFinite(video.duration)
      ? video.duration
      : Number.MAX_SAFE_INTEGER;
    video.currentTime = Math.min(Math.max(seconds, 0), maximum);
  }

  setPlaybackRate(rate: number): void {
    if (!Number.isFinite(rate) || rate < 0.25 || rate > 4) {
      throw new Error("Playback rate must be between 0.25 and 4.");
    }
    this.requireVideo().playbackRate = rate;
  }

  getMediaInfo(): MediaInfo {
    return {
      platform: "Generic HTML5",
      title: this.documentRef.title || "Untitled video",
      url: this.documentRef.location.href,
    };
  }

  getSnapshot(): VideoSnapshot {
    const video = this.getVideo();
    return {
      detected: video !== null,
      currentTime: video?.currentTime ?? 0,
      duration: this.getDuration(),
      paused: video?.paused ?? true,
      playbackRate: video?.playbackRate ?? 1,
      seeking: video?.seeking ?? false,
      ended: video?.ended ?? false,
    };
  }

  protected requireVideo(): HTMLVideoElement {
    const video = this.getVideo();
    if (!video) {
      throw new Error("No HTML5 video element is currently available.");
    }
    return video;
  }
}
