import { findWebVideo, WebVideoAdapter } from "./WebVideoAdapter";
import { playbackPage } from "./AdapterRegistry";

function setBounds(video: HTMLVideoElement, width: number, height: number) {
  vi.spyOn(video, "getBoundingClientRect").mockReturnValue({
    left: 10, right: 10 + width, top: 20, bottom: 20 + height, width, height,
  } as DOMRect);
}

it("selects a large shadow player alongside a small preview and aligns its overlay", () => {
  const preview = document.createElement("video");
  const player = document.createElement("div");
  const main = document.createElement("video");
  player.attachShadow({ mode: "open" }).append(main);
  document.body.replaceChildren(preview, player);
  setBounds(preview, 160, 90);
  setBounds(main, 640, 360);
  expect(findWebVideo()).toBe(main);
  const adapter = new WebVideoAdapter(main, "lesson");
  const overlay = document.createElement("div");
  adapter.positionOverlay(overlay);
  expect(overlay.parentElement).toBe(document.body);
  expect([overlay.style.left, overlay.style.top, overlay.style.width, overlay.style.height])
    .toEqual(["10px", "20px", "640px", "360px"]);
});

it("keeps a video identity across timestamp links while distinguishing titles and routes", () => {
  const url = "https://example.test/watch?episode=4";
  expect(playbackPage(url + "&t=12.5")).toBe(playbackPage(url + "#t=1m30s"));
  expect(playbackPage(url)).not.toBe(playbackPage("https://example.test/watch?episode=5"));
  expect(playbackPage(url + "#/movie/2")).not.toBe(playbackPage(url + "#/movie/3"));
});
