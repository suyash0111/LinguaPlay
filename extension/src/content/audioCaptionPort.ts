import type { VideoAdapter } from "../adapters/video/VideoAdapter";
import type { SubtitleSession } from "../subtitles/SubtitleSession";
import type { SubtitleTrack } from "../subtitles/models";

export function attachAudioCaptions(port: chrome.runtime.Port, adapter: VideoAdapter, session: SubtitleSession) {
  const video = adapter.getVideo();
  if (!video) { port.disconnect(); return; }
  const media = adapter.getMediaInfo();
  const key = media.mediaId ?? media.url;
  let epoch = 0;
  let waiting = false;
  let wasPlaying = false;
  let output: ReturnType<SubtitleSession["beginAudioCaptions"]> | undefined;
  const events = new AbortController();
  const cleanup = () => { events.abort(); output?.close(); output = undefined; };
  const close = () => {
    if (events.signal.aborted) return;
    cleanup();
    port.disconnect();
  };
  const current = () => {
    const info = adapter.getMediaInfo();
    return video.isConnected && adapter.getVideo() === video && (info.mediaId ?? info.url) === key &&
      (!output || session.getStatus().state === "listening");
  };
  const state = (discontinuity = false) => {
    if (!current()) { close(); return; }
    const playing = !video.paused && !video.ended && !video.seeking && !waiting &&
      !adapter.isAdPlaying?.() && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
    if (discontinuity || playing !== wasPlaying) {
      epoch++;
      output?.refresh();
    }
    wasPlaying = playing;
    port.postMessage({ type: "playback", epoch, playing, position: video.currentTime, rate: video.playbackRate,
      measuredAt: performance.timeOrigin + performance.now() });
  };
  port.onDisconnect.addListener(cleanup);
  port.onMessage.addListener((message: { type: string; key?: string; epoch?: number; track?: SubtitleTrack }) => {
    if (events.signal.aborted) return;
    if (message.type === "start" && !output) {
      if (message.key !== key || !current()) { close(); return; }
      output = session.beginAudioCaptions();
      const options = { signal: events.signal };
      for (const event of ["playing", "seeked", "pause", "ended"]) {
        video.addEventListener(event, () => { waiting = false; state(); }, options);
      }
      video.addEventListener("waiting", () => { waiting = true; state(); }, options);
      for (const event of ["seeking", "ratechange"]) video.addEventListener(event, () => state(true), options);
      const timer = window.setInterval(() => state(), 500);
      events.signal.addEventListener("abort", () => window.clearInterval(timer));
      state();
    } else if (message.type === "caption" && message.track && current()) {
      output?.add(message.track, wasPlaying && message.epoch === epoch);
    }
  });
  return close;
}
