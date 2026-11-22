import type { CueDirection } from "../shared/learningPlayback";
import type { SubtitleCue, SubtitleTrack } from "./models";


export class SubtitleSynchronizer {
  private cues: SubtitleCue[] = [];
  private prefixMaximumEnd: number[] = [];
  private currentIndex = -1;

  constructor(track?: SubtitleTrack) {
    if (track) this.setTrack(track);
  }

  setTrack(track: SubtitleTrack): void {
    this.cues = track.cues
      .map((cue, originalIndex) => ({ cue, originalIndex }))
      .sort(
        (left, right) =>
          left.cue.start - right.cue.start ||
          left.cue.end - right.cue.end ||
          left.originalIndex - right.originalIndex,
      )
      .map(({ cue }) => cue);
    this.prefixMaximumEnd = [];
    let maximumEnd = Number.NEGATIVE_INFINITY;
    for (const cue of this.cues) {
      maximumEnd = Math.max(maximumEnd, cue.end);
      this.prefixMaximumEnd.push(maximumEnd);
    }
    this.currentIndex = -1;
  }

  clear(): void {
    this.cues = [];
    this.prefixMaximumEnd = [];
    this.currentIndex = -1;
  }

  getCueAt(time: number): SubtitleCue | null {
    if (!Number.isFinite(time) || time < 0 || this.cues.length === 0) {
      this.currentIndex = -1;
      return null;
    }

    const cachedCue = this.cues[this.currentIndex];
    if (cachedCue && containsTime(cachedCue, time)) {
      return cachedCue;
    }

    const latestStartedIndex = this.findLatestStartedIndex(time);
    for (let index = latestStartedIndex; index >= 0; index -= 1) {
      if (this.prefixMaximumEnd[index] <= time) break;
      if (containsTime(this.cues[index], time)) {
        this.currentIndex = index;
        return this.cues[index];
      }
    }

    this.currentIndex = -1;
    return null;
  }

  getCurrentIndex(): number {
    return this.currentIndex;
  }

  getCurrentCue(): SubtitleCue | null {
    return this.cues[this.currentIndex] ?? null;
  }

  getCueCount(): number {
    return this.cues.length;
  }

  getNavigationCue(time: number, direction: CueDirection): SubtitleCue | null {
    if (!Number.isFinite(time) || !this.cues.length) return null;
    const active = this.getCueAt(time);
    if (direction === "replay" && active) return active;
    if (direction === "previous" && active) {
      let index = this.currentIndex - 1;
      while (index >= 0 && this.cues[index].start === active.start) index -= 1;
      return this.cues[index] ?? null;
    }
    const latestStarted = this.findLatestStartedIndex(time);
    if (direction === "next") return this.cues[latestStarted + 1] ?? null;
    if (direction === "replay") return this.cues[Math.max(latestStarted, 0)];
    return this.cues[latestStarted] ?? null;
  }

  private findLatestStartedIndex(time: number): number {
    let low = 0;
    let high = this.cues.length - 1;
    let result = -1;

    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      if (this.cues[middle].start <= time) {
        result = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }

    return result;
  }
}

function containsTime(cue: SubtitleCue, time: number): boolean {
  return cue.start <= time && time < cue.end;
}

