import type { SubtitleCue, SubtitleTrack } from "./models";
import { SubtitleSynchronizer } from "./SubtitleSynchronizer";

/** Keep the first timing for recognized speech, including when audio is heard again after a seek. */
export class AudioCaptionHistory {
  readonly clock = new SubtitleSynchronizer();
  private readonly cues = new Map<string, SubtitleCue>();
  private ordered: SubtitleCue[] = [];
  private readonly languages = new Set<string>();

  add(track: SubtitleTrack): SubtitleCue | undefined {
    let changed = false;
    let latest: SubtitleCue | undefined;
    for (const cue of track.cues) {
      const previous = this.cues.get(cue.id);
      if (previous) {
        if (cue.translation && previous.translation !== cue.translation) {
          latest = { ...previous, translation: cue.translation };
          this.cues.set(cue.id, latest);
          changed = true;
        }
        continue;
      }
      // A second recognition pass may split the same sentence differently.
      let start = cue.start;
      let end = cue.end;
      for (const known of this.ordered) {
        if (known.end <= start) continue;
        if (known.start >= end) break;
        if (known.start <= start) start = known.end;
        else end = known.start;
      }
      if (start >= end) continue;
      latest = { ...cue, start, end, language: cue.language ?? track.language };
      this.cues.set(cue.id, latest);
      changed = true;
    }
    if (changed) {
      this.languages.add(track.language);
      this.ordered = [...this.cues.values()].sort((a, b) => a.start - b.start);
      this.clock.setTrack(this.track());
    }
    return latest;
  }

  track(): SubtitleTrack {
    const language = this.languages.size === 1 ? [...this.languages][0] : "und";
    return { id: "heard-speech", language, source: "tab-audio", cues: this.ordered };
  }
}
