// Only observe caption elements the player is already displaying.
export function captionSelector(hostname: string): string | null {
  if (/(^|\.)netflix\.com$/i.test(hostname)) return ".player-timedtext-text-container";
  if (/(^|\.)primevideo\.com$/i.test(hostname) ||
      /(^|\.)amazon\.(com|de|co\.uk|co\.jp|com\.au|in|fr|it|es|ca|com\.br)$/i.test(hostname)) {
    return ".atvwebplayersdk-captions-text";
  }
  return null;
}

export function visibleCaptionText(video: HTMLVideoElement, selector: string) {
  const root = video.getRootNode() as Document | ShadowRoot;
  const player = video.getBoundingClientRect();
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(element => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > player.top && rect.top < player.bottom &&
      rect.right > player.left && rect.left < player.right && getComputedStyle(element).visibility === "visible";
  }).map(element => element.innerText.trim()).filter(Boolean).join("\n");
}
