import type { BackendClient } from "../api/BackendClient";
import { listenToTab, speechTrack, waveFile } from "./audioCaptions";
import { AudioCaptionHistory } from "../subtitles/AudioCaptionHistory";

it("maps each segment to video time at capture speed and clips it to the captured range", () => {
  const track = speechTrack({ language: "de", segments: [
    { start: 0.25, end: 1, text: "Eins." }, { start: 2, end: 6, text: "Zwei." },
  ] }, "w", 30, 3.5, 2);
  expect(track.cues.map(c => [c.start, c.end])).toEqual([[30.5, 32], [34, 37]]);
  const history = new AudioCaptionHistory();
  history.add(track);
  history.add({ ...track, cues: track.cues.map(c => ({ ...c, translation: "EN " + c.original })) });
  history.add({ ...track, cues: track.cues.map(c => ({ ...c, id: "again" + c.id })) });
  expect(history.track().cues).toHaveLength(2);
  expect(history.clock.getCueAt(37)).toBeNull();
  expect(history.clock.getCueAt(34)?.translation).toBe("EN Zwei.");
  expect(history.clock.getCueAt(32)).toBeNull();
  expect(history.clock.getCueAt(30.5)?.translation).toBe("EN Eins.");
});

it("encodes each worklet window as independently decodable mono PCM", async () => {
  const file = waveFile(new Int16Array([12, -500]), 48000);
  const bytes = await new Promise<ArrayBuffer>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(file);
  });
  const view = new DataView(bytes);
  expect(view.getUint32(24, true)).toBe(48000);
  expect(view.getUint16(22, true)).toBe(1);
  expect(view.getUint32(40, true)).toBe(4);
  expect(view.getInt16(46, true)).toBe(-500);
});

it("recognizes the next clip while the first translation is pending", async () => {
  const capture = new AbortController();
  const receive = { addListener: vi.fn() };
  const publish = vi.fn();
  const port = { onMessage: receive, onDisconnect: { addListener: vi.fn() }, postMessage: publish, disconnect: vi.fn() };
  const worklet = { postMessage: vi.fn(), onmessage: vi.fn() };
  const track = { stop: vi.fn(), addEventListener: vi.fn() };
  const input = {
    getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track], getAudioTracks: () => [track] }),
  };
  const audioContext = {
    currentTime: 0, createMediaStreamSource: () => ({ connect: vi.fn() }),
    resume: vi.fn(), audioWorklet: { addModule: vi.fn() }, close: vi.fn().mockResolvedValue(undefined),
  };
  let finishTranslation!: (texts: string[]) => void;
  const pendingTranslation = new Promise<string[]>(resolve => { finishTranslation = resolve; });
  const backend = {
    warmSpeech: vi.fn().mockResolvedValue(undefined),
    transcribeWindow: vi.fn().mockResolvedValue({
      language: "en", segments: [{ start: 0, end: 0.5, text: "Hello" }],
    }),
    translateSubtitles: vi.fn().mockReturnValueOnce(pendingTranslation).mockResolvedValue(["Hallo"]),
  };
  const previous = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", { value: input, configurable: true });
  vi.stubGlobal("AudioContext", class { constructor() { return audioContext; } });
  vi.stubGlobal("AudioWorkletNode", class { port = worklet; connect() {} });
  vi.stubGlobal("chrome", {
    tabCapture: { getMediaStreamId: vi.fn().mockResolvedValue("audio") },
    runtime: { getURL: (path: string) => path },
    tabs: { connect: () => port },
  });
  const session = listenToTab({ tabId: 1, documentId: "video" }, "episode",
    backend as unknown as BackendClient, "en", capture.signal, () => undefined);
  try {
    await vi.waitFor(() => expect(publish).toHaveBeenCalledWith({ type: "start", key: "episode" }));
    receive.addListener.mock.calls[0][0]({ type: "playback", playing: true, epoch: 1, position: 0, rate: 1, measuredAt: performance.timeOrigin + performance.now() });
    const samples = new Int16Array(8000);
    worklet.onmessage({ data: { samples, sampleRate: 16000, peak: 0.2, epoch: 1, rate: 1, start: 1 } });
    await vi.waitFor(() => expect(backend.translateSubtitles).toHaveBeenCalledWith("en", ["Hello"], expect.any(AbortSignal)));
    worklet.onmessage({ data: { samples, sampleRate: 16000, peak: 0.2, epoch: 1, rate: 1, start: 2 } });
    await vi.waitFor(() => expect(backend.transcribeWindow).toHaveBeenCalledTimes(2));
    expect(backend.transcribeWindow).toHaveBeenLastCalledWith(expect.any(File), expect.any(AbortSignal), "en");
    expect(publish.mock.calls.filter(([message]) => message.type === "caption")).toHaveLength(2);
    finishTranslation(["Hallo"]);
    await vi.waitFor(() => expect(publish.mock.calls.filter(([message]) => message.type === "caption")).toHaveLength(4));
  } finally {
    finishTranslation(["Hallo"]);
    capture.abort();
    await session;
    vi.unstubAllGlobals();
    if (previous) Object.defineProperty(navigator, "mediaDevices", previous);
    else Reflect.deleteProperty(navigator, "mediaDevices");
  }
});
