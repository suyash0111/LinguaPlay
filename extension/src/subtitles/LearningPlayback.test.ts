import { GenericHTML5Adapter } from "../adapters/video/GenericHTML5Adapter";
import type { VideoSnapshot } from "../adapters/video/VideoAdapter";
import { LearningPlayback } from "./LearningPlayback";
import { SubtitleSynchronizer } from "./SubtitleSynchronizer";

function setup(check?: (text: string) => Promise<boolean>) {
  const snapshot: VideoSnapshot = {
    detected: true, paused: false, currentTime: 1.99, duration: 8, playbackRate: 1,
  };
  const adapter = new GenericHTML5Adapter(document);
  vi.spyOn(adapter, "getSnapshot").mockImplementation(() => ({ ...snapshot }));
  vi.spyOn(adapter, "getCurrentTime").mockImplementation(() => snapshot.currentTime);
  const seek = vi.spyOn(adapter, "seekTo").mockImplementation((time) => { snapshot.currentTime = time; });
  const pause = vi.spyOn(adapter, "pause").mockImplementation(() => { snapshot.paused = true; });
  const track = new SubtitleSynchronizer({ id: "lesson", source: "test", language: "de", cues: [
    { id: "short", start: 1, end: 2, original: "Hallo Welt!" },
    { id: "long", start: 2, end: 4, original: "Eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf." },
  ] });
  const playback = new LearningPlayback(adapter, check);
  return { snapshot, seek, pause, track, playback };
}

it("loops the current cue at its end and releases it on an outside seek", () => {
  const { snapshot, seek, track, playback, pause } = setup();
  playback.run({ command: "setAutoPause", mode: "every" }, track);
  expect(playback.run({ command: "toggleLoop" }, track)).toBe(true);
  playback.update(track, 0);
  snapshot.currentTime = 2.01;
  expect(playback.update(track, 16)).toBe(1);
  expect(seek).toHaveBeenCalledExactlyOnceWith(1);
  expect(playback.getStatus().loop).toBe(true);
  expect(pause).not.toHaveBeenCalled();
  snapshot.currentTime = 5;
  snapshot.seeking = true;
  expect(playback.update(track, 32)).toBe(5);
  expect(playback.getStatus().loop).toBe(false);
});

it("holds the finished cue on screen and lets playback resume into the next cue", () => {
  const { snapshot, track, playback, pause } = setup();
  playback.run({ command: "setAutoPause", mode: "every" }, track);
  playback.update(track, 0);
  snapshot.currentTime = 2.01;
  expect(playback.update(track, 16)).toBeCloseTo(1.975);
  expect(pause).toHaveBeenCalledTimes(1);
  playback.update(track, 32);
  snapshot.paused = false;
  playback.update(track, 48);
  snapshot.currentTime = 2.01;
  expect(playback.update(track, 64)).toBe(2.01);
  expect(pause).toHaveBeenCalledTimes(1);
});

it("pauses only after a long cue in long mode and skips a seek jump", () => {
  const { snapshot, track, playback, pause } = setup();
  playback.run({ command: "setAutoPause", mode: "long" }, track);
  playback.update(track, 0);
  snapshot.currentTime = 2.01;
  expect(playback.update(track, 16)).toBe(2.01);
  snapshot.currentTime = 7;
  expect(playback.update(track, 32)).toBe(7);
  expect(pause).not.toHaveBeenCalled();
  snapshot.currentTime = 3.99;
  playback.update(track, 48);
  snapshot.currentTime = 4.01;
  expect(playback.update(track, 64)).toBeCloseTo(3.975);
  expect(pause).toHaveBeenCalledTimes(1);
});

it("uses confirmed vocabulary results and forgives an unavailable backend", async () => {
  const check = vi.fn().mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("offline"));
  const { snapshot, track, playback, pause } = setup(check);
  playback.run({ command: "setAutoPause", mode: "unknown" }, track);
  playback.update(track, 0);
  await Promise.resolve();
  snapshot.currentTime = 2.01;
  expect(playback.update(track, 16)).toBeCloseTo(1.975);
  expect(pause).toHaveBeenCalledTimes(1);
  snapshot.paused = false;
  snapshot.currentTime = 3.99;
  playback.update(track, 32);
  await vi.waitFor(() => expect(playback.getStatus().vocabularyUnavailable).toBe(true));
  snapshot.currentTime = 4.01;
  expect(playback.update(track, 48)).toBe(4.01);
  expect(pause).toHaveBeenCalledTimes(1);
});
