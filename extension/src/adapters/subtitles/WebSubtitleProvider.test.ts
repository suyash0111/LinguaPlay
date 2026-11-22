import { WebSubtitleProvider } from "./WebSubtitleProvider";
import { captionSelector, visibleCaptionText } from "./visiblePlayerCaptions";

function player(native: boolean) {
  const video = document.createElement("video");
  document.body.replaceChildren(video);
  const track = Object.assign(new EventTarget(), {
    kind: "subtitles", mode: native ? "disabled" : "showing", label: "Deutsch", language: "de",
    cues: [{ startTime: 1, endTime: 3, text: "<b>Guten</b> Tag." },
      { startTime: 4, endTime: 3, text: "invalid" }],
    activeCues: [{ startTime: 1, endTime: 3, text: "Hallo!" }],
  });
  const list = Object.assign(new EventTarget(), { length: 1, 0: track });
  Object.defineProperty(video, "textTracks", { value: list });
  if (native) {
    const element = document.createElement("track");
    Object.defineProperty(element, "track", { value: track });
    video.append(element);
  }
  return { provider: new WebSubtitleProvider(video), track, video };
}

it("loads a browser track into sorted timed cues and restores its mode on disconnect", async () => {
  const { provider, track } = player(true);
  const stop = provider.onTracksChanged(vi.fn());
  const [info] = await provider.discoverTracks();
  expect(track.mode).toBe("hidden");
  expect(await provider.loadTrack(info)).toMatchObject({ language: "de",
    cues: [{ original: "Guten Tag.", start: 1, end: 3 }] });
  stop();
  expect(track.mode).toBe("disabled");
});

it("follows changes on an in-band track and clears expired text", async () => {
  const { provider, track } = player(false);
  expect(await provider.discoverTracks()).toEqual([]);
  const receive = vi.fn();
  const stop = provider.watchLiveTrack(receive);
  expect(receive.mock.lastCall?.[0].cues[0].original).toBe("Hallo!");
  track.activeCues = [];
  track.dispatchEvent(new Event("cuechange"));
  expect(receive.mock.lastCall?.[0].cues).toEqual([]);
  stop?.();
});

it.each([["www.netflix.com", "player-timedtext-text-container"], ["www.amazon.de", "atvwebplayersdk-captions-text"],
  ["www.primevideo.com", "atvwebplayersdk-captions-text"]])("reads displayed player caption text on %s", (host, className) => {
  const { video } = player(false);
  const caption = document.createElement("div");
  caption.className = className;
  caption.innerText = "Guten Abend.";
  video.after(caption);
  const rect = { width: 100, height: 100, left: 0, right: 100, top: 0, bottom: 100 } as DOMRect;
  vi.spyOn(video, "getBoundingClientRect").mockReturnValue(rect);
  vi.spyOn(caption, "getBoundingClientRect").mockReturnValue(rect);
  expect(visibleCaptionText(video, captionSelector(host)!)).toBe("Guten Abend.");
  caption.style.visibility = "hidden";
  expect(visibleCaptionText(video, captionSelector(host)!)).toBe("");
  expect(captionSelector(host + ".example.org")).toBe(null);
});
