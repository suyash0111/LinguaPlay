import type { BackendClient } from "../api/BackendClient";
import type { TranscriptionResult } from "../shared/transcription";
import type { SubtitleTrack } from "../subtitles/models";
import type { PlayerFrame } from "./playerFrame";

interface AudioWindow {
  samples: Int16Array<ArrayBuffer>; sampleRate: number; peak: number; epoch: number; start: number; rate: number;
}
type Playback = { type: "playback"; playing: boolean; epoch: number; position: number; rate: number; measuredAt: number };

// A window revisited at a different playback rate can span several earlier windows.
class RecognizedRanges {
  private ranges: { start: number; end: number }[] = [];

  contains(start: number, end: number) {
    return this.ranges.some(range => range.start <= start && end <= range.end);
  }

  remember(start: number, end: number) {
    const next = [];
    for (const range of this.ranges) {
      if (end + 0.02 < range.start || range.end + 0.02 < start) next.push(range);
      else { start = Math.min(start, range.start); end = Math.max(end, range.end); }
    }
    next.push({ start, end });
    this.ranges = next.sort((a, b) => a.start - b.start);
  }
}

export function waveFile(samples: Int16Array<ArrayBuffer>, rate: number) {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const label = (offset: number, text: string) => new Uint8Array(header).set(new TextEncoder().encode(text), offset);
  label(0, "RIFF"); label(8, "WAVEfmt "); label(36, "data");
  view.setUint32(4, 36 + samples.byteLength, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, samples.byteLength, true);
  return new File([header, samples], "live-speech.wav", { type: "audio/wav" });
}

export function speechTrack(speech: TranscriptionResult, id: string, start: number, duration: number, rate: number): SubtitleTrack {
  const cues = speech.segments.flatMap((segment, index) => {
    const from = Math.max(0, segment.start);
    const to = Math.min(duration, segment.end);
    const original = segment.text.trim();
    if (!original || !(to > from)) return [];
    return [{ id: id + ":" + index, start: start + from * rate, end: start + to * rate, original }];
  });
  return { id, language: speech.language, source: "tab-audio", cues };
}

export async function listenToTab(target: PlayerFrame, key: string, backend: BackendClient,
    signal: AbortSignal, status: (text: string) => void): Promise<void> {
  let id: string;
  try {
    id = await chrome.tabCapture.getMediaStreamId({ targetTabId: target.tabId });
  } catch (error) {
    throw new Error("Click the LinguaPlay toolbar icon on the video tab, then start audio captions again. " +
      (error instanceof Error ? error.message : ""));
  }
  signal.throwIfAborted();
  const audio = { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id } } as MediaTrackConstraints;
  const stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
  let context: AudioContext | undefined;
  let port: chrome.runtime.Port | undefined;
  let job: AbortController | undefined;
  let closed = false;
  let playback: Playback | undefined;
  const pending: AudioWindow[] = [];
  const recognized = new RecognizedRanges();
  let skipped = 0;
  let lastAudio = 0;
  let watchdog: number | undefined;
  let pumpRunning = false;
  let stop!: (reason?: Error) => void;
  const done = new Promise<Error | undefined>(resolve => { stop = resolve; });
  let audioReleased = false;
  const releaseAudio = () => {
    if (audioReleased) return;
    audioReleased = true;
    for (const track of stream.getTracks()) track.stop();
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
  };
  const aborted = () => {
    job?.abort();
    releaseAudio();
    stop();
  };
  signal.addEventListener("abort", aborted, { once: true });

  async function processWindow(chunk: AudioWindow) {
    const duration = chunk.samples.length / chunk.sampleRate;
    const end = chunk.start + duration * chunk.rate;
    if (recognized.contains(chunk.start, end)) return;
    const controller = new AbortController();
    job = controller;
    const timeout = window.setTimeout(() => controller.abort(new Error("Local recognition took over a minute. Start captions again to resume.")), 60000);
    const current = () => !closed && !signal.aborted;
    try {
      status("Recognizing speech locally…");
      const speech = await backend.transcribeWindow(waveFile(chunk.samples, chunk.sampleRate), controller.signal);
      if (!current()) return;
      if (!speech) { status("Listening for speech…"); return; }
      const track = speechTrack(speech, crypto.randomUUID(), chunk.start, duration, chunk.rate);
      if (!track.cues.length) return;
      const publish = () => port?.postMessage({ type: "caption", epoch: chunk.epoch, track });
      publish();
      if (track.language === "de") {
        try {
          const translations = await backend.translateSubtitles("de", track.cues.map(c => c.original), controller.signal);
          if (!current()) return;
          track.cues.forEach((cue, i) => { cue.translation = translations[i]; });
          publish();
        } catch (error) {
          if (current()) status("Showing German. " + (error instanceof Error ? error.message : "English translation is unavailable."));
          return;
        }
      }
      recognized.remember(chunk.start, end);
      status(skipped ? "Captioning live. Skipped audio windows while catching up: " + skipped : "Captioning live.");
    } finally {
      window.clearTimeout(timeout);
      job = undefined;
    }
  }

  async function pump() {
    if (pumpRunning) return;
    pumpRunning = true;
    try {
      while (pending.length && !closed && !signal.aborted) {
        const chunk = pending.shift()!;
        await processWindow(chunk);
      }
    } catch (error) {
      stop(error instanceof Error ? error : new Error("Speech recognition stopped."));
    } finally { pumpRunning = false; }
  }

  try {
    signal.throwIfAborted();
    context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    source.connect(context.destination);
    await context.resume();
    await context.audioWorklet.addModule(chrome.runtime.getURL("audio-window.js"));
    signal.throwIfAborted();
    const node = new AudioWorkletNode(context, "linguaplay-caption-windows");
    source.connect(node);
    node.connect(context.destination);
    port = chrome.tabs.connect(target.tabId, { documentId: target.documentId, name: "linguaplay-audio-captions" });
    port.onDisconnect.addListener(() => stop(new Error("The video changed. Start audio captions on the current video.")));
    port.onMessage.addListener((state: Playback) => {
      if (state.type !== "playback") return;
      const changed = state.epoch !== playback?.epoch;
      playback = state;
      const now = performance.timeOrigin + performance.now();
      const elapsed = state.playing ? Math.max(0, (now - state.measuredAt) / 1000) : 0;
      node.port.postMessage({ ...state, position: state.position + elapsed * state.rate, audioTime: context!.currentTime });
      if (changed) {
        lastAudio = performance.now();
        status(state.playing ? "Listening for speech…" : "Waiting for playback.");
      }
    });
    node.port.onmessage = ({ data }: MessageEvent<AudioWindow>) => {
      if (closed || signal.aborted) return;
      lastAudio = performance.now();
      if (data.peak < 0.0001) {
        status("No audible tab audio. Check the volume. The player may restrict audio sharing.");
        return;
      }
      if (recognized.contains(data.start, data.start + data.samples.length / data.sampleRate * data.rate)) return;
      if (pending.length === 3) { pending.shift(); skipped++; }
      pending.push(data);
      void pump();
    };
    watchdog = window.setInterval(() => {
      if (playback?.playing && performance.now() - lastAudio > 9000) {
        status("No audio is reaching LinguaPlay. Check the tab volume or the player's sharing settings.");
      }
    }, 3000);
    node.onprocessorerror = () => stop(new Error("The audio processor stopped. Start audio captions again."));
    for (const track of stream.getAudioTracks()) {
      track.addEventListener("ended", () => stop(new Error("The browser ended audio sharing.")), { once: true });
    }
    port.postMessage({ type: "start", key });
    const failure = await done;
    if (failure) throw failure;
  } finally {
    closed = true;
    window.clearInterval(watchdog);
    signal.removeEventListener("abort", aborted);
    pending.length = 0;
    job?.abort();
    port?.disconnect();
    releaseAudio();
  }
}
