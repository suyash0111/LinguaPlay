import { SubtitleSynchronizer } from "./SubtitleSynchronizer";
import type { SubtitleTrack } from "./models";


const track: SubtitleTrack = {
  id: "sync",
  language: "de",
  source: "test",
  cues: [
    { id: "one", start: 1, end: 3, original: "One" },
    { id: "two", start: 4, end: 6, original: "Two" },
    { id: "three", start: 8, end: 10, original: "Three" },
  ],
};


describe("SubtitleSynchronizer", () => {
  it("uses inclusive starts and exclusive ends", () => {
    const synchronizer = new SubtitleSynchronizer(track);

    expect(synchronizer.getCueAt(0.999)).toBeNull();
    expect(synchronizer.getCueAt(1)?.id).toBe("one");
    expect(synchronizer.getCueAt(2.999)?.id).toBe("one");
    expect(synchronizer.getCueAt(3)).toBeNull();
  });

  it("handles forward and backward seeking", () => {
    const synchronizer = new SubtitleSynchronizer(track);

    expect(synchronizer.getCueAt(8.5)?.id).toBe("three");
    expect(synchronizer.getCueAt(4.5)?.id).toBe("two");
    expect(synchronizer.getCueAt(1.5)?.id).toBe("one");
  });

  it("finds a longer overlapping cue after a shorter cue expires", () => {
    const synchronizer = new SubtitleSynchronizer({
      id: "overlap",
      language: "en",
      source: "test",
      cues: [
        { id: "long", start: 0, end: 10, original: "Long" },
        { id: "short", start: 5, end: 6, original: "Short" },
      ],
    });

    expect(synchronizer.getCueAt(5.5)?.id).toBe("short");
    expect(synchronizer.getCueAt(7)?.id).toBe("long");
  });

  it("clears its current index for gaps and invalid time values", () => {
    const synchronizer = new SubtitleSynchronizer(track);

    expect(synchronizer.getCueAt(1.5)?.id).toBe("one");
    expect(synchronizer.getCueAt(3.5)).toBeNull();
    expect(synchronizer.getCurrentIndex()).toBe(-1);
    expect(synchronizer.getCueAt(Number.NaN)).toBeNull();
  });

  it("navigates timed cues and gaps without skipping the next cue", () => {
    const synchronizer = new SubtitleSynchronizer(track);
    expect(synchronizer.getNavigationCue(0, "next")?.id).toBe("one");
    expect(synchronizer.getNavigationCue(0, "previous")).toBeNull();
    expect(synchronizer.getNavigationCue(4.5, "previous")?.id).toBe("one");
    expect(synchronizer.getNavigationCue(4.5, "replay")?.id).toBe("two");
    expect(synchronizer.getNavigationCue(6.5, "replay")?.id).toBe("two");
    expect(synchronizer.getNavigationCue(6.5, "next")?.id).toBe("three");
    expect(synchronizer.getNavigationCue(10, "next")).toBeNull();
  });
});

