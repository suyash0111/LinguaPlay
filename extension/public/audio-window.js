// Each independently decodable window carries the media clock at its first sample.
class CaptionWindows extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(Math.ceil(sampleRate * 2.8));
    this.length = 0;
    this.peak = 0;
    this.quiet = 0;
    this.heardSound = false;
    this.clock = null;
    this.port.onmessage = ({ data }) => {
      if (this.clock && this.clock.epoch !== data.epoch) this.flush();
      this.clock = data;
    };
  }

  flush() {
    if (this.length >= sampleRate * 0.2) {
      const samples = this.buffer.slice(0, this.length);
      const { epoch, rate } = this.clock;
      this.port.postMessage({ samples, sampleRate, peak: this.peak, epoch, rate, start: this.start }, [samples.buffer]);
    }
    this.length = this.peak = this.quiet = 0;
    this.heardSound = false;
  }

  process(inputs) {
    const channels = inputs[0];
    if (!this.clock?.playing || !channels?.length) return true;
    const [left, right] = channels;
    let mixEnergy = 0;
    let leftEnergy = 0;
    let rightEnergy = 0;
    for (let i = 0; i < left.length; i++) {
      const sample = right ? (left[i] + right[i]) / 2 : left[i];
      mixEnergy += sample * sample;
      leftEnergy += left[i] * left[i];
      if (right) rightEnergy += right[i] * right[i];
    }
    // Keep dialogue that would cancel out when a stereo track is folded to mono.
    const channelEnergy = Math.max(leftEnergy, rightEnergy);
    const single = right && mixEnergy < channelEnergy * 0.1
      ? leftEnergy >= rightEnergy ? left : right
      : null;
    const audible = (single ? channelEnergy : mixEnergy) >= left.length * 0.002 ** 2;
    const preRoll = Math.ceil(sampleRate * 0.24);
    if (audible && !this.heardSound && this.length > preRoll) {
      const discard = this.length - preRoll;
      this.buffer.copyWithin(0, discard, this.length);
      this.start += discard / sampleRate * this.clock.rate;
      this.length = preRoll;
    }
    for (let i = 0; i < left.length; i++) {
      if (!this.length) {
        const elapsed = currentTime + i / sampleRate - this.clock.audioTime;
        this.start = Math.max(0, this.clock.position + elapsed * this.clock.rate);
      }
      const mono = single ? single[i] : right ? (left[i] + right[i]) / 2 : left[i];
      const sample = Math.min(1, Math.max(-1, mono));
      this.peak = Math.max(this.peak, Math.abs(sample));
      this.heardSound ||= audible;
      this.quiet = audible ? 0 : this.quiet + 1;
      this.buffer[this.length++] = Math.round(sample * 32767);
      if (this.length === this.buffer.length ||
          (this.heardSound && this.length >= sampleRate * 0.38 && this.quiet >= sampleRate * 0.19)) this.flush();
    }
    return true;
  }
}
registerProcessor("linguaplay-caption-windows", CaptionWindows);
