// Fetch, or fail with a sentence a visitor can act on.
export async function get(u) { let r; try { r = await fetch(u); } catch { r = null; } if (!r || !r.ok) throw new Error('The model could not be downloaded. Check your connection, then try again.'); return r; }
// The same, but keep a copy in the browser so the next visit does not download it again. If there is no room for a copy, carry on without one.
async function stored(u) { let c; try { c = await caches.open('nowf-model-1'); const hit = await c.match(u); if (hit) return hit; } catch { c = null; } const r = await get(u); if (c) c.put(u, r.clone()).catch(() => {}); return r; }
// Shared by model.js and codec.js: stream a weight file to the GPU piece by piece, and keep a list of prepared GPU jobs.
export class Net {
  constructor(dev, B) { Object.assign(this, { dev, B, W: {}, pipes: {}, jobs: [], t: 0 }); }
  async weights(url, name, progress = () => {}) {
    const idx = this.idx = await (await get(`${url}/${name}.json`)).json(), r = await stored(`${url}/${name}.bin`);
    for (const k in idx) this.W[k] = this.dev.createBuffer({ size: idx[k][1], usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const names = Object.keys(idx), total = names.reduce((s, k) => s + idx[k][1], 0), rd = r.body.getReader(); let i = 0, at = 0, done = 0, tmp = new Uint8Array(idx[names[0]][1]);
    for (;;) { const { value: c, done: end } = await rd.read(); if (end) break; let o = 0; done += c.length;
      while (o < c.length && i < names.length) { const n = Math.min(c.length - o, tmp.length - at); tmp.set(c.subarray(o, o + n), at); at += n; o += n; if (at === tmp.length) { this.dev.queue.writeBuffer(this.W[names[i]], 0, tmp); at = 0; if (++i < names.length) tmp = new Uint8Array(idx[names[i]][1]); } }
      progress(done, total); }
    if (i !== names.length) throw new Error('The download was cut short. Please try again.');
  }
  buf(bytes, extra = 0) { return this.dev.createBuffer({ size: Math.ceil(bytes / 16) * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extra }); }
  add(code, bufs, x, y = this.B, z = 1) {
    const pipe = this.pipes[code] ||= this.dev.createComputePipeline({ layout: 'auto', compute: { module: this.dev.createShaderModule({ code }), entryPoint: 'main' } });
    this.jobs.push([pipe, this.dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: Object.entries(bufs).map(([b, r]) => ({ binding: +b, resource: { buffer: r } })) }), x, y, z]);
  }
  play(enc) { const p = enc.beginComputePass(); let a; for (const [k, g, x, y, z] of this.jobs) { if (k !== a) p.setPipeline(a = k); p.setBindGroup(0, g); p.dispatchWorkgroups(x, y, z); } p.end(); }
}
