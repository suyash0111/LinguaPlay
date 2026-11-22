import { SubtitleSynchronizer } from "./SubtitleSynchronizer";
import type { SubtitleRenderTarget } from "./SubtitleRenderer";
import type { SubtitleCue, SubtitleTrack } from "./models";


export class SubtitleEngine {
  private readonly synchronizer = new SubtitleSynchronizer();
  private renderedCueId: string | null = null;

  constructor(private readonly renderer: SubtitleRenderTarget) {}

  setTrack(track: SubtitleTrack): void {
    this.synchronizer.setTrack(track);
    this.renderedCueId = null;
    this.renderer.render(null);
  }

  update(currentTime: number): SubtitleCue | null {
    const cue = this.synchronizer.getCueAt(currentTime);
    const cueId = cue?.id ?? null;
    if (cueId !== this.renderedCueId) {
      this.renderer.render(cue);
      this.renderedCueId = cueId;
    }
    return cue;
  }

  clear(): void {
    this.synchronizer.clear();
    this.renderedCueId = null;
    this.renderer.render(null);
  }

  getSynchronizer(): SubtitleSynchronizer {
    return this.synchronizer;
  }
}

