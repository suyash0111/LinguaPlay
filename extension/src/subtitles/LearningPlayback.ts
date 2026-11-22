import type { VideoAdapter } from "../adapters/video/VideoAdapter";
import type { AutoPauseMode, LearningCommand, LearningPlaybackStatus } from "../shared/learningPlayback";
import type { SubtitleSynchronizer } from "./SubtitleSynchronizer";
import type { SubtitleCue } from "./models";

const longCueWords = 12;

type Sample = { cue: SubtitleCue | null; time: number; frame: number; playing: boolean };
type VocabularyCheck = { text: string; unknown: boolean | null };

export class LearningPlayback {
  private loopCue: SubtitleCue | null = null;
  private autoPause: AutoPauseMode = "off";
  private last: Sample | null = null;
  private pausedCueId: string | null = null;
  private vocabularyCheck: VocabularyCheck | null = null;
  private vocabularyUnavailable = false;

  constructor(
    private readonly video: VideoAdapter,
    private readonly containsUnknown?: (text: string) => Promise<boolean>,
  ) {}

  getStatus(): LearningPlaybackStatus {
    return {
      loop: this.loopCue !== null,
      canLoop: Boolean(this.last?.cue),
      autoPause: this.autoPause,
      vocabularyUnavailable: this.vocabularyUnavailable,
      vocabularyChecking: !this.vocabularyUnavailable && this.vocabularyCheck?.unknown === null,
    };
  }

  run(command: LearningCommand, track: SubtitleSynchronizer | null): boolean {
    if (command.command === "toggleLoop" && this.loopCue) {
      this.loopCue = null;
      this.last = null;
      return true;
    }
    if (command.command === "setAutoPause") {
      this.autoPause = command.mode;
      this.last = null;
      this.pausedCueId = null;
      this.refreshVocabulary();
      return true;
    }
    if (!track || this.video.isAdPlaying?.()) return false;
    const time = this.video.getCurrentTime();
    if (command.command === "toggleLoop") {
      const active = track.getCueAt(time);
      if (!active) return false;
      this.loopCue = active;
      this.last = null;
      return true;
    }
    const cue = track.getNavigationCue(time, command.direction);
    if (!cue) return false;
    this.resetTrack();
    this.video.seekTo(cue.start);
    return true;
  }

  update(track: SubtitleSynchronizer, frame: number): number {
    const snapshot = this.video.getSnapshot();
    const time = snapshot.currentTime;
    if (!snapshot.detected || this.video.isAdPlaying?.()) {
      this.last = null;
      return NaN;
    }

    const cue = track.getCueAt(time);
    const last = this.last;
    this.last = { cue, time, frame, playing: !snapshot.paused && !snapshot.seeking };
    const elapsed = last ? (frame - last.frame) / 1000 : 0;
    const continuous = Boolean(last?.playing && !snapshot.seeking &&
      (!snapshot.paused || snapshot.ended) && time > last.time && elapsed <= 0.25 &&
      time - last.time <= elapsed * snapshot.playbackRate + 0.08);

    if (this.loopCue && (time < this.loopCue.start || time >= this.loopCue.end)) {
      if (continuous && last && this.loopCue.start <= last.time && last.time < this.loopCue.end) {
        const start = this.loopCue.start;
        this.video.seekTo(start);
        this.last = null;
        if (snapshot.ended) void this.video.play().catch(() => undefined);
        return start;
      }
      this.loopCue = null;
    }

    const previous = last?.cue;
    if (!this.loopCue && continuous && previous && time >= previous.end &&
        previous.id !== this.pausedCueId && this.shouldPause(previous)) {
      const stopAt = previous.end - Math.min(0.025, (previous.end - previous.start) / 2);
      this.pausedCueId = previous.id;
      this.last = null;
      this.video.pause();
      this.video.seekTo(stopAt);
      return stopAt;
    }
    if (!snapshot.seeking && (cue?.id !== this.pausedCueId || (cue && time < cue.end - 0.05))) {
      this.pausedCueId = null;
    }
    if (this.autoPause === "unknown") this.checkVocabulary(cue ?? track.getNavigationCue(time, "next"));
    return time;
  }

  resetTrack(): void {
    this.loopCue = null;
    this.last = null;
    this.pausedCueId = null;
    this.refreshVocabulary();
  }

  refreshVocabulary(): void {
    this.vocabularyCheck = null;
    this.vocabularyUnavailable = false;
  }

  private shouldPause(cue: SubtitleCue): boolean {
    if (this.autoPause === "every") return true;
    if (this.autoPause === "long") {
      return (cue.original.match(/\p{L}+(?:['’-]\p{L}+)*/gu)?.length ?? 0) >= longCueWords;
    }
    return this.autoPause === "unknown" && this.vocabularyCheck?.text === cue.original &&
      this.vocabularyCheck.unknown === true;
  }

  private checkVocabulary(cue: SubtitleCue | null): void {
    if (!cue || cue.original === this.vocabularyCheck?.text) return;
    if (!this.containsUnknown) {
      this.vocabularyUnavailable = true;
      return;
    }
    const check: VocabularyCheck = { text: cue.original, unknown: null };
    this.vocabularyCheck = check;
    void this.containsUnknown(cue.original).then((unknown) => {
      if (this.vocabularyCheck !== check) return;
      check.unknown = unknown;
      this.vocabularyUnavailable = false;
    }).catch(() => {
      if (this.vocabularyCheck === check) this.vocabularyUnavailable = true;
    });
  }
}
