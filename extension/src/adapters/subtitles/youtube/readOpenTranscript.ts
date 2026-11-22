import type { SubtitleTrack } from "../../../subtitles/models";

export function readOpenTranscript(
  documentRef: Document,
  duration: number,
): SubtitleTrack | null {
  const location = documentRef.location;
  const videoId = new URLSearchParams(location.search).get("v");
  const watchPage = documentRef.querySelector("ytd-watch-flexy");
  if (location.pathname !== "/watch" || !videoId ||
      watchPage?.getAttribute("video-id") !== videoId) return null;

  const openPanels = watchPage.querySelectorAll<HTMLElement>(
    'ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]:not([hidden])',
  );
  const panel = Array.from(openPanels).find((element) =>
    element.querySelector("transcript-segment-view-model"),
  );
  if (!panel) return null;
  if (Array.from(panel.querySelectorAll<HTMLInputElement>("input")).some((input) => input.value.trim())) {
    throw new Error("Clear the transcript search before importing.");
  }

  const trackId = `youtube-transcript:${videoId}`;
  const linesByStart = new Map<number, Set<string>>();
  for (const row of panel.querySelectorAll("transcript-segment-view-model")) {
    const label = row.querySelector(".ytwTranscriptSegmentViewModelTimestamp")?.textContent;
    const text = row.querySelector("span.ytAttributedStringHost")?.textContent?.trim();
    const start = parseTimestamp(label ?? "");
    if (start === null || !text || (duration > 0 && start >= duration)) continue;
    const lines = linesByStart.get(start) ?? new Set<string>();
    lines.add(text);
    linesByStart.set(start, lines);
  }
  const starts = [...linesByStart.keys()].sort((a, b) => a - b);
  if (starts.length === 0) return null;

  return {
    id: trackId,
    source: "youtube-transcript",
    language: panel.getAttribute("lang") || "und",
    cues: starts.map((start, index) => ({
      id: `${trackId}:${start}`,
      start,
      // YouTube's transcript rows show start times only.
      end: starts[index + 1] ?? Math.min(start + 4, duration > 0 ? duration : Infinity),
      original: [...linesByStart.get(start)!].join("\n"),
    })),
  };
}

function parseTimestamp(label: string): number | null {
  const match = /^(?:(\d+):)?(\d+):([0-5]\d)$/.exec(label.trim());
  if (!match) return null;
  const [, hours, minutes, seconds] = match;
  if (hours && Number(minutes) > 59) return null;
  const time = Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
  return Number.isSafeInteger(time) ? time : null;
}
