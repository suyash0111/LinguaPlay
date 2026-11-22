import { YouTubeAdapter } from "./YouTubeAdapter";


describe("YouTubeAdapter", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    document.title = "A language lesson - YouTube";
  });

  it("detects the YouTube player and exposes media metadata", () => {
    const video = document.createElement("video");
    video.className = "html5-main-video";
    document.body.append(video);

    const adapter = new YouTubeAdapter(document, window.location);

    expect(adapter.detect()).toBe(true);
    expect(adapter.getMediaInfo()).toMatchObject({
      platform: "YouTube",
      mediaId: "linguaplay-test",
      title: "A language lesson",
    });
  });
});

