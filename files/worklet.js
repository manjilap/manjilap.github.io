// Plays frames in order. Both performances arrive together; `mix` slides between ink (0) and pencil (1).
class Player extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.at = 0; this.mix = 0; this.want = 0; this.gain = 0; this.on = false; this.gaps = 0; this.dry = true;
    this.port.onmessage = ({ data: d }) => {
      if (d.frame) this.q.push(d);
      if ('mix' in d) this.want = d.mix;
      if ('on' in d) this.on = d.on;
      if (d.clear) { this.q = []; this.at = 0; this.dry = true; }
    };
  }
  process(_, [out]) {
    const n = out[0].length;
    for (let i = 0; i < n; i++) {
      this.mix += (this.want - this.mix) * 0.002;               // ~10 ms slide, no click
      this.gain += ((this.on && this.q.length ? 1 : 0) - this.gain) * 0.004;
      const f = this.q[0];
      if (!this.on || !f) { if (this.on && !this.dry) { this.dry = true; this.port.postMessage({ gap: ++this.gaps }); } continue; }
      this.dry = false;
      if (this.at === 0) this.port.postMessage({ playing: f.n, run: f.run });
      for (let c = 0; c < 2; c++) {
        const k = this.at * 2 + c, a = f.frame[k], b = f.frame[3840 + k];
        out[c][i] = (a + (b - a) * this.mix) / 32768 * this.gain;
      }
      if (++this.at === 1920) { this.at = 0; this.q.shift(); this.port.postMessage({ played: f.n + 1, run: f.run }); }
    }
    return true;
  }
}
registerProcessor('player', Player);
