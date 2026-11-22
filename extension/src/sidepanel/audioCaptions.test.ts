import { speechTrack, waveFile } from "./audioCaptions";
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
