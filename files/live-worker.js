// The live instrument: the whole model runs in this tab. Four arrows can be mixed.
// Stream 0 is ink (pushed), stream 1 is pencil (never pushed); they share every random number.
import { Model } from './model.js';
import { get } from './gpu.js';
import { Codec } from './codec.js';
const LIMIT = 37;                                                  // ms per frame; 40 is real time, the rest is slack
const LEAD = 4, K = 4, C = { playing: false, made: 0, played: 0, run: 0 }, say = o => postMessage(JSON.stringify(o));
let mix = [0, 0, 0, 0], t = 0, dev, model, codec, A, base, src, unit2, rd, au, wake, dead = false;
const fromHalf = Float32Array.from({ length: 65536 }, (_, h) => { const e = h >> 10 & 31, f = h & 1023, v = e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -24 * f; return h & 32768 ? -v : v; });
const f = new Float32Array(1), u = new Uint32Array(f.buffer);
function toHalf(v) { f[0] = v; const s = u[0] >>> 16 & 0x8000, a = Math.abs(v); if (a < 2 ** -14) return s | Math.round(a * 2 ** 24); if (a >= 65504) return s | 0x7BFF; return s | (u[0] + 0x1000 - 0x38000000 >>> 13 & 0x7FFF); }
const noise = new Float32Array(12288), steer = new Uint16Array(2048), source = new Uint16Array(512), json = async p => (await get(p)).json(), bin = async p => (await get(p)).arrayBuffer();
async function load(url) {
  const ad = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!ad || !ad.features.has('shader-f16')) throw new Error('This browser cannot run the model live. Try a recent Chrome or Edge on a computer with a strong graphics chip.');
  dev = await ad.requestDevice({ requiredFeatures: ['shader-f16'] }); dev.lost.then(x => { dead = true; say({ error: 'The graphics chip stopped responding. Reload to start again.' }); }); dev.addEventListener('uncapturederror', e => { dead = true; say({ error: 'The model could not run on this graphics chip: ' + e.error.message.slice(0, 160) }); });
  let shown = -1; const done = [0, 0], all = [0, 0], prog = i => (d, n) => { done[i] = d; all[i] = n; const p = Math.floor((done[0] + done[1]) / (all[0] + all[1]) * 100); if (all[0] && all[1] && p !== shown) { shown = p; say({ note: `Downloading the model: ${p}% of ${Math.round((all[0] + all[1]) / 1e6)} MB` }); } };
  let z; [model, codec, z, src] = await Promise.all([Model.load(dev, url, { B: 2, progress: prog(0) }), Codec.load(dev, url, { B: 2, progress: prog(1) }), json('data.json'), bin('live.bin')]); A = new Float32Array(src, 0, 4096); src = new Uint16Array(src, 16384);
  base = z.base; unit2 = z.unit2; const U = GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST; rd = dev.createBuffer({ size: 4096, usage: U }); au = dev.createBuffer({ size: 30720, usage: U });
  say({ note: 'Warming up' }); for (let i = 0; i < 5; i++) await frame();
  const t0 = performance.now(); for (let i = 0; i < 20; i++) await frame(); const ms = (performance.now() - t0) / 20; restart();
  if (ms > LIMIT) throw new Error(`This computer needs ${Math.round(ms)} ms to make 40 ms of music, so it cannot play live without breaking up.`); say({ note: '' });
}
function restart() { t = 0; model.reset(); codec.reset(); }
async function frame() {
  const i = t++ % 144, q = dev.queue; for (let k = 0; k < 1024; k++) steer[k] = toHalf(A[k] * mix[0] + A[1024 + k] * mix[1] + A[2048 + k] * mix[2] + A[3072 + k] * mix[3]); source.set(src.subarray(i * 256, i * 256 + 256)); source.set(src.subarray(i * 256, i * 256 + 256), 256);
  for (let k = 0; k < 12288; k++) noise[k] = -Math.log(-Math.log(Math.random() * .9999998 + 1e-7));
  q.writeBuffer(model.steer, 0, steer); q.writeBuffer(model.source, 0, source); q.writeBuffer(model.gumbel, 0, noise);
  const e = dev.createCommandEncoder(); model.encode(e); e.copyBufferToBuffer(model.tokens, 0, codec.tokens, 0, 96); codec.encode(e); e.copyBufferToBuffer(model.reading, 0, rd, 0, 4096); e.copyBufferToBuffer(codec.audio, 0, au, 0, 30720); q.submit([e.finish()]);
  await Promise.all([rd.mapAsync(1), au.mapAsync(1)]); const h = new Uint16Array(rd.getMappedRange()), s = new Float32Array(au.getMappedRange()), out = new ArrayBuffer(16 + 8 * K + 15360), r = new Float32Array(out, 16, 2 * K), w = new Int16Array(out, 16 + 8 * K);
  for (let b = 0; b < 2; b++) for (let k = 0; k < K; k++) { let d = 0; for (let j = 0; j < 1024; j++) d += fromHalf[h[b * 1024 + j]] * A[k * 1024 + j]; r[b * K + k] = d / unit2 - base[k]; }
  for (let k = 0; k < 7680; k++) w[k] = s[k] * 32767; rd.unmap(); au.unmap(); return [i, out];
}
async function make() {
  while (!dead) {
    if (C.restart) { C.restart = false; restart(); say({ run: C.run }); }
    if (!C.playing || C.made - C.played >= LEAD) { await new Promise(r => { wake = r; }); continue; }
    const run = C.run, t0 = performance.now(), [i, out] = await frame(); if (run !== C.run) continue;
    new Float32Array(out, 0, 4).set([run, C.made++, i, performance.now() - t0]); postMessage(out, [out]);
  }
}
onmessage = async ({ data }) => {
  const d = JSON.parse(data);
  if ('load' in d) { try { await load(d.load); say({ open: 1 }); make(); } catch (e) { say({ error: e.message, failed: 1 }); } return; }
  if ('played' in d && d.run === C.run) C.played = d.played; if (d.mix) { mix = d.mix.map(v => Math.min(1, Math.max(0, +v || 0))); const s = mix.reduce((a, b) => a + b); if (s > 1.5) mix = mix.map(v => v * 1.5 / s); } if ('playing' in d) C.playing = d.playing;
  if (d.restart) { C.run++; C.made = C.played = 0; C.restart = true; } if (wake) { wake(); wake = null; }
};
