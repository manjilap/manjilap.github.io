import { COLORS } from './cloth.js';
// Four yarns hanging from the cloth. Pull one down and it stays where you leave it. The cut ends of the warp hang beside them.
export class Yarns {
  constructor(canvas, slots, onpull) {
    this.c = canvas; this.slots = slots; this.y = COLORS.map((c, i) => ({ c, v: 0, len: 0, vel: 0, x: 0, vx: 0, tip: 0, i })); this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; this.wind = 0;
    slots.forEach((s, i) => { const g = s.querySelector('.grip'); let from = null; g.onpointerdown = e => { g.setPointerCapture(e.pointerId); from = [e.clientY, this.y[i].v, e.clientX]; e.preventDefault(); this.y[i].held = true; }; g.onpointermove = e => { if (!from) return; const v = Math.max(0, Math.min(1, from[1] + (e.clientY - from[0]) / this.travel)); this.y[i].side = Math.max(-46, Math.min(46, e.clientX - from[2])); onpull(i, v); }; g.onpointerup = g.onpointercancel = () => { from = null; this.y[i].held = false; this.y[i].side = 0; }; });
    new ResizeObserver(() => { this.size(); this.wake(); }).observe(canvas); addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const b = this.c.getBoundingClientRect(); if (e.clientY < b.top - 80 || e.clientY > b.bottom) return; const w = e.clientX - (this.px ?? e.clientX); this.px = e.clientX; for (const y of this.y) { const d = Math.abs(this.root(y.i) - (e.clientX - b.left)); if (d < 90 && !y.held) y.vx += w * (1 - d / 90) * 9; } this.wake(); });
    this.size(); this.wake();
  }
  root(i) { const b = this.c.getBoundingClientRect(), s = this.slots[i].getBoundingClientRect(); return s.left - b.left + Math.min(s.width * .5, 96); }
  size() { const d = this.d = Math.min(devicePixelRatio || 1, 2); this.w = this.c.clientWidth; this.h = this.c.clientHeight; this.c.width = this.w * d; this.c.height = this.h * d; const room = this.h - 78; this.base = room * .30; this.travel = room * .62; this.roots = this.y.map((_, i) => this.root(i)); const ends = []; let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let x = 2; x < this.w; x += 3.4 + r() * 2.4) ends.push([x, 20 + r() * 26, (r() - .5) * 9, .55 + r() * .4]); this.ends = ends; }
  set(vs, heard) { let go = false; vs.forEach((v, i) => { if (this.y[i].v !== v) { this.y[i].v = v; go = true; } }); if (heard) this.heard = heard; if (go) this.wake(); }
  wake() { this.calm = 0; if (!this.run) { this.run = true; this.t = performance.now(); requestAnimationFrame(t => this.step(t)); } }
  step(t) {
    let left = Math.min(.1, (t - this.t) / 1000), move = 0; this.t = t; if (this.still) for (const y of this.y) { y.len = this.base + y.v * this.travel; y.vel = 0; y.x = 0; } else while (left > 0) { const dt = Math.min(.008, left); left -= dt; for (const y of this.y) { const want = this.base + y.v * this.travel; y.vel += ((want - y.len) * 210 - y.vel * 17) * dt; y.len += y.vel * dt; y.vx += (((y.side || 0) - y.x) * 34 - y.vx * 2.6) * dt; y.x += y.vx * dt; } }
    for (const y of this.y) move += Math.abs(y.vel) + Math.abs(y.vx) + (y.held ? 9 : 0); this.draw(); if (move > 1.2 || this.calm++ < 10) requestAnimationFrame(t => this.step(t)); else this.run = false;
  }
  draw() {
    const x = this.c.getContext('2d'), d = this.d; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, this.w, this.h); x.lineCap = 'round';
    for (const [a, l, b, o] of this.ends) { x.strokeStyle = `rgba(231,224,209,${o})`; x.lineWidth = 1.3; x.beginPath(); x.moveTo(a, -2); x.quadraticCurveTo(a + b * .1, l * .6, a + b, l); x.stroke(); }
    for (const y of this.y) {
      const X = this.roots[y.i], L = y.len, tx = X + y.x, n = Math.max(8, Math.ceil(L / 3.1)), P = u => [X + (tx - X) * u * u + Math.sin(u * 3.14) * y.vx * -.012, L * u];
      // two plies, twisted round each other
      const [r, g, b] = [1, 3, 5].map(i => parseInt(y.c.slice(i, i + 2), 16)), tone = (k, a = 1) => `rgba(${[r, g, b].map(v => Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))).join()},${a})`;
      x.strokeStyle = tone(.42); x.lineWidth = 10.5; x.beginPath(); for (let i = 0; i <= n; i++) x.lineTo(...P(i / n)); x.stroke(); for (let i = 0; i < n; i++) { const [a, c] = P((i + .5) / n); x.save(); x.translate(a, c - 1); x.rotate(-.62); x.fillStyle = tone(1); x.beginPath(); x.ellipse(0, 0, 5.4, 2.1, 0, 0, 7); x.fill(); x.fillStyle = tone(1.34, .75); x.beginPath(); x.ellipse(-1, -.7, 3.1, .7, 0, 0, 7); x.fill(); x.restore(); }
      // the tassel
      const lean = Math.atan2(tx - X, L * 1.2) + y.vx * -.0012; x.save(); x.translate(tx, L); x.rotate(-lean); for (let i = 0; i < 25; i++) { const k = (i % 13 - 6) / 6 + (i > 12 ? .06 : 0), back = i < 13; x.strokeStyle = tone(back ? .55 : i % 2 ? 1 : 1.2); x.lineWidth = back ? 2.6 : 1.9; x.beginPath(); x.moveTo(k * 5, 10); x.bezierCurveTo(k * 15, 20, k * 15 + y.vx * -.03, 38, k * 17 + y.vx * -.05, 60 + 5 * Math.sin(i * 2.4)); x.stroke(); }
      x.fillStyle = tone(.6); x.beginPath(); x.ellipse(0, 5, 10.5, 9.5, 0, 0, 7); x.fill(); x.fillStyle = tone(1.05); x.beginPath(); x.ellipse(-1, 4, 9, 8, 0, 0, 7); x.fill(); x.strokeStyle = tone(.62); x.lineWidth = 1; for (let i = -2; i < 3; i++) { x.beginPath(); x.moveTo(i * 3.4 - 2, -3); x.quadraticCurveTo(i * 3.8 + 2, 4, i * 3 + 1, 12); x.stroke(); } x.strokeStyle = '#efe9dc'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(-7.5, 15.5); x.quadraticCurveTo(0, 18.5, 7.5, 15.5); x.stroke(); x.restore();
      const s = this.slots[y.i].querySelector('.grip').style; s.transform = `translate(${tx - X}px,${L - 24}px)`;
    }
  }
}
