import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

type Captured = { samples: Int16Array; start: number; epoch: number; rate: number };
type Worklet = {
  port: { onmessage: (event: { data: object }) => void };
  process: (inputs: Float32Array[][]) => boolean;
};

function captureAt(rate: number) {
  const chunks: Captured[] = [];
  const scope = {
    sampleRate: 16000,
    currentTime: 0,
    AudioWorkletProcessor: class {
      port = { postMessage: (chunk: Captured) => chunks.push(chunk), onmessage: null };
    },
    registerProcessor: (_: string, Processor: new () => Worklet) => {
      worklet = new Processor();
    },
  };
  let worklet!: Worklet;
  runInNewContext(readFileSync(resolve("public/audio-window.js"), "utf8"), scope);
  worklet.port.onmessage({ data: { playing: true, epoch: 1, position: 15, rate, audioTime: 0 } });
  const play = (duration: number, loudness: number, oppositePhase = false) => {
    for (let block = 0; block < duration * 125; block++) {
      const left = Float32Array.from({ length: 128 }, (_, index) => index % 2 ? loudness : -loudness);
      const right = oppositePhase ? left.map(value => -value) : left;
      worklet.process([[left, right]]);
      scope.currentTime += 128 / scope.sampleRate;
    }
  };
  return { play, chunks };
}

it("keeps a quiet phrase in a stereo mix and flushes promptly at the next pause", () => {
  const { play, chunks } = captureAt(1.5);
  play(1.6, 0);
  play(0.32, 0.003, true);
  play(0.2, 0);
  expect(chunks).toHaveLength(1);
  expect(chunks[0].start).toBeCloseTo(15 + (1.6 - 0.24) * 1.5);
  expect(chunks[0].rate).toBe(1.5);
  expect(chunks[0].samples.length / 16000).toBeCloseTo(0.75, 1);
  expect(chunks[0].samples.some(sample => Math.abs(sample) > 90)).toBe(true);
});

it("bounds latency when loud background audio prevents a quiet pause", () => {
  const { play, chunks } = captureAt(1);
  play(3.2, 0.1);
  expect(chunks).toHaveLength(1);
  expect(chunks[0].samples.length / 16000).toBe(2.8);
});
