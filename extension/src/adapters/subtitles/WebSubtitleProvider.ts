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

  async discoverTracks(): Promise<SubtitleTrackInfo[]> {
    this.tracks.clear();
    const tracks = Array.from(this.video.textTracks).filter(isCaption);
    const selected = tracks.find(track => track.mode === "showing") ??
      tracks.find(track => track.mode === "hidden") ?? tracks[0];
    if (!selected) return [];
    const element = Array.from(this.video.querySelectorAll("track")).find(el => el.track === selected);
    // In-band streams may expose just the current segment. Follow their cue changes live.
    if (!element) return [];
    if (selected.mode === "disabled") {
      selected.mode = "hidden";
      this.enabled.add(selected);
    }
    if (!selected.cues?.length) return [];
    const id = "native-" + tracks.indexOf(selected);
    this.tracks.set(id, selected);
    return [{ id, label: selected.label, language: selected.language || "und", source: "html5-track" }];
  }

  async loadTrack(info: SubtitleTrackInfo): Promise<SubtitleTrack> {
    const track = this.tracks.get(info.id);
    const cues = Array.from(track?.cues ?? []).flatMap((cue, index) => {
      const original = cueText(cue);
      if (!original || !Number.isFinite(cue.startTime) || !Number.isFinite(cue.endTime) ||
          cue.endTime <= cue.startTime) return [];
      return [{ id: info.id + ":" + index, start: cue.startTime, end: cue.endTime, original }];
    });
    return createTrack({ trackId: info.id, language: info.language, source: info.source }, cues);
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
    const element = Array.from(this.video.querySelectorAll("track")).find(el => el.track === track);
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
