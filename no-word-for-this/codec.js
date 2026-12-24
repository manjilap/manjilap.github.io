// The sound decoder (SpectroStream) for one 40 ms frame, written directly in WebGPU. Sums are in float32: half precision overflows on loud music.
// Layers that look back in time read a ring of recent frames, so nothing is shuffled along between frames.
import { Net } from './gpu.js';
const ELU = 'fn elu(v: vec4<f32>) -> vec4<f32> { return select(exp(min(v, vec4<f32>(0))) - 1.0, v, v > vec4<f32>(0)); }\n';
export class Codec extends Net {
  static async load(dev, url, { B = 1, progress } = {}) { const c = new Codec(dev, B); await c.weights(url, 'codec', progress); c.build(); return c; }
  // Ring big enough for `ctx` old frames plus T new ones, a whole number of T so a frame never wraps.
  ring(T, F, C, ctx) { const R = (Math.ceil(ctx / T) + 1) * T, b = this.buf(this.B * R * F * C * 4); this.rings.push(b); return { b, R, F, C, T }; }
  // y = conv(x) + bias (+ shortcut), optionally elu, to a ring and/or a plain buffer. Covers strided transposed convolution too.
  conv(name, x, { s = [1, 1], off = 0, half = x.C, ring, raw, short }) {
    const { W, B } = this, [, , kh, kw, , co] = this.idx[name + '__kernel'], ci = half, [sh, sw] = s, T = x.T * sh, F = x.F * sw, O = Math.ceil(co / 4), I = ci / 4, up = name.includes('transpose');
    const ctx = up ? Math.floor((kh + sh - 2) / sh) + 1 : kh - 1, amt = kw + sw - 2, lo = !up ? kw >> 1 : sw > kw - 1 ? kw - 1 : Math.ceil(amt / 2), shift = up ? ctx * sh - (kh - 1) : 0;
    const sc = short && this.idx[short.w + '__kernel'];
    this.add(`enable f16;\n${ELU}
@group(0) @binding(0) var<storage,read> W: array<mat4x4<f16>>; @group(0) @binding(1) var<storage,read> x: array<vec4<f32>>; @group(0) @binding(2) var<storage,read> b: array<vec4<f16>>; @group(0) @binding(3) var<uniform> u: vec4<u32>;
${ring ? '@group(0) @binding(4) var<storage,read_write> ring: array<vec4<f32>>;' : ''} ${raw ? '@group(0) @binding(5) var<storage,read_write> raw: array<vec4<f32>>;' : ''}
${short ? '@group(0) @binding(6) var<storage,read> sx: array<vec4<f32>>;' : ''} ${sc ? '@group(0) @binding(7) var<storage,read> sW: array<mat4x4<f16>>; @group(0) @binding(8) var<storage,read> sb: array<vec4<f16>>;' : ''}
@compute @workgroup_size(${Math.min(O, 64)}) fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  let o = g.x; let f = g.y; let t = g.z % ${T}u; let n = g.z / ${T}u; if (o >= ${O}u) { return; }
  let base = (u.x * ${x.T}u) % ${x.R}u + ${x.R - ctx}u; var a = vec4<f32>(b[o]); let top = t + ${shift}u;
  for (var i = (${sh}u - top % ${sh}u) % ${sh}u; i < ${kh}u; i += ${sh}u) { let row = ((base + (top + i) / ${sh}u) % ${x.R}u + n * ${x.R}u) * ${x.F}u;
    for (var j = (${lo + sw * 8}u - f) % ${sw}u; j < ${kw}u; j += ${sw}u) { let q = f + j; if (q < ${lo}u) { continue; } let c = (q - ${lo}u) / ${sw}u; if (c >= ${x.F}u) { break; }
      let p = (row + c) * ${x.C / 4}u + ${off / 4}u; let k = ((o * ${kh}u + i) * ${kw}u + j) * ${I}u; for (var m = 0u; m < ${I}u; m++) { a += mat4x4<f32>(W[k + m]) * x[p + m]; } } }
  ${short ? `let sp = ((n * ${short.x.T}u + t / ${short.s[0]}u) * ${short.x.F}u + f / ${short.s[1]}u) * ${short.x.C / 4}u + ${short.off / 4}u;` : ''}
  ${sc ? `a += vec4<f32>(sb[o]); for (var m = 0u; m < ${sc[4] / 4}u; m++) { a += mat4x4<f32>(sW[o * ${sc[4] / 4}u + m]) * sx[sp + m]; }` : short ? 'a += sx[sp + o];' : ''}
  ${raw ? `raw[((n * ${T}u + t) * ${F}u + f) * ${O}u + o] = a;` : ''} ${ring ? `ring[((n * ${ring.R}u + (u.x * ${T}u) % ${ring.R}u + t) * ${F}u + f) * ${O}u + o] = ${ring.plain ? 'a' : 'elu(a)'};` : ''}
}`.replace(/\((\d+)u - f\) % (\d+)u/, (_, a, m) => `(${Math.ceil(F / m) * m + lo}u - f) % ${m}u`), { 0: W[name + '__kernel'], 1: x.b, 2: W[name + '__bias'], 3: this.step, ...(ring && { 4: ring.b }), ...(raw && { 5: raw.b }), ...(short && { 6: short.x.b }), ...(sc && { 7: W[short.w + '__kernel'], 8: W[short.w + '__bias'] }) }, Math.ceil(O / 64), F, T * B);
  }
  // activation, conv up (or same size), activation, conv, plus the shortcut -> { raw, ring }
  unit(p, x, s, off, half, ctxNext, last) {
    const [sh, sw] = s || [1, 1], first = p + (s ? `__conv2dtranspose_${Math.max(3, 2 * sh)}x${Math.max(3, 2 * sw)}` : '__conv2d_3x3_a') + '__conv', C = this.idx[first + '__kernel'][5], T = x.ring.T * sh, F = x.ring.F * sw;
    const mid = this.ring(T, F, C, 2), out = { ring: this.ring(T, F, C, ctxNext), raw: last ? null : { b: this.buf(this.B * T * F * C * 4), T, F, C } }, w = p + '__shortcut_layer__conv1x1__conv';
    this.conv(first, x.ring, { s: [sh, sw], off, half, ring: mid }); this.conv(p + '__conv2d_3x3__conv', mid, { ring: out.ring, raw: out.raw, short: { x: x.raw, s: [sh, sw], off, w: this.idx[w + '__kernel'] ? w : null } }); return out;
  }
  build() {
    const { W, B } = this; this.rings = []; this.step = this.buf(16, GPUBufferUsage.UNIFORM); this.tokens = this.buf(B * 48);
    const e = { b: this.buf(B * 1024), T: 1, F: 1, C: 256, R: 1 }, h = { b: this.buf(B * 10240), T: 1, F: 1, C: 2560, R: 1 };
    this.add(`enable f16; @group(0) @binding(0) var<storage,read> Q: array<vec4<f16>>; @group(0) @binding(1) var<storage,read> t: array<u32>; @group(0) @binding(2) var<storage,read_write> e: array<vec4<f32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3<u32>) { var a = vec4<f32>(0); for (var q = 0u; q < 12u; q++) { a += vec4<f32>(Q[(q * 1024u + (t[g.y * 12u + q] - 6u) % 1024u) * 64u + g.x]); } e[g.y * 64u + g.x] = a; }`, { 0: W.quant, 1: this.tokens, 2: e.b }, 1);
    this.conv('input_layer__shortcut_layer__conv1x1_b1__conv', e, { ring: { ...h } });
    const flat = { b: this.buf(B * 10240), T: 1, F: 1, C: 2560 }, r0 = this.ring(1, 5, 512, 2);
    this.conv('input_layer__conv1x1_first__conv', e, { ring: null, raw: flat });
    this.conv('input_layer__shortcut_layer__conv1x1_b2__conv', h, { raw: { ...flat, b: this.x0 = this.buf(B * 10240) }, ring: { b: r0.b, R: r0.R, F: 1, C: 2560 }, short: { x: flat, s: [1, 1], off: 0, w: null } });
    let x = this.unit('input_layers_residual_unit', { raw: { b: this.x0, T: 1, F: 5, C: 512 }, ring: r0 }, null, 0, 512, 3); x = this.unit('decoder_0', x, [2, 1], 0, 512, 3); const S = [[2, 2], [1, 2], [1, 2], [1, 3], [1, 2], [1, 2]], sides = [];
    for (const g of [0, 1]) { let y = x; for (let i = 1; i < 7; i++) y = this.unit(`decoder_${i}`, y, S[i - 1], i === 1 ? g * 512 : 0, i === 1 ? 512 : y.ring.C, i === 6 ? 6 : 3, i === 6); const s = this.ring(4, 480, 4, 1); s.plain = true; this.conv('output_layer__base_conv_last__conv', y.ring, { ring: s }); sides.push(s); }
    const cos = this.buf(3840); this.dev.queue.writeBuffer(cos, 0, Float32Array.from({ length: 960 }, (_, i) => Math.cos(2 * Math.PI * i / 960))); this.audio = this.buf(B * 1920 * 8);
    // spectrum -> sound: inverse transform of this quarter-frame and the one before it, windowed and overlapped
    this.add(`enable f16; @group(0) @binding(0) var<storage,read> L: array<vec4<f32>>; @group(0) @binding(1) var<storage,read> R: array<vec4<f32>>; @group(0) @binding(2) var<storage,read> c: array<f32>; @group(0) @binding(3) var<uniform> u: vec4<u32>; @group(0) @binding(4) var<storage,read> w: array<vec4<f16>>; @group(0) @binding(5) var<storage,read_write> a: array<vec2<f32>>;
fn part(f: u32, n: u32) -> vec2<f32> { var s = vec2<f32>(0); var p = 0u; for (var k = 0u; k < 480u; k++) { let v = vec4<f32>(L[f * 480u + k].xy, R[f * 480u + k].xy); let m = select(2.0, 1.0, k == 0u); s += m * (v.xz * c[p] - v.yw * c[(p + 720u) % 960u] * f32(k > 0u)); p += n; if (p >= 960u) { p -= 960u; } } return s / 960.0 * f32(w[n / 4u][n % 4u]); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3<u32>) { let i = g.x; let f = i / 480u; let n = i % 480u; let z = g.y * 8u; let b = (u.x * 4u) % 8u; var s = vec2<f32>(0);
  if (u.x > 0u) { s = part(z + b + f, n); if (u.x > 1u || f > 0u) { s += part(z + (b + f + 7u) % 8u, n + 480u); } } a[g.y * 1920u + i] = clamp(s * 0.5, vec2<f32>(-1), vec2<f32>(1)); }`, { 0: sides[0].b, 1: sides[1].b, 2: cos, 3: this.step, 4: W.window, 5: this.audio }, 30);
  }
  reset() { this.t = 0; const q = this.dev.createCommandEncoder(); for (const r of this.rings) q.clearBuffer(r); this.dev.queue.submit([q.finish()]); }
  encode(enc) { this.dev.queue.writeBuffer(this.step, 0, new Uint32Array([this.t++, 0, 0, 0])); this.play(enc); }
}
