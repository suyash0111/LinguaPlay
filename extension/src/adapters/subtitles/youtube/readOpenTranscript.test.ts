import { readOpenTranscript } from "./readOpenTranscript";

const row = (timestamp: string, line: string) => `
  <transcript-segment-view-model>
    <div class="ytwTranscriptSegmentViewModelTimestamp">${timestamp}</div>
    <div class="ytwTranscriptSegmentViewModelTimestampA11yLabel">Timestamp label</div>
    <span class="ytAttributedStringHost" role="text">${line}</span>
  </transcript-segment-view-model>`;

describe("readOpenTranscript", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/watch?v=sample");
    document.body.innerHTML = `
      <ytd-watch-flexy video-id="sample">
        <ytd-engagement-panel-section-list-renderer visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED">
          ${row("0:16", "Last")}
          ${row("0:01", "First")}
          ${row("0:01", "Continuation")}
          ${row("0:99", "Invalid")}
          ${row("0:20", "Past the duration")}
        </ytd-engagement-panel-section-list-renderer>
      </ytd-watch-flexy>`;
  });

  afterEach(() => {
    window.history.replaceState(null, "", "/");
    document.body.replaceChildren();
  });

  it("uses rendered starts, merges timestamp ties, and bounds the final cue", () => {
    const track = readOpenTranscript(document, 19);
    expect(track).toMatchObject({ source: "youtube-transcript", language: "und" });
    expect(track?.cues).toMatchObject([
      { start: 1, end: 16, original: "First\nContinuation" },
      { start: 16, end: 19, original: "Last" },
    ]);
  });

  it("ignores transcripts left behind after navigation and closed panels", () => {
    window.history.replaceState(null, "", "/watch?v=another");
    expect(readOpenTranscript(document, 19)).toBeNull();
    window.history.replaceState(null, "", "/watch?v=sample");
    document.querySelector("ytd-engagement-panel-section-list-renderer")
      ?.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_HIDDEN");
    expect(readOpenTranscript(document, 19)).toBeNull();
  });
});
