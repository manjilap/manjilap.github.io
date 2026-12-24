// Magenta RealTime 2 small, one 40 ms frame, written directly in WebGPU. State is updated in place and never leaves the GPU.
import { Net } from './gpu.js';
const HEAD = 'enable f16;\n';
// y = x * W (+bias) (gelu). W is [out/4][in/4] 4x4 blocks. One invocation makes four outputs. Streams run side by side.
const MATVEC = (nin, nout, { bias = false, gelu = false } = {}) => HEAD + `
@group(0) @binding(0) var<storage,read> W: array<mat4x4<f16>>;
@group(0) @binding(1) var<storage,read> x: array<vec4<f16>>;
@group(0) @binding(2) var<storage,read_write> y: array<vec4<f16>>;
${bias ? '@group(0) @binding(3) var<storage,read> b: array<vec4<f16>>;' : ''}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  let o = g.x; if (o >= ${nout / 4}u) { return; } let r = o * ${nin / 4}u; let s = g.y * ${nin / 4}u; var a = vec4<f32>(0);
  for (var i = 0u; i < ${nin / 4}u; i += 4u) { a += vec4<f32>(W[r+i]*x[s+i]) + vec4<f32>(W[r+i+1u]*x[s+i+1u]) + vec4<f32>(W[r+i+2u]*x[s+i+2u]) + vec4<f32>(W[r+i+3u]*x[s+i+3u]); }
  ${bias ? 'a += vec4<f32>(b[o]);' : ''}
  ${gelu ? 'a = 0.5 * a * (1.0 + tanh(clamp(0.7978845608 * (a + 0.044715 * a * a * a), vec4<f32>(-20), vec4<f32>(20))));' : ''}
  y[g.y * ${nout / 4}u + o] = vec4<f16>(a);
}`;
// Close one block and open the next: x += rms(add)*post (+steer); h = rms(x)*pre, or the final layer norm.
const NORM = (n, { add = true, steer = false, final = false, first = false } = {}) => HEAD + `
@group(0) @binding(0) var<storage,read_write> x: array<vec4<f16>>;
@group(0) @binding(1) var<storage,read_write> h: array<vec4<f16>>;
@group(0) @binding(2) var<storage,read> pre: array<vec4<f16>>;
${add ? '@group(0) @binding(3) var<storage,read> d: array<vec4<f16>>;\n@group(0) @binding(4) var<storage,read> post: array<vec4<f16>>;' : ''}
${steer ? '@group(0) @binding(5) var<storage,read> steer: array<vec4<f16>>;\n@group(0) @binding(6) var<storage,read_write> reading: array<vec4<f16>>;' : ''}
${final ? '@group(0) @binding(5) var<storage,read> bias: array<vec4<f16>>;' : ''}
const N = ${n / 4}u; const K = ${n / 256}u; var<workgroup> p: array<vec2<f32>, 64>; var<workgroup> tot: vec2<f32>; var<private> v: array<vec4<f32>, K>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) l: u32, @builtin(workgroup_id) w: vec3<u32>) {
  let o = w.y * N; var s = vec2<f32>(0);
  ${add ? `for (var k = 0u; k < K; k++) { let e = vec4<f32>(d[o+k*64u+l]); s.x += dot(e, e); } p[l] = s; workgroupBarrier();
  if (l == 0u) { var t = 0.0; for (var i = 0u; i < 64u; i++) { t += p[i].x; } tot.x = inverseSqrt(t / ${n}.0 + 1e-6); } let ra = workgroupUniformLoad(&tot).x; s = vec2<f32>(0);` : ''}
  for (var k = 0u; k < K; k++) { let i = k*64u+l; var e = vec4<f32>(x[o+i]); ${add ? 'e += vec4<f32>(d[o+i]) * ra * vec4<f32>(post[i]);' : ''}
    ${steer ? 'reading[o+i] = vec4<f16>(e); e += vec4<f32>(steer[o+i]);' : ''} x[o+i] = vec4<f16>(e); v[k] = e; s.x += dot(e, e); s.y += e.x + e.y + e.z + e.w; }
  p[l] = s; workgroupBarrier();
  if (l == 0u) { var t = vec2<f32>(0); for (var i = 0u; i < 64u; i++) { t += p[i]; } let m = t.y / ${n}.0; tot = ${final ? `vec2<f32>(inverseSqrt(t.x / ${n}.0 - m * m + 1e-6), m)` : `vec2<f32>(inverseSqrt(t.x / ${n}.0 + 1e-6), 0.0)`}; }
  let r = workgroupUniformLoad(&tot);
  for (var k = 0u; k < K; k++) { let i = k*64u+l; h[o+i] = vec4<f16>((v[k] - r.y) * r.x * vec4<f32>(pre[i])${final ? ' + vec4<f32>(bias[i])' : ''}); }
}`;
// One head per workgroup. The current frame's key and value come from \`now\`; they are then filed in the ring at \`slot\`. Order in the ring does not matter: the model has no position code.
const ATTN = (heads, ring, { sink = true, cross = false, layer = 0 } = {}) => HEAD + `
struct P { slot: u32, count: u32 }; @group(0) @binding(0) var<uniform> u: P;
@group(0) @binding(1) var<storage,read> q: array<vec4<f16>>;
@group(0) @binding(2) var<storage,read_write> kv: array<vec4<f16>>;
@group(0) @binding(3) var<storage,read_write> y: array<vec4<f16>>;
@group(0) @binding(4) var<storage,read> scale: array<vec4<f16>>;
${sink ? '@group(0) @binding(5) var<storage,read> sink: array<vec4<f16>>;' : ''}
${cross ? '@group(0) @binding(6) var<storage,read> now: array<vec4<f16>>;' : ''}
const R = ${ring}u; const H = ${heads}u; var<workgroup> a: array<f32, 64>;
fn cur(w: vec3<u32>, part: u32, i: u32) -> vec4<f16> { return ${cross ? `now[(w.y * 12u + ${layer}u) * 512u + (part * H + w.x) * 32u + i]` : `q[w.y * H * 96u + ((1u + part) * H + w.x) * 32u + i]`}; }
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) l: u32, @builtin(workgroup_id) w: vec3<u32>) {
  let base = (w.y * H + w.x) * R * 64u; let qo = w.y * H * ${cross ? 32 : 96}u + w.x * 32u; var s = -1e30;
  if (l < u.count) { s = 0.0; for (var i = 0u; i < 32u; i++) { var k: vec4<f16>; if (l == u.slot) { k = cur(w, 0u, i); } else { k = kv[base + l * 64u + i]; } s += dot(vec4<f32>(q[qo+i]) * vec4<f32>(scale[i]), vec4<f32>(k)); } }
  ${sink ? 'if (l == 63u) { s = 0.0; for (var i = 0u; i < 32u; i++) { s += dot(vec4<f32>(q[qo+i]), vec4<f32>(sink[w.x * 64u + i])); } }' : ''}
  a[l] = s; workgroupBarrier();
  if (l == 0u) { var m = -1e30; for (var i = 0u; i < 64u; i++) { m = max(m, a[i]); } var t = 0.0; for (var i = 0u; i < 64u; i++) { a[i] = exp(max(a[i] - m, -80.0)) * select(0.0, 1.0, a[i] > -1e29); t += a[i]; } for (var i = 0u; i < 64u; i++) { a[i] /= t; } }
  workgroupBarrier();
  if (l < 32u) { let c = cur(w, 1u, l); var o = vec4<f32>(c) * a[u.slot]; for (var j = 0u; j < u.count; j++) { if (j != u.slot) { o += vec4<f32>(kv[base + j * 64u + 32u + l]) * a[j]; } }
    ${sink ? 'o += vec4<f32>(sink[w.x * 64u + 32u + l]) * a[63];' : ''} y[(w.y * H + w.x) * 32u + l] = vec4<f16>(o); }
  storageBarrier(); if (l < 32u) { kv[base + u.slot * 64u + l] = cur(w, 0u, l); kv[base + u.slot * 64u + 32u + l] = cur(w, 1u, l); }
}`;
const EMBED = HEAD + `
@group(0) @binding(0) var<storage,read> E: array<vec4<f16>>; @group(0) @binding(1) var<storage,read> t: array<u32>; @group(0) @binding(2) var<storage,read_write> x: array<vec4<f16>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3<u32>) { var a = vec4<f32>(0); for (var q = 0u; q < 12u; q++) { a += vec4<f32>(E[t[g.y * 12u + q] * 256u + g.x]); } x[g.y * 256u + g.x] = vec4<f16>(a / 12.0); }`;
// soft cap, top 40, noise, pick; then look the chosen token up for the next step
const SAMPLE = q => HEAD + `
@group(0) @binding(0) var<storage,read> L: array<vec4<f16>>; @group(0) @binding(1) var<storage,read> g: array<vec4<f32>>; @group(0) @binding(2) var<storage,read_write> t: array<u32>;
@group(0) @binding(3) var<storage,read> E: array<vec4<f16>>; @group(0) @binding(4) var<storage,read_write> x: array<vec4<f16>>; @group(0) @binding(5) var<uniform> temp: vec4<f32>;
var<workgroup> v: array<vec4<f32>, 256>; var<workgroup> best: array<vec2<f32>, 256>; var<workgroup> pick: u32;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) l: u32, @builtin(workgroup_id) w: vec3<u32>) {
  let e = tanh(vec4<f32>(L[w.y * 256u + l]) / 30.0) * 30.0; v[l] = e; workgroupBarrier();
  var above = vec4<u32>(0); for (var i = 0u; i < 256u; i++) { let o = v[i]; above += select(vec4<u32>(0), vec4<u32>(1), o.xxxx > e) + select(vec4<u32>(0), vec4<u32>(1), o.yyyy > e) + select(vec4<u32>(0), vec4<u32>(1), o.zzzz > e) + select(vec4<u32>(0), vec4<u32>(1), o.wwww > e); }
  let s = select(vec4<f32>(-1e9), e + g[${q}u * 256u + l] * temp.x, above < vec4<u32>(40)); var b = vec2<f32>(s.x, 0.0); for (var k = 1u; k < 4u; k++) { if (s[k] > b.x) { b = vec2<f32>(s[k], f32(k)); } }
  best[l] = vec2<f32>(b.x, f32(l * 4u) + b.y); workgroupBarrier();
  if (l == 0u) { var m = best[0]; for (var i = 1u; i < 256u; i++) { if (best[i].x > m.x) { m = best[i]; } } pick = u32(m.y) + ${6 + q * 1024}u; t[w.y * 12u + ${q}u] = pick; }
  let c = workgroupUniformLoad(&pick); if (l < 192u) { x[w.y * 192u + l] = E[c * 192u + l]; }
}`;

export class Model extends Net {
  static async load(dev, url, { B = 1, layer = 7, progress } = {}) { const m = new Model(dev, B); m.layer = layer; await m.weights(url, 'decoder', progress); m.build(); return m; }
  build() {
    const { W, B } = this, f = n => this.buf(B * n * 2), U = GPUBufferUsage.UNIFORM;
    const x = f(1024), h = f(1024), qkv = f(3072), y = f(1024), d = f(1024), wide = f(4096), now = f(24576), dx = f(768), dh = f(768), dq = f(2304), dy = f(768), dd = f(768), dw = f(3072), lg = f(1024);
    this.source = f(256); this.steer = f(1024); this.reading = f(1024); this.tokens = this.buf(B * 48); this.gumbel = this.buf(12 * 4096); this.temp = this.buf(16, U); this.step = this.buf(16, U); this.rings = [];
    const mv = (w, a, o, nin, nout, b, gelu) => this.add(MATVEC(nin, nout, { bias: !!b, gelu }), { 0: W[w], 1: a, 2: o, ...(b && { 3: W[b] }) }, Math.ceil(nout / 256)), ring = n => { const r = f(n); this.rings.push(r); return r; };
    this.add(EMBED, { 0: W.embed, 1: this.tokens, 2: x }, 4);
    this.add(HEAD + `@group(0) @binding(0) var<storage,read> W: array<mat4x4<f16>>; @group(0) @binding(1) var<storage,read> x: array<vec4<f16>>; @group(0) @binding(2) var<storage,read_write> y: array<vec4<f16>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3<u32>) { var a = vec4<f32>(0); for (var i = 0u; i < 64u; i++) { a += vec4<f32>(W[g.x * 64u + i] * x[g.y * 64u + i]); } y[g.y * 6144u + g.x] = vec4<f16>(a); }`, { 0: W.cross, 1: this.source, 2: now }, 96);
    let last = null;                                                                                                                // [output waiting to be added, its scale]
    const norm = (n, X, H, pre, opt = {}, more = {}) => this.add(NORM(n, { add: !!last, ...opt }), { 0: X, 1: H, 2: pre, ...(last && { 3: last[0], 4: last[1] }), ...more }, 1);
    for (let i = 0; i < 12; i++) {
      const s = `t${i}s`, c = `t${i}c`, w = `t${i}f`, st = i === this.layer + 1;
      norm(1024, x, h, W[s + '.pre'], { steer: st }, st ? { 5: this.steer, 6: this.reading } : {}); mv(s + '.qkv', h, qkv, 1024, 3072);
      this.add(ATTN(8, 42), { 0: this.step, 1: qkv, 2: ring(8 * 42 * 256), 3: y, 4: W[s + '.scale'], 5: W[s + '.sink'] }, 8); mv(s + '.out', y, d, 1024, 1024); last = [d, W[s + '.post']];
      norm(1024, x, h, W[c + '.pre']); mv(c + '.q', h, qkv, 1024, 1024);
      this.add(ATTN(8, 42, { cross: true, layer: i }), { 0: this.step, 1: qkv, 2: ring(8 * 42 * 256), 3: y, 4: W[c + '.scale'], 5: W[c + '.sink'], 6: now }, 8); mv(c + '.out', y, d, 1024, 1024); last = [d, W[c + '.post']];
      norm(1024, x, h, W[w + '.pre']); mv(w + '.w1', h, wide, 1024, 4096, w + '.b1', true); mv(w + '.w2', wide, d, 4096, 1024, w + '.b2'); last = [d, W[w + '.post']];
    }
    const one = this.buf(2048); this.dev.queue.writeBuffer(one, 0, new Uint16Array(1024).fill(0x3C00));
    this.add(NORM(1024, {}).replace(/h\[o\+i\] = .*?; }/, 'h[o+i] = vec4<f16>(v[k] * vec4<f32>(pre[i])); }'), { 0: x, 1: h, 2: one, 3: last[0], 4: last[1] }, 1); mv('adapter', h, dx, 1024, 768);
    const dr = [0, 1].map(() => f(6 * 12 * 256));
    for (let q = 0; q < 12; q++) {
      const at = this.buf(16, U); this.dev.queue.writeBuffer(at, 0, new Uint32Array([q, q + 1, 0, 0])); last = null;
      for (let i = 0; i < 2; i++) { const s = `d${i}s`, w = `d${i}f`;
        norm(768, dx, dh, W[s + '.pre']); mv(s + '.qkv', dh, dq, 768, 2304); this.add(ATTN(6, 12, { sink: false }), { 0: at, 1: dq, 2: dr[i], 3: dy, 4: W[s + '.scale'] }, 6); mv(s + '.out', dy, dd, 768, 768); last = [dd, W[s + '.post']];
        norm(768, dx, dh, W[w + '.pre']); mv(w + '.w1', dh, dw, 768, 3072, w + '.b1', true); mv(w + '.w2', dw, dd, 3072, 768, w + '.b2'); last = [dd, W[w + '.post']]; }
      norm(768, dx, dh, W['final.scale'], { final: true }, { 5: W['final.bias'] }); mv(`logits${q}.w`, dh, lg, 768, 1024, `logits${q}.b`); this.add(SAMPLE(q), { 0: lg, 1: this.gumbel, 2: this.tokens, 3: W.embed_depth, 4: dx, 5: this.temp }, 1);
    }
    this.dev.queue.writeBuffer(this.temp, 0, new Float32Array([1.1, 0, 0, 0])); this.reset();
  }
  reset() { this.t = 0; const q = this.dev.createCommandEncoder(); q.clearBuffer(this.tokens); this.dev.queue.submit([q.finish()]); }            // old ring contents are hidden by `count`
  // Adds one frame to an open command encoder. Write source, steer and gumbel first.
  encode(enc) { this.dev.queue.writeBuffer(this.step, 0, new Uint32Array([this.t % 42, Math.min(this.t + 1, 42), 0, 0])); this.t++; this.play(enc); }
}
