import { GenericHTML5Adapter } from "./GenericHTML5Adapter";


describe("GenericHTML5Adapter", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("detects and reports an HTML5 video", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "duration", { value: 120, configurable: true });
    video.currentTime = 12;
    video.playbackRate = 1.25;
    document.body.append(video);

    const adapter = new GenericHTML5Adapter(document);

    expect(adapter.detect()).toBe(true);
    expect(adapter.getSnapshot()).toMatchObject({
      detected: true,
      currentTime: 12,
      duration: 120,
      playbackRate: 1.25,
    });
  });

  it("clamps relative seeks to the video duration", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "duration", { value: 30, configurable: true });
    video.currentTime = 28;
    document.body.append(video);

    const adapter = new GenericHTML5Adapter(document);
    adapter.seek(5);
    expect(video.currentTime).toBe(30);
    adapter.seek(-60);
    expect(video.currentTime).toBe(0);
  });
});

