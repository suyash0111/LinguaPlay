import { watchPlayerCaptions } from "./watchPlayerCaptions";

it("mirrors only enabled caption lines and restores the native display on cleanup", async () => {
  document.body.innerHTML = `
    <div id="movie_player">
      <video class="html5-main-video"></video>
      <button class="ytp-subtitles-button" aria-pressed="false"></button>
      <div class="ytp-caption-window-container">
        <div class="ytp-caption-window-settings">English</div>
        <div class="caption-window">
          <div class="caption-visual-line"><span class="ytp-caption-segment">First line</span></div>
          <div class="caption-visual-line"><span class="ytp-caption-segment">Second line</span></div>
        </div>
      </div>
    </div>`;
  const button = document.querySelector("button")!;
  const nativeCue = document.querySelector<HTMLElement>(".caption-window")!;
  const onTrack = vi.fn();
  const stop = watchPlayerCaptions(document, onTrack);

  try {
    expect(onTrack).toHaveBeenLastCalledWith(expect.objectContaining({ cues: [] }));
    expect(nativeCue.style.visibility).toBe("");

    button.setAttribute("aria-pressed", "true");
    await Promise.resolve();
    expect(onTrack).toHaveBeenLastCalledWith(expect.objectContaining({
      source: "youtube-live",
      cues: [expect.objectContaining({ original: "First line\nSecond line" })],
    }));
    expect(nativeCue.style.visibility).toBe("hidden");

    const player = document.getElementById("movie_player")!;
    player.classList.add("ad-showing");
    await Promise.resolve();
    expect(onTrack).toHaveBeenLastCalledWith(expect.objectContaining({ cues: [] }));
    expect(nativeCue.style.visibility).toBe("");

    player.classList.remove("ad-showing");
    await Promise.resolve();
    expect(onTrack).toHaveBeenLastCalledWith(expect.objectContaining({
      cues: [expect.objectContaining({ original: "First line\nSecond line" })],
    }));

    button.setAttribute("aria-pressed", "false");
    await Promise.resolve();
    expect(onTrack).toHaveBeenLastCalledWith(expect.objectContaining({ cues: [] }));
    expect(nativeCue.style.visibility).toBe("");

    button.setAttribute("aria-pressed", "true");
    await Promise.resolve();
    expect(nativeCue.style.visibility).toBe("hidden");
  } finally {
    stop?.();
    expect(nativeCue.style.visibility).toBe("");
    document.body.replaceChildren();
  }
});
