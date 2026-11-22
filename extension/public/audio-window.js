// Each independently decodable window carries the media clock at its first sample.
class CaptionWindows extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(Math.ceil(sampleRate * 3.2));
    this.length = 0;
    this.peak = 0;
    this.quiet = 0;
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
  }

  process(inputs) {
    const channels = inputs[0];
    if (!this.clock?.playing || !channels?.length) return true;
    for (let i = 0; i < channels[0].length; i++) {
      if (!this.length) {
        const elapsed = currentTime + i / sampleRate - this.clock.audioTime;
        this.start = Math.max(0, this.clock.position + elapsed * this.clock.rate);
      }
      let sum = 0;
      for (const channel of channels) sum += channel[i];
      const sample = Math.min(1, Math.max(-1, sum / channels.length));
      this.peak = Math.max(this.peak, Math.abs(sample));
      this.quiet = Math.abs(sample) < 0.004 ? this.quiet + 1 : 0;
      this.buffer[this.length++] = Math.round(sample * 32767);
      if (this.length === this.buffer.length ||
          (this.length >= sampleRate * 1.2 && this.quiet >= sampleRate * 0.18 && this.peak > 0.01)) this.flush();
    }
    return true;
  }
}
registerProcessor("linguaplay-caption-windows", CaptionWindows);
