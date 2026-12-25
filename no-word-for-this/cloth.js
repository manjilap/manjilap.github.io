// The cloth. One column per 40 ms of music, one band per pass of the tune. Shape = the sound's eight pitch regions, mirrored about the middle;
// colour = how much of each instrument the model hears in the music so far, dithered so that 40% heard is 40% of the threads.
// It is drawn the way hand-woven Dhaka is made: a plain cotton ground, with coloured yarns laid in over it.
export const COLORS = ['#c4122f', '#ec9410', '#08805a', '#2a3fb8'], INK = '#17120f', GROUND = '#efe9dc';
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], R = 8, TOP = 5; export const ROWS = 2 * R + 1 + TOP, SUB = 3;      // 17 rows of sound under a border of 5: a line, the teeth, a gap. Three warp threads to a column.
const PLAIN = 0, BLACK = 1, BARE = 6;                                       // 2 to 5 are the four threads
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

const FS = `#version 300 es
precision highp float; precision highp int; uniform sampler2D C; uniform vec2 res,cell; uniform ivec2 size; uniform vec3 pal[6]; uniform vec4 edge; uniform float dpr; out vec4 O;
uint pcg(uint v){ v=v*747796405u+2891336453u; v=((v>>((v>>28u)+4u))^v)*277803737u; return (v>>22u)^v; }
float hash(vec2 p){ ivec2 i=ivec2(floor(p)); return float(pcg(uint(i.x+9000)+pcg(uint(i.y+9000))))/4294967295.; }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
int id(ivec2 t){ t=clamp(t,ivec2(0),size-1); return int(texelFetch(C,t,0).r*255.+.5); }
bool yarn(int k){ return k>0&&k<6; }
void main(){
  vec2 p=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y), q=p; q.y+=cell.y*(1.5*(noise(p/cell/vec2(34.,11.))-.5)+.35*(noise(p/cell/vec2(7.,2.))-.5)); q.x+=cell.x*.7*(noise(p/cell/vec2(5.,24.)+40.)-.5);
  vec2 g=q/cell; ivec2 t=ivec2(floor(g)); vec2 f=fract(g); int k=id(t); float sharp=smoothstep(1.2,3.6,cell.x), a=1.; vec3 c;
  float wp=sqrt(max(0.,1.-pow(2.*f.x-1.,2.))), yp=sqrt(max(0.,1.-pow(2.*f.y-1.,2.))); vec3 cotton=pal[0]*(1.+.07*(noise(vec2(g.x*.12,float(t.y)*3.7))-.5)+.05*(hash(vec2(t.x,7))-.5));
  if(k==6){ float n=sqrt(max(0.,1.-pow((f.x-.5)/.27,2.))); c=cotton*(.45+.55*n)*(.93+.07*sin(6.28*(p.y/(cell.x*1.5)+f.x))); a=mix(.42,smoothstep(0.,.35,n),sharp); }
  else if(yarn(k)){
    vec3 y=pal[k]; float s=.42+.66*yp; s*=.90+.12*sin(6.2832*(p.x/(cell.y*.85)+f.y*1.1)); if((t.x+2*t.y)%5==0) s*=mix(.74,1.,abs(2.*f.x-1.)); if(!yarn(id(t+ivec2(-1,0)))) s*=smoothstep(-.35,.55,f.x); if(!yarn(id(t+ivec2(1,0)))) s*=smoothstep(-.35,.55,1.-f.x);
    y*=.88+.26*noise(vec2(g.x*.09,float(t.y)*5.1)); y=mix(y,y*vec3(1.12,.98,.86),hash(vec2(3,t.y))*.7); float hi=smoothstep(.55,0.,abs(f.y-.33))*yp; c=y*mix(.90,s,sharp)+(vec3(.10,.095,.085)+y*.16)*hi*sharp*(.6+.7*noise(vec2(g.x*1.7,float(t.y)*2.)));
  } else {
    float s=((t.x+t.y)&1)==0?(.66+.38*wp)*(.90+.12*sin(3.1416*f.y)):(.64+.40*yp)*(.90+.12*sin(3.1416*f.x)); c=cotton*mix(.93,s,sharp); if(yarn(id(t+ivec2(0,-1)))) c*=mix(.70,1.,smoothstep(0.,.65,f.y)); if(yarn(id(t+ivec2(-1,0)))) c*=mix(.82,1.,smoothstep(0.,.5,f.x));
  }
  float fuzz=noise(p/dpr*vec2(.9,.7)); c*=.965+.07*fuzz;
  vec2 u=p/res.x; float w=noise(vec2(u.x*7.,u.y*2.2+3.))*2.-1., fold=sin(u.x*21.+w*2.6+u.y*3.); c*=1.+.055*fold+.035*w; c*=mix(1.05,.95,smoothstep(0.,1.,u.x*.5+p.y/res.y*.5));
  if(edge.z>0.&&p.x>edge.x&&p.x<edge.x+edge.w&&p.y>edge.y&&p.y<edge.y+edge.z){ c=pal[1]*1.5; a=1.; }
  O=vec4(clamp(c,0.,1.)*a,a);
}`;
class Loom {
  constructor(canvas) {
    this.c = canvas; const gl = this.gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true }); if (!gl) return;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }, P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, `#version 300 es
void main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }`)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P); this.u = n => gl.getUniformLocation(P, n); this.U = Object.fromEntries(['res', 'cell', 'size', 'edge', 'dpr'].map(n => [n, this.u(n)]));
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.uniform3fv(this.u('pal'), [GROUND, INK, ...COLORS].flatMap(rgb));
  }
  put(g) { const { gl } = this; this.g = g; if (gl) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, g.cols, g.rows, 0, gl.RED, gl.UNSIGNED_BYTE, g.data); }
  draw(cw, ch, dpr, edge = [0, 0, 0, 0]) { const { gl, c, g } = this; if (gl) { gl.viewport(0, 0, c.width, c.height); gl.uniform2f(this.U.res, c.width, c.height); gl.uniform2f(this.U.cell, cw, ch); gl.uniform2i(this.U.size, g.cols, g.rows); gl.uniform4f(this.U.edge, ...edge); gl.uniform1f(this.U.dpr, dpr); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
    const x = this.x ||= c.getContext('2d'), pal = [GROUND, INK, ...COLORS]; x.clearRect(0, 0, c.width, c.height); for (let j = 0; j < g.rows; j++) for (let i = 0, s = 0; i <= g.cols; i++) { const k = g.data[j * g.cols + s]; if (i < g.cols && g.data[j * g.cols + i] === k) continue; if (k < BARE) { x.fillStyle = pal[k]; x.fillRect(s * cw, j * ch, (i - s) * cw + .5, ch - (k ? .6 : 0)); } s = i; } if (edge[2]) { x.fillStyle = INK; x.fillRect(edge[0], edge[1], edge[3], edge[2]); } }
}
export const grid = (cols, rows, fill = PLAIN) => ({ cols, rows, data: new Uint8Array(cols * rows).fill(fill) });
// words or a drawing, turned into threads: paint(ctx) draws in CSS pixels on a sheet of cols x rows threads
export function lay(g, cw, ch, paint, value = BLACK, y0 = 0, rows = g.rows - y0) { const c = document.createElement('canvas'); c.width = g.cols; c.height = rows; const x = c.getContext('2d', { willReadFrequently: true }); x.scale(1 / cw, 1 / ch); paint(x); const d = x.getImageData(0, 0, g.cols, rows).data; for (let i = 0; i < g.cols * rows; i++) if (d[i * 4 + 3] > 120) g.data[y0 * g.cols + i] = value; }
let shared; export function patch(canvas, g, cw, ch) { const d = Math.min(devicePixelRatio || 1, 2), c = (shared ||= new Loom(document.createElement('canvas'))).c; c.width = canvas.width = Math.round(g.cols * cw * d); c.height = canvas.height = Math.round(g.rows * ch * d); shared.put(g); shared.draw(cw * d, ch * d, d); canvas.getContext('2d').drawImage(c, 0, 0); }

export class Cloth {
  constructor(canvas, loop, onsets, title) { this.c = canvas; this.loop = loop; this.on = onsets; this.title = title; this.bands = []; this.loom = new Loom(canvas); this.head = 0; new ResizeObserver(() => this.draw()).observe(canvas); }
  clear() { this.bands = [[]]; this.draw(); }
  // x: place in the loop, v: 8 levels 0..1, r: 4 readings; columns not yet played stay as bare warp
  add(x, v, r) { let b = this.bands.at(-1); if (!b || (x === 0 && b.some(Boolean))) { this.bands.push(b = []); if (this.bands.length > 40) this.bands.shift(); this.full = true; } b[x] = [v, r]; if (this.full) { this.full = false; this.lay(); } else this.col(this.g, x, this.bands.length - 1); this.at = x; if (!this.due) this.due = requestAnimationFrame(() => { this.due = 0; this.loom.put(this.g); this.paint(); }); }
  col(g, i, b) {
    const cell = this.bands[b]?.[i], y0 = this.head + (b - g.first) * ROWS; if (!cell || y0 < this.head || y0 + ROWS > g.rows) return; const [v, r] = cell, sum = Math.max(1, r.reduce((a, k) => a + Math.max(0, k), 0)), one = (row, s, k) => { g.data[(y0 + row) * g.cols + i * SUB + s] = k; }, put = (row, k) => { for (let s = 0; s < SUB; s++) one(row, s, k); };
    for (let q = 0; q < ROWS; q++) put(q, PLAIN); put(0, BLACK); for (let s = 0; s < SUB; s++) { const near = this.on.reduce((m, o) => Math.min(m, Math.abs(i * SUB + s - (o + 2) * SUB - 1)), 99); for (let q = 0; q < 4; q++) if (near < 10 - q * 3) one(1 + q, s, BLACK); }
    for (let j = 0; j <= R; j++) { const e = j === 0 ? v[0] : v[Math.min(R - 1, j - 1)]; if (e < .16 + .34 * BAYER[(j % 4) * 4 + i % 4] / 16) continue; let t = (BAYER[((j + b) % 4) * 4 + (i + 2 * b) % 4] + .5) / 16 * sum, k = BLACK; for (let q = 0; q < 4; q++) { t -= Math.max(0, r[q]); if (t < 0) { k = 2 + q; break; } } put(TOP + R - j, k); if (j) put(TOP + R + j, k); }
  }
  size() { const d = this.d = Math.min(devicePixelRatio || 1, 2), w = this.c.clientWidth, h = this.c.clientHeight; this.c.width = Math.round(w * d); this.c.height = Math.round(h * d); this.cw = w / this.loop / SUB; this.ch = Math.max(2, w / this.loop * .4); return w && h; }
  lay() {
    const rows = Math.max(1, Math.floor(this.c.clientHeight / this.ch)); let head = 0, g; const t = this.title;
    if (t) { const w = this.c.clientWidth, two = w < 700, fs = two ? w * .215 : Math.min(w * .105, this.c.clientHeight * .27), lines = two ? t.two : [t.one]; head = this.head = Math.ceil((fs * (1.06 * lines.length + .06) + t.above) / this.ch); g = grid(this.loop * SUB, rows, BARE); g.data.fill(PLAIN, 0, head * g.cols); lay(g, this.cw, this.ch, x => { x.font = `${fs}px Rozha, Georgia, serif`; x.textBaseline = 'alphabetic'; lines.forEach((l, i) => x.fillText(l, t.left(w), t.above + fs * (.80 + i * 1.02))); }, BLACK, 0, head); } else g = grid(this.loop * SUB, rows, BARE);
    const show = Math.max(1, Math.floor((rows - head) / ROWS)); g.first = Math.max(0, this.bands.length - show); g.show = show; this.g = g; for (let b = g.first; b < this.bands.length; b++) for (let i = 0; i < this.loop; i++) this.col(g, i, b);
    const end = head + Math.min(show, this.bands.length) * ROWS; if (this.bands.length >= show) for (let j = end; j < rows; j++) g.data.fill(j === end ? BLACK : PLAIN, j * g.cols, (j + 1) * g.cols);                                  // a hem
  }
  draw() { if (!this.size()) return; this.lay(); this.loom.put(this.g); this.paint(); }
  paint() { const { d, cw, ch, g, at } = this, live = this.live && at < this.loop - 1; this.loom.draw(cw * d, ch * d, d, live ? [(at + 1) * SUB * cw * d, (this.head + (this.bands.length - 1 - g.first) * ROWS) * ch * d, ROWS * ch * d, Math.max(2, d * 2)] : undefined); }
  // the whole cloth as an image, with its name on a woven label
  async image(word) {
    await document.fonts.load('64px Rozha', word || 'a'); const W = 2160, cw = W / this.loop / SUB, ch = W / this.loop * .4, B = this.bands.filter(b => b.some(Boolean)), keep = [this.bands, this.head], g = grid(this.loop * SUB, B.length * ROWS + 6), foot = 200; g.first = 0; this.bands = B; this.head = 0; for (let b = 0; b < B.length; b++) for (let i = 0; i < this.loop; i++) this.col(g, i, b); g.data.fill(BLACK, B.length * ROWS * g.cols, (B.length * ROWS + 1) * g.cols); [this.bands, this.head] = keep;
    const l = new Loom(document.createElement('canvas')), H = Math.round(g.rows * ch); l.c.width = W; l.c.height = H; l.put(g); l.draw(cw, ch, 1.5); const c = document.createElement('canvas'); c.width = W; c.height = H + foot; const x = c.getContext('2d'); x.fillStyle = INK; x.fillRect(0, 0, W, H + foot); x.drawImage(l.c, 0, 0); l.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    x.fillStyle = GROUND; x.textBaseline = 'middle'; let s = 96; do x.font = `${s}px Rozha, "Noto Serif Devanagari", serif`; while (x.measureText(word).width > W * .6 && (s -= 4) > 30); x.fillText(word, 60, H + foot / 2); x.font = '34px Mukta, sans-serif'; x.textAlign = 'right'; x.fillText('No Word For This', W - 60, H + foot / 2); return new Promise(r => c.toBlob(r, 'image/png'));
  }
}
