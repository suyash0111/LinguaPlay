import type { SubtitleProvider, SubtitleTrackInfo } from "./SubtitleProvider";
import type { SubtitleTrack } from "../../subtitles/models";
import { createTrack, normalizeCueText } from "../../subtitles/parser-utils";
import { captionSelector, visibleCaptionText } from "./visiblePlayerCaptions";

const isCaption = (track: TextTrack) => track.kind === "subtitles" || track.kind === "captions";
function cueText(cue: TextTrackCue) {
  return "text" in cue && typeof cue.text === "string" ? normalizeCueText([cue.text]) : "";
}

export class WebSubtitleProvider implements SubtitleProvider {
  readonly name = "Web player captions";
  private readonly tracks = new Map<string, TextTrack>();
  private enabled = new Set<TextTrack>();
  constructor(private readonly video: HTMLVideoElement) {}
  isAvailable() { return this.video.isConnected; }

  async discoverTracks(preferredLanguages?: readonly string[]): Promise<SubtitleTrackInfo[]> {
    this.tracks.clear();
    const tracks = Array.from(this.video.textTracks).filter(isCaption);
    if (preferredLanguages) {
      return tracks.flatMap((track, index) => {
        const language = track.language.toLowerCase().split("-")[0];
        if (!preferredLanguages.includes(language) || !this.trackElement(track)) return [];
        return [this.describeTrack(track, index)];
      });
    }
    const selected = tracks.find(track => track.mode === "showing") ??
      tracks.find(track => track.mode === "hidden") ?? tracks[0];
    if (!selected) return [];
    // In-band streams may expose just the current segment. Follow their cue changes live.
    if (!this.trackElement(selected)) return [];
    this.enable(selected);
    if (!selected.cues?.length) return [];
    return [this.describeTrack(selected, tracks.indexOf(selected))];
  }

  async loadTrack(info: SubtitleTrackInfo): Promise<SubtitleTrack> {
    const track = this.tracks.get(info.id);
    if (!track) throw new Error("The browser subtitle track changed.");
    this.enable(track);
    const element = this.trackElement(track);
    if (element && !track.cues?.length && element.readyState < 2) await waitForTrack(element);
    const cues = Array.from(track.cues ?? []).flatMap((cue, index) => {
      const original = cueText(cue);
      if (!original || !Number.isFinite(cue.startTime) || !Number.isFinite(cue.endTime) ||
          cue.endTime <= cue.startTime) return [];
      return [{ id: info.id + ":" + index, start: cue.startTime, end: cue.endTime, original }];
    });
    return createTrack({ trackId: info.id, language: info.language, source: info.source }, cues);
  }

  private trackElement(track?: TextTrack) {
    return Array.from(this.video.querySelectorAll("track")).find(element => element.track === track);
  }

  private enable(track: TextTrack) {
    if (track.mode === "disabled") {
      track.mode = "hidden";
      this.enabled.add(track);
    }
  }

  private describeTrack(track: TextTrack, index: number): SubtitleTrackInfo {
    const id = "native-" + index;
    this.tracks.set(id, track);
    return { id, label: track.label, language: track.language || "und", source: "html5-track" };
  }

  onTracksChanged(listener: (reason?: "captions") => void) {
    const list = this.video.textTracks;
    let showing = Array.from(list).find(track => isCaption(track) && track.mode === "showing");
    const changed = () => listener("captions");
    const modeChanged = () => {
      const next = Array.from(list).find(track => isCaption(track) && track.mode === "showing");
      if (showing !== next) { showing = next; changed(); }
    };
    const loaded = (event: Event) => { if (event.target instanceof HTMLTrackElement) changed(); };
    list.addEventListener("addtrack", changed);
    list.addEventListener("removetrack", changed);
    list.addEventListener("change", modeChanged);
    this.video.addEventListener("load", loaded, true);
    return () => {
      list.removeEventListener("addtrack", changed);
      list.removeEventListener("removetrack", changed);
      list.removeEventListener("change", modeChanged);
      this.video.removeEventListener("load", loaded, true);
      for (const track of this.enabled) if (track.mode === "hidden") track.mode = "disabled";
      this.enabled.clear();
    };
  }

  watchLiveTrack(onTrack: (track: SubtitleTrack) => void) {
    const tracks = Array.from(this.video.textTracks).filter(isCaption);
    const track = tracks.find(t => t.mode === "showing") ?? tracks.find(t => t.mode === "hidden");
    const element = this.trackElement(track);
    const selector = captionSelector(this.video.ownerDocument.location.hostname);
    if ((!track || element) && !selector) return null;
    let previous: string | undefined;
    const update = () => {
      const active = Array.from(track?.activeCues ?? []);
      const original = active.map(cueText).filter(Boolean).join("\n") ||
        (selector ? visibleCaptionText(this.video, selector) : "");
      if (original === previous) return;
      previous = original;
      const start = this.video.currentTime;
      onTrack({ id: "web-live", language: track?.language || "und", source: "web-live",
        cues: original ? [{ id: "web-live:" + start, start, end: start + 1, original }] : [] });
    };
    track?.addEventListener("cuechange", update);
    // Player DOM captions have no native cuechange event, including while paused.
    const timer = selector ? window.setInterval(update, 200) : undefined;
    update();
    return () => { track?.removeEventListener("cuechange", update); window.clearInterval(timer); };
  }
}

function waitForTrack(element: HTMLTrackElement): Promise<void> {
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer);
      element.removeEventListener("load", finish);
      element.removeEventListener("error", finish);
      resolve();
    };
    const timer = setTimeout(finish, 5000);
    element.addEventListener("load", finish);
    element.addEventListener("error", finish);
  });
}
