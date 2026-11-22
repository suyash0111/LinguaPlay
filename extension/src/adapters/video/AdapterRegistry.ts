import { YouTubeAdapter } from "./YouTubeAdapter";
import { findWebVideo, WebVideoAdapter } from "./WebVideoAdapter";
import type { VideoAdapter } from "./VideoAdapter";

const specialized = new YouTubeAdapter();
let web: WebVideoAdapter | null = null;
let source = "";
let page = "";
let sequence = 0;
let lastScan = -Infinity;
let candidate: HTMLVideoElement | null = null;

export function hasDedicatedPlayer() { return specialized.matchesSite(); }

export function playbackPage(href: string) {
  const url = new URL(href);
  // Some players update the URL with the playhead on every user seek.
  const timestamp = /^(?:\d+(?:\.\d+)?|(?:\d+h)?(?:\d+m)?\d+s)$/;
  for (const key of ["t", "time", "start"]) {
    if (timestamp.test(url.searchParams.get(key) ?? "")) url.searchParams.delete(key);
  }
  if (/^#(?:t|time|start)=/.test(url.hash) && timestamp.test(url.hash.slice(url.hash.indexOf("=") + 1))) url.hash = "";
  return url.href;
}

export function findActiveVideoAdapter(): VideoAdapter | null {
  if (specialized.matchesSite()) return specialized.detect() ? specialized : null;
  // Diagnostics, keyboard actions and the player lifecycle can coincide in one tick.
  if (performance.now() - lastScan > 500 || candidate?.isConnected === false) {
    candidate = findWebVideo();
    lastScan = performance.now();
  }
  const previous = web?.getVideo();
  const currentPage = playbackPage(location.href);
  const video = candidate ?? (page === currentPage && previous?.isConnected ? previous : null);
  if (!video) { web = null; return null; }
  if (web?.getVideo() !== video || source !== video.currentSrc || page !== currentPage) {
    source = video.currentSrc;
    page = currentPage;
    web = new WebVideoAdapter(video, "web-" + performance.timeOrigin + "-" + ++sequence);
  }
  return web;
}
