import { GenericHTML5Adapter } from "./GenericHTML5Adapter";

// Keep playback and rendering pinned to the same element until the player changes.
export class WebVideoAdapter extends GenericHTML5Adapter {
  private lastBounds = "";
  constructor(private readonly video: HTMLVideoElement, readonly mediaId: string) {
    super(video.ownerDocument);
  }

  override getVideo() { return this.video; }

  override getMediaInfo() {
    return { ...super.getMediaInfo(), mediaId: this.mediaId };
  }

  override getOverlayHost() {
    const fullscreen = this.documentRef.fullscreenElement;
    if (fullscreen instanceof HTMLElement && fullscreen !== this.video && fullscreen.contains(this.video)) {
      return fullscreen;
    }
    return this.documentRef.body;
  }

  positionOverlay(overlay: HTMLElement) {
    const bounds = this.video.getBoundingClientRect();
    const host = this.getOverlayHost();
    if (host && overlay.parentElement !== host) host.append(overlay);
    const key = [bounds.left, bounds.top, bounds.width, bounds.height, overlay.dataset.position].join(",");
    if (overlay.style.position && key === this.lastBounds) return;
    this.lastBounds = key;
    Object.assign(overlay.style, {
      position: "fixed", inset: "auto", left: bounds.left + "px", top: bounds.top + "px",
      width: bounds.width + "px", height: bounds.height + "px",
      padding: (overlay.dataset.position === "middle" ? 0 : bounds.height * 0.09) + "px " + bounds.width * 0.05 + "px",
    });
  }
}

export function visibleArea(video: HTMLVideoElement) {
  const rect = video.getBoundingClientRect();
  if (!rect.width || !rect.height || getComputedStyle(video).visibility === "hidden") return 0;
  const width = Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0);
  const height = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
  return Math.max(0, width) * Math.max(0, height);
}

export function findWebVideo(root: Document | ShadowRoot = document): HTMLVideoElement | null {
  const videos = [...root.querySelectorAll("video")];
  // Many custom elements put the actual player in an open shadow tree.
  for (const element of root.querySelectorAll("*")) {
    const nested = element.shadowRoot && findWebVideo(element.shadowRoot);
    if (nested) videos.push(nested);
  }
  return videos.map(video => ({ video, area: visibleArea(video) })).filter(entry => entry.area > 0)
    .sort((a, b) => b.area - a.area || Number(a.video.paused) - Number(b.video.paused))[0]?.video ?? null;
}
