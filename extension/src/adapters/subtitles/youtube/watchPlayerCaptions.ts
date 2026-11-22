import type { SubtitleTrack } from "../../../subtitles/models";

export function watchPlayerCaptions(
  documentRef: Document,
  onTrack: (track: SubtitleTrack) => void,
): (() => void) | null {
  const player = documentRef.querySelector("#movie_player");
  const video = player?.querySelector<HTMLVideoElement>("video.html5-main-video");
  if (!player || !video) return null;

  const trackId = "youtube-live";
  const hiddenWindows = new Map<HTMLElement, string>();
  let lastText: string | undefined;
  let cueNumber = 0;

  function restore(windowElement: HTMLElement, visibility: string) {
    if (windowElement.style.visibility === "hidden") {
      windowElement.style.visibility = visibility;
    }
    hiddenWindows.delete(windowElement);
  }

  const update = () => {
    const enabled = !player.classList.contains("ad-showing") &&
      !player.classList.contains("ad-interrupting") &&
      player.querySelector(".ytp-subtitles-button")
        ?.getAttribute("aria-pressed") === "true";
    const captionWindows = enabled
      ? Array.from(player.querySelectorAll<HTMLElement>(
          ".ytp-caption-window-container .caption-window",
        )).filter((element) => element.querySelector(".ytp-caption-segment"))
      : [];
    const original = captionWindows.flatMap((element) =>
      Array.from(element.querySelectorAll(".caption-visual-line"), (line) =>
        line.textContent?.trim() ?? ""),
    ).filter(Boolean).join("\n");

    if (original !== lastText) {
      lastText = original;
      const time = video.currentTime;
      // These times describe a live observation. The player owns the cue boundaries.
      const cues = original
        ? [{ id: `${trackId}:${++cueNumber}`, start: time, end: time, original }]
        : [];
      onTrack({ id: trackId, language: "und", source: trackId, cues });
    }

    for (const [element, visibility] of hiddenWindows) {
      if (!original || !captionWindows.includes(element)) restore(element, visibility);
    }
    if (!original) return;
    for (const element of captionWindows) {
      if (hiddenWindows.has(element)) continue;
      hiddenWindows.set(element, element.style.visibility);
      element.style.visibility = "hidden";
    }
  };

  update();
  const observer = new MutationObserver((changes) => {
    if (changes.some((change) => change.attributeName !== "class" || change.target === player)) {
      update();
    }
  });
  observer.observe(player, {
    attributes: true,
    attributeFilter: ["aria-pressed", "class"],
    characterData: true,
    childList: true,
    subtree: true,
  });
  return () => {
    observer.disconnect();
    for (const [element, visibility] of hiddenWindows) restore(element, visibility);
  };
}
