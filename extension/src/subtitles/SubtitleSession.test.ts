import type { SubtitleProvider, SubtitleTrackInfo } from "../adapters/subtitles/SubtitleProvider";
import { YouTubeSubtitleProvider } from "../adapters/subtitles/youtube/YouTubeSubtitleProvider";
import type { VideoAdapter } from "../adapters/video/VideoAdapter";
import { SubtitleSession, type SubtitleSessionStatus } from "./SubtitleSession";


describe("SubtitleSession", () => {
  let animationFrame: FrameRequestCallback | null;

  beforeEach(() => {
    animationFrame = null;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      animationFrame = callback;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("selects the default track, renders it, and reports ready diagnostics", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    let currentTime = 1.5;
    const adapter = createVideoAdapter(host, () => currentTime);
    const tracks: SubtitleTrackInfo[] = [
      { id: "en", language: "en", label: "English", source: "test" },
      {
        id: "de",
        language: "de",
        label: "German",
        source: "test",
        isDefault: true,
      },
    ];
    const provider = createSubtitleProvider(tracks);
    const statuses: SubtitleSessionStatus[] = [];
    const session = new SubtitleSession(
      adapter,
      provider,
      (status) => statuses.push(status),
      document,
      window,
    );

    await session.start();
    expect(provider.loadTrack).toHaveBeenCalledWith(tracks[1]);
    expect(session.getStatus()).toMatchObject({
      state: "ready",
      language: "de",
      cueCount: 1,
    });

    animationFrame?.(0);
    expect(document.querySelector("#linguaplay-subtitle-overlay")?.textContent).toContain(
      "Rendered cue",
    );

    currentTime = 3;
    animationFrame?.(16);
    expect(
      document.querySelector<HTMLElement>(".linguaplay-subtitle")?.hidden,
    ).toBe(true);

    session.stop();
    expect(document.getElementById("linguaplay-subtitle-overlay")).toBeNull();
    expect(statuses.at(-1)?.state).toBe("idle");
  });

  it("reports unavailable without mounting an overlay when no tracks exist", async () => {
    const host = document.createElement("div");
    const session = new SubtitleSession(
      createVideoAdapter(host, () => 0),
      createSubtitleProvider([]),
      () => undefined,
      document,
      window,
    );

    await session.start();

    expect(session.getStatus().state).toBe("unavailable");
    expect(document.getElementById("linguaplay-subtitle-overlay")).toBeNull();
  });

  it("prepares a German track before playback and keeps English on the original cue boundaries", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    let time = 0;
    const adapter = createVideoAdapter(host, () => time);
    const play = vi.spyOn(adapter, "play");
    const pause = vi.spyOn(adapter, "pause");
    const seek = vi.spyOn(adapter, "seekTo");
    const provider = createSubtitleProvider([]);
    const de = { id: "de", language: "de-DE", label: "German", source: "test" };
    vi.mocked(provider.discoverTracks).mockResolvedValueOnce([]).mockResolvedValueOnce([de]);
    let tracksChanged: (reason?: "captions") => void = () => undefined;
    provider.onTracksChanged = listener => { tracksChanged = listener; return () => undefined; };
    const session = new SubtitleSession(adapter, provider);
    await session.start();
    await session.selectTrackForEnglish();
    const track = session.getTranslationTrack();
    expect(track.source).toBe("de");
    expect(() => session.showPreparedEnglish(track.id)).toThrow("all English subtitles");
    session.applyTranslations(track.id, ["English cue"]);
    session.showPreparedEnglish(track.id);
    tracksChanged("captions");
    expect(session.getStatus().translationId).toBe(track.id);
    expect(host.querySelector(".linguaplay-subtitle__translation")?.textContent).toBe("");
    time = 1;
    animationFrame?.(16);
    expect(host.querySelector(".linguaplay-subtitle__translation")?.textContent).toBe("English cue");
    time = 2;
    animationFrame?.(32);
    expect(host.querySelector(".linguaplay-subtitle__translation")?.textContent).toBe("");
    expect(time).toBe(2);
    expect(play).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
    expect(seek).not.toHaveBeenCalled();
    session.stop();
  });

  it("uses an English timed track directly and rejects a replaced track", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const session = new SubtitleSession(createVideoAdapter(host, () => 1.5),
      createSubtitleProvider([{ id: "en", language: "en", label: "English", source: "test" }]));
    await session.start();
    await session.selectTrackForEnglish();
    const id = session.getTranslationTrack().id;
    session.showPreparedEnglish(id);
    expect(session.getStatus().displayMode).toBe("original");
    session.importFile("replacement.srt", "1\n00:00:01,000 --> 00:00:02,000\nNew track");
    expect(() => session.showPreparedEnglish(id)).toThrow("video or subtitle track changed");
    session.stop();
  });

  it("gives a timed-file fallback instead of starting audio capture when English preparation has no source", async () => {
    const host = document.createElement("div");
    const session = new SubtitleSession(createVideoAdapter(host, () => 0), createSubtitleProvider([]));
    await session.start();
    await expect(session.selectTrackForEnglish()).rejects.toThrow("Import a matching SRT/VTT file.");
    expect(session.getStatus().state).toBe("unavailable");
    session.stop();
  });

  it("keeps supplied wording out of audio mode and restores the imported track on stop", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const session = new SubtitleSession(createVideoAdapter(host, () => 1), createSubtitleProvider([]));
    await session.start();
    session.importFile("de.srt", "1\n00:00:00,000 --> 00:00:03,000\nImportiert");
    const audio = session.beginAudioCaptions();
    const track = { id: "speech", source: "tab-audio", language: "de",
      cues: [{ id: "line", start: 0, end: 2, original: "Guten Tag.", translation: "Hello." }] };
    audio.add(track, true);
    expect(host.textContent).toBe("Guten Tag.Hello.");
    session.setDisplayMode("hidden");
    expect(host.querySelector<HTMLElement>(".linguaplay-subtitle")?.hidden).toBe(true);
    audio.close();
    audio.add(track, false);
    expect(session.getStatus().state).toBe("file");
    expect(session.getTimedCues()[0].original).toBe("Importiert");
    session.stop();
  });

  it("shows new speech during playback even if a different timed track covers that passage", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const session = new SubtitleSession(createVideoAdapter(host, () => 3), createSubtitleProvider([]));
    await session.start();
    session.importFile("de.srt", "1\n00:00:00,000 --> 00:00:08,000\nAndere Formulierung");
    const audio = session.beginAudioCaptions();
    expect(host.textContent).toBe("");
    audio.add({ id: "speech", source: "tab-audio", language: "en", cues: [
      { id: "phrase", start: 1.1, end: 2.5, original: "Listen closely." },
    ] }, true);
    expect(host.textContent).toBe("Listen closely.");
    audio.add({ id: "speech", source: "tab-audio", language: "en", cues: [
      { id: "phrase", start: 1.1, end: 2.5, original: "Listen closely.", translation: "Hör genau hin." },
    ] }, true);
    expect(host.querySelector(".linguaplay-subtitle__translation")?.getAttribute("lang")).toBe("de");
    expect(host.textContent).toBe("Listen closely.Hör genau hin.");
    audio.refresh();
    expect(host.textContent).toBe("");
    audio.close();
    session.stop();
  });

  it("keeps late results at their captured times after a seek and retains the timed track after stop", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    let time = 90;
    const session = new SubtitleSession(createVideoAdapter(host, () => time), createSubtitleProvider([]));
    await session.start();
    const audio = session.beginAudioCaptions();
    audio.add({ id: "w", language: "de", source: "tab-audio",
      cues: [{ id: "word", start: 10, end: 12, original: "Hallo", translation: "Hello" }] }, false);
    expect(host.textContent).toBe("");
    time = 10;
    audio.refresh();
    expect(host.textContent).toBe("HalloHello");
    time = 12;
    animationFrame?.(16);
    expect(host.textContent).toBe("");
    audio.close();
    expect(session.getStatus().state).toBe("generated");
    time = 11;
    animationFrame?.(32);
    expect(host.textContent).toBe("HalloHello");
    session.stop();
  });

  it("keeps the full-track failure visible while using live captions", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const provider = createSubtitleProvider([
      { id: "en", language: "en", label: "English", source: "test" },
    ]);
    provider.loadTrack = vi.fn().mockRejectedValue(new Error("Caption track is empty."));
    provider.watchLiveTrack = vi.fn(() => () => undefined);
    const session = new SubtitleSession(createVideoAdapter(host, () => 0), provider);

    await session.start();

    expect(provider.watchLiveTrack).toHaveBeenCalledOnce();
    expect(session.getStatus()).toMatchObject({ state: "live", error: "Caption track is empty." });
    session.stop();
  });

  it("uses exact file cue boundaries, preserves the track on failure, and clears it on navigation", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    let time = 1.124;
    const provider = createSubtitleProvider([]);
    let navigate: (reason?: "captions") => void = () => undefined;
    provider.onTracksChanged = (listener) => {
      navigate = listener;
      return () => undefined;
    };
    const session = new SubtitleSession(createVideoAdapter(host, () => time), provider);
    await session.start();
    session.importFile("lesson.srt", "1\n00:00:01,125 --> 00:00:02,375\nFile cue");
    expect(session.getStatus()).toMatchObject({
      state: "file", filename: "lesson.srt", cueCount: 1,
    });
    const overlay = host.querySelector<HTMLElement>(".linguaplay-subtitle");
    animationFrame?.(0);
    expect(overlay?.hidden).toBe(true);
    time = 1.125;
    animationFrame?.(16);
    expect(overlay?.textContent).toBe("File cue");
    time = 2.375;
    animationFrame?.(32);
    expect(overlay?.hidden).toBe(true);
    expect(() => session.importFile("broken.vtt", "broken")).toThrow("Missing WEBVTT");
    time = 1.5;
    animationFrame?.(48);
    expect(overlay?.textContent).toBe("File cue");
    navigate("captions");
    expect(session.getStatus().state).toBe("file");
    expect(host.querySelector(".linguaplay-subtitle")).toBe(overlay);
    navigate();
    expect(host.querySelector(".linguaplay-subtitle")).toBeNull();
    session.stop();
  });

  it("imports a timed transcript and suppresses it during ads", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    let time = 1.5;
    let ad = false;
    const adapter = { ...createVideoAdapter(host, () => time), isAdPlaying: () => ad };
    const provider = createSubtitleProvider([]);
    provider.readOpenTrack = () => ({
      id: "transcript",
      source: "test-transcript",
      language: "und",
      cues: [
        { id: "a", start: 1, end: 2, original: "First" },
        { id: "b", start: 2, end: 4, original: "Second" },
      ],
    });
    const session = new SubtitleSession(adapter, provider);
    await session.start();

    session.importOpenTrack();
    expect(session.getStatus()).toMatchObject({
      state: "transcript", cueCount: 2, canImportTranscript: true,
    });
    animationFrame?.(0);
    const overlay = host.querySelector<HTMLElement>(".linguaplay-subtitle");
    expect(overlay?.textContent).toBe("First");
    time = 3;
    animationFrame?.(16);
    expect(overlay?.textContent).toBe("Second");
    ad = true;
    animationFrame?.(32);
    expect(overlay?.hidden).toBe(true);
    expect(() => session.importOpenTrack()).toThrow("Wait for the video to start");
    ad = false;
    provider.readOpenTrack = () => null;
    expect(() => session.importOpenTrack()).toThrow("Open the video's transcript");
    animationFrame?.(48);
    expect(overlay?.textContent).toBe("Second");
    session.stop();
  });

  it("adds translations at the original times and rejects updates for an old track", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    let time = 1.5;
    const session = new SubtitleSession(
      createVideoAdapter(host, () => time), createSubtitleProvider([]),
    );
    await session.start();
    const text = "1\n00:00:01,250 --> 00:00:02,750\nGuten Morgen!";
    session.importFile("lesson.srt", text);
    session.setSourceLanguage(session.getStatus().translationId!, "de");
    const { id, texts } = session.getTranslationTrack();
    expect(texts).toEqual(["Guten Morgen!"]);
    expect(() => session.applyTranslations(id, [])).toThrow("did not match");
    animationFrame?.(0);
    expect(host.querySelector(".linguaplay-subtitle__original")?.textContent).toBe("Guten Morgen!");
    session.applyTranslations(id, ["Good morning!"]);
    expect(session.getStatus()).toMatchObject({ state: "file", translatedCueCount: 1 });
    animationFrame?.(16);
    expect(host.querySelector(".linguaplay-subtitle__original")?.textContent).toBe("Guten Morgen!");
    expect(host.querySelector(".linguaplay-subtitle__translation")?.textContent).toBe("Good morning!");

    time = 2.75;
    animationFrame?.(32);
    expect(host.querySelector<HTMLElement>(".linguaplay-subtitle")?.hidden).toBe(true);
    session.importFile("lesson.srt", text);
    expect(() => session.applyTranslations(id, ["Old translation"])).toThrow("track changed");
    expect(session.getStatus().translatedCueCount).toBeUndefined();
    session.stop();
  });

  it("keeps timing and display mode while hiding, seeking, and importing a new track", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    let time = 1.5;
    let adPlaying = false;
    const adapter = {
      ...createVideoAdapter(host, () => time),
      isAdPlaying: () => adPlaying,
    };
    const session = new SubtitleSession(adapter, createSubtitleProvider([]));
    await session.start();
    session.importFile("lesson.srt", [
      "1\n00:00:01,000 --> 00:00:02,000\nHallo",
      "2\n00:00:03,000 --> 00:00:04,000\nTschüss",
    ].join("\n\n"));
    session.setSourceLanguage(session.getStatus().translationId!, "de");
    const overlay = host.querySelector<HTMLElement>(".linguaplay-subtitle")!;
    animationFrame?.(0);
    session.setDisplayMode("translation");
    expect(overlay.textContent).toBe("Hallo");
    session.applyTranslations(session.getTranslationTrack().id, ["Hello", "Goodbye"]);
    animationFrame?.(16);
    expect(overlay.textContent).toBe("Hello");

    session.setDisplayMode("hidden");
    expect(overlay.hidden).toBe(true);
    time = 3.5;
    animationFrame?.(32);
    expect(overlay.hidden).toBe(true);
    session.setDisplayMode("both");
    expect(overlay.textContent).toBe("TschüssGoodbye");

    adPlaying = true;
    animationFrame?.(48);
    session.setDisplayMode("original");
    expect(overlay.hidden).toBe(true);
    adPlaying = false;
    animationFrame?.(64);
    expect(overlay.textContent).toBe("Tschüss");

    session.importFile("next.srt", "1\n00:00:03,000 --> 00:00:04,000\nDanke");
    expect(session.getStatus()).toMatchObject({ displayMode: "original", filename: "next.srt" });
    animationFrame?.(80);
    expect(host.querySelector(".linguaplay-subtitle")?.textContent).toBe("Danke");
    session.stop();
  });

  it("keeps appearance changes when replacing a track and showing a hidden cue", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const session = new SubtitleSession(
      createVideoAdapter(host, () => 1.5), createSubtitleProvider([]),
    );
    await session.start();
    session.updateAppearance({ position: "top", fontSize: "large" });
    session.importFile("first.srt", "1\n00:00:01,000 --> 00:00:02,000\nHallo");
    animationFrame?.(0);
    expect(host.querySelector("#linguaplay-subtitle-overlay")?.getAttribute("data-position")).toBe("top");
    expect(host.querySelector(".linguaplay-subtitle")?.getAttribute("data-font-size")).toBe("large");

    session.setDisplayMode("hidden");
    session.updateAppearance({ background: "none" });
    session.importFile("second.srt", "1\n00:00:01,000 --> 00:00:02,000\nDanke");
    animationFrame?.(16);
    const overlay = host.querySelector<HTMLElement>(".linguaplay-subtitle");
    expect(overlay?.hidden).toBe(true);
    session.setDisplayMode("both");
    expect(overlay?.textContent).toBe("Danke");
    expect(overlay?.dataset).toMatchObject({ fontSize: "large", background: "none" });
    expect(session.getStatus().appearance).toEqual({
      position: "top", fontSize: "large", background: "none",
    });
    session.stop();
  });

  it("saves the selected word with its cue, translation, and video", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const lookup = vi.fn().mockResolvedValue({
      surface: "machst", lemma: "machen", part_of_speech: "VERB",
      morphology: {}, meanings: ["make"], meaning_source: "freedict",
    });
    const save = vi.fn().mockResolvedValue(undefined);
    const session = new SubtitleSession(
      createVideoAdapter(host, () => 4.5), createSubtitleProvider([]),
      undefined, document, window, lookup, save,
    );
    await session.start();
    const sentence = "Was machst du\nhier?";
    session.importFile("lesson.srt", `1\n00:00:04,250 --> 00:00:06,000\n${sentence}`);
    session.setSourceLanguage(session.getStatus().translationId!, "de");
    session.applyTranslations(session.getTranslationTrack().id, ["What are you doing here?"]);
    animationFrame?.(0);
    const word = Array.from(host.querySelectorAll<HTMLButtonElement>(".linguaplay-subtitle__word"))
      .find((button) => button.textContent === "machst");
    word?.click();
    await vi.waitFor(() => expect(host.textContent).toContain("Save word"));
    const saveButton = Array.from(host.querySelectorAll("button"))
      .find((button) => button.textContent === "Save word");
    saveButton?.click();
    await vi.waitFor(() => expect(host.textContent).toContain("Saved to vocabulary."));
    saveButton?.click();
    expect(save).toHaveBeenCalledExactlyOnceWith({
      surface: "machst", lemma: "machen", meanings: ["make"], meaning_source: "freedict",
      sentence, translation: "What are you doing here?", platform: "Test",
      media_id: null, video_title: "Test", video_url: "https://example.test",
      timestamp_ms: 4250, word_start: 4,
    });
    session.stop();
    host.remove();
  });

  it("adds a German line to an English transcript while preserving the original timing", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    vi.stubGlobal("chrome", { i18n: { detectLanguage: vi.fn().mockResolvedValue({
      isReliable: true, languages: [{ language: "en", percentage: 100 }],
    }) } });
    const source = "When you know the right words, you feel more confident.";
    const provider = createSubtitleProvider([]);
    provider.readOpenTrack = () => ({ id: "transcript", language: "und", source: "transcript", cues: [
      { id: "cue", start: 1, end: 4, original: source },
    ] });
    const session = new SubtitleSession(createVideoAdapter(host, () => 2), provider);
    session.importOpenTrack();
    await session.inferSourceLanguage();
    const translation = session.getTranslationTrack();
    expect(translation).toMatchObject({ source: "en", texts: [source] });
    session.applyTranslations(translation.id, ["Mit den richtigen Worten fühlt man sich sicherer."]);
    animationFrame?.(0);
    expect(host.querySelector(".linguaplay-subtitle__original[lang=en]")?.textContent).toBe(source);
    expect(host.querySelector(".linguaplay-subtitle__translation[lang=de]")?.textContent).toContain("sicherer");
    expect(session.getTimedCues()[0]).toMatchObject({ start: 1, end: 4 });

    session.setSourceLanguage(translation.id, "de");
    expect(session.getStatus().translatedCueCount).toBeUndefined();
    expect(() => session.applyTranslations(translation.id, ["stale"])).toThrow("track changed");
    session.stop();
  });

  it.each(["", '{"events":[]}'])(
    "renders the player's current cue when the full track response is %j",
    async (body) => {
      const host = document.createElement("div");
      host.id = "movie_player";
      host.innerHTML = `
        <video class="html5-main-video"></video>
        <button class="ytp-subtitles-button" aria-pressed="true"></button>
        <div class="ytp-caption-window-container">
          <div class="caption-window">
            <div class="caption-visual-line"><span class="ytp-caption-segment">Live line</span></div>
          </div>
        </div>`;
      document.body.append(host);
      const provider = new YouTubeSubtitleProvider({
        requestTracks: async () => [{
          id: ".en", language: "en", label: "English",
          baseUrl: "https://www.youtube.com/api/timedtext?v=test",
          isDefault: true, isAutoGenerated: false, isTranslatable: true,
        }],
      }, async () => new Response(body));
      const session = new SubtitleSession(createVideoAdapter(host, () => 1), provider);

      await session.start();
      expect(session.getStatus()).toMatchObject({ state: "live" });
      expect(session.getStatus().cueCount).toBeUndefined();
      const overlay = host.querySelector<HTMLElement>(".linguaplay-subtitle");
      expect(overlay?.textContent).toBe("Live line");
      expect(overlay?.hidden).toBe(false);

      const caption = host.querySelector(".ytp-caption-segment")!;
      session.setDisplayMode("hidden");
      expect(overlay?.hidden).toBe(true);
      caption.textContent = "A different line after seeking";
      await Promise.resolve();
      expect(overlay?.hidden).toBe(true);
      session.setDisplayMode("translation");
      expect(overlay?.textContent).toBe("A different line after seeking");

      host.querySelector(".ytp-subtitles-button")?.setAttribute("aria-pressed", "false");
      await Promise.resolve();
      expect(overlay?.hidden).toBe(true);

      window.dispatchEvent(new Event("yt-navigate-finish"));
      expect(host.querySelector("#linguaplay-subtitle-overlay")).toBeNull();
      session.stop();
    },
  );
});

function createVideoAdapter(
  host: HTMLElement,
  currentTime: () => number,
): VideoAdapter {
  return {
    name: "TestVideoAdapter",
    detect: () => true,
    getVideo: () => null,
    getOverlayHost: () => host,
    getCurrentTime: currentTime,
    getDuration: () => 10,
    play: async () => undefined,
    pause: () => undefined,
    seek: () => undefined,
    seekTo: () => undefined,
    setPlaybackRate: () => undefined,
    getMediaInfo: () => ({
      platform: "Test",
      title: "Test",
      url: "https://example.test",
    }),
    getSnapshot: () => ({
      detected: true,
      currentTime: currentTime(),
      duration: 10,
      paused: false,
      playbackRate: 1,
    }),
  };
}

function createSubtitleProvider(tracks: SubtitleTrackInfo[]): SubtitleProvider {
  return {
    name: "TestSubtitleProvider",
    isAvailable: () => true,
    discoverTracks: vi.fn().mockResolvedValue(tracks),
    loadTrack: vi.fn().mockImplementation(async (track: SubtitleTrackInfo) => ({
      id: track.id,
      language: track.language,
      source: track.source,
      cues: [{ id: `${track.id}:1`, start: 1, end: 2, original: "Rendered cue" }],
    })),
  };
}

