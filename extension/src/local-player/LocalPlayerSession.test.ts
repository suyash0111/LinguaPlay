import { BackendClient } from "../api/BackendClient";
import { LocalPlayerSession } from "./LocalPlayerSession";

const firstTrack = "1\n00:00:01,000 --> 00:00:02,000\nHallo Welt!\n\n2\n00:00:03,500 --> 00:00:06,000\nWas machst du hier?";
const replacementTrack = "WEBVTT\n\n00:00:02.200 --> 00:00:03.100\nNeuer Untertitel";
let animationFrame: FrameRequestCallback | undefined;
const revoke = vi.fn();

beforeEach(() => {
  animationFrame = undefined;
  revoke.mockClear();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = vi.fn(() => "blob:https://example.test/fixture");
    static revokeObjectURL = revoke;
  });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => {
    animationFrame = frame;
    return 1;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("uses timed subtitles, playback and translation, and saves local context without a URL", async () => {
  const backend = new BackendClient();
  const lookup = vi.spyOn(backend, "lookupGerman").mockResolvedValue({
    surface: "machst", lemma: "machen", part_of_speech: "VERB",
    morphology: {}, meanings: ["make"], meaning_source: "freedict",
  });
  const save = vi.spyOn(backend, "saveVocabulary").mockResolvedValue(undefined);
  vi.spyOn(backend, "translateSubtitles").mockResolvedValue(["Hello world!", "What are you doing here?"]);
  const saved = vi.fn();
  const { player, video, host } = openPlayer(backend, saved);
  expect(player.adapter.detect()).toBe(true);
  await player.importSubtitles(subtitle("lesson.srt", firstTrack));
  player.subtitles.setSourceLanguage(player.subtitles.getStatus().translationId!, "de");
  expect(player.subtitles.getTimedCues().map((cue) => cue.start)).toEqual([1, 3.5]);
  expect(player.subtitles.controlLearning({ command: "jumpToCue", direction: "next" })).toBe(true);
  expect(video.currentTime).toBe(1);
  animationFrame?.(0);
  expect(player.subtitles.controlLearning({ command: "toggleLoop" })).toBe(true);
  expect(player.subtitles.getStatus().learning.loop).toBe(true);
  await player.translateSubtitles();
  expect(player.subtitles.controlLearning({ command: "jumpToCue", direction: "next" })).toBe(true);
  expect(video.currentTime).toBe(3.5);
  animationFrame?.(16);
  expect(host.querySelector(".linguaplay-subtitle__translation")?.textContent).toBe("What are you doing here?");
  findButton(host, "machst")?.click();
  await vi.waitFor(() => expect(host.textContent).toContain("Save word"));
  findButton(host, "Save word")?.click();
  await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(lookup).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    media_id: "local:sample", video_title: "lesson.webm", video_url: null,
    timestamp_ms: 3500, surface: "machst", translation: "What are you doing here?",
  }));
  player.close();
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:https://example.test/fixture");
  expect(host.querySelector("#linguaplay-subtitle-overlay")).toBeNull();
  expect(video.hasAttribute("src")).toBe(false);
});

it("preserves a valid track on a bad import and discards stale imports and translations", async () => {
  const backend = new BackendClient();
  let finishTranslation!: (text: string[]) => void;
  vi.spyOn(backend, "translateSubtitles").mockImplementation(() => new Promise((resolve) => {
    finishTranslation = resolve;
  }));
  const { player } = openPlayer(backend);
  await player.importSubtitles(subtitle("lesson.srt", firstTrack));
  player.subtitles.setSourceLanguage(player.subtitles.getStatus().translationId!, "de");
  await expect(player.importSubtitles(subtitle("broken.vtt", "Bad header"))).rejects.toThrow("Missing WEBVTT");
  expect(player.subtitles.getTimedCues()).toHaveLength(2);

  const translating = player.translateSubtitles();
  await player.importSubtitles(subtitle("next.vtt", replacementTrack));
  finishTranslation(["Old first translation", "Old second translation"]);
  await expect(translating).rejects.toThrow("The subtitle track changed");
  expect(player.subtitles.getTimedCues()[0]).toMatchObject({ start: 2.2, end: 3.1, original: "Neuer Untertitel" });

  let finishImport!: (text: string) => void;
  const pending = Object.assign(new File(["pending"], "old.srt"), {
    text: () => new Promise<string>((resolve) => { finishImport = resolve; }),
  });
  const importing = player.importSubtitles(pending);
  player.close();
  finishImport(firstTrack);
  await importing;
  expect(player.subtitles.getTimedCues()).toHaveLength(0);
  const newPlayer = openPlayer(backend).player;
  expect(newPlayer.subtitles.getStatus().cueCount).toBeUndefined();
  newPlayer.close();
});

it("uses a local file job to load timed German cues for bilingual learning", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const backend = new BackendClient();
  const start = vi.spyOn(backend, "startTranscription").mockResolvedValue({
    id: "speech-test", status: "queued", track: null, error: null,
  });
  vi.spyOn(backend, "readTranscription").mockResolvedValue({
    id: "speech-test", status: "complete", error: null,
    track: { language: "de", segments: [
      { start: 1.25, end: 2.75, text: " Guten Morgen! " },
      { start: 3, end: 2, text: "invalid" },
    ] },
  });
  const { player, video } = openPlayer(backend);
  const progress = vi.fn();
  const generation = player.generateSubtitles(progress);
  await vi.advanceTimersByTimeAsync(700);
  await expect(generation).resolves.toBe(true);
  expect(start.mock.calls[0][0]).toMatchObject({ name: "lesson.webm" });
  expect(progress).toHaveBeenCalledWith("queued");
  expect(player.subtitles.getStatus()).toMatchObject({ state: "generated", cueCount: 1, translationSource: "de" });
  expect(player.subtitles.getTranslationTrack().texts).toEqual(["Guten Morgen!"]);
  expect(player.subtitles.controlLearning({ command: "jumpToCue", direction: "next" })).toBe(true);
  expect(video.currentTime).toBe(1.25);
  player.close();
});

it("cancels the job and keeps a manually imported track", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const backend = new BackendClient();
  vi.spyOn(backend, "startTranscription").mockResolvedValue({
    id: "cancel-test", status: "transcribing", track: null, error: null,
  });
  const cancel = vi.spyOn(backend, "cancelTranscription").mockResolvedValue(undefined);
  const read = vi.spyOn(backend, "readTranscription");
  const { player } = openPlayer(backend);
  const generation = player.generateSubtitles(vi.fn());
  await vi.advanceTimersByTimeAsync(0);
  await player.importSubtitles(subtitle("manual.vtt", replacementTrack));
  await vi.advanceTimersByTimeAsync(700);
  await expect(generation).resolves.toBe(false);
  expect(cancel).toHaveBeenCalledExactlyOnceWith("cancel-test");
  expect(read).not.toHaveBeenCalled();
  expect(player.subtitles.getStatus().filename).toBe("manual.vtt");
  player.close();
});

function findButton(host: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(host.querySelectorAll("button")).find((button) => button.textContent === text);
}

function subtitle(name: string, text: string): File {
  return Object.assign(new File([text], name), { text: async () => text });
}

function openPlayer(backend: BackendClient, onSaved: () => void = () => undefined) {
  const host = document.createElement("div");
  const video = document.createElement("video");
  Object.defineProperties(video, {
    duration: { value: 12 }, readyState: { value: HTMLMediaElement.HAVE_METADATA },
  });
  host.append(video);
  document.body.append(host);
  const media = { file: new File(["local video"], "lesson.webm"), id: "local:sample" };
  return { host, video, player: new LocalPlayerSession(video, media, backend, onSaved) };
}
