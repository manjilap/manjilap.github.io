// The land as a clock. For one day, work out for every 30 m of ground the minute the sun reaches it and the minute the shadow does; then draw nothing but those minutes.
import { sun } from './sun.js';
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p*.5+.5; gl_Position = vec4(p,0,1); }`;
// one quarter hour: how far the sun clears the land in front of it, measured in quarter hours
const DAY = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;
uniform sampler2D H; uniform vec2 G, dir; uniform float S, ta, step1; uniform vec2 pick;
float h(vec2 q){ vec2 a = texture(H, q).rg; return a.r + a.g; }
void main(){
  vec2 q = vec2(uv.x, 1.-uv.y); float z = h(q) + 1.5, t = S*1.1, m = 1e3, tm = 0., g; vec2 k = dir/(S*G);
  for(int i=0;i<260;i++){ vec2 r = q + k*t; float ray = z + t*ta; if(ray > 7200. || r.x<0. || r.y<0. || r.x>1. || r.y>1.) break; g = (ray - h(r))/t; if(g < m){ m = g; tm = t; } t += max(S*.7, t*.019); }
  if(tm > 0.){ float w = max(S*.7, tm*.019)*.5; for(int i=0;i<6;i++){ for(int j=0;j<2;j++){ float u = max(tm + (j==0 ? w : -w), S*.8); g = (z + u*ta - h(q + k*u))/u; if(g < m){ m = g; tm = u; } } w *= .55; } }        // find the exact top of the ridge in the way
  float c = ta <= 0. ? 0. : clamp(min(m, ta)/step1 + .5, 0., 1.); o = vec4(pick*c, 0, 1); }`;
const INK = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;
uniform sampler2D T, H; uniform vec2 G, mid, px; uniform float mpp, now, span, S, dpr, lines, calm;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
vec2 T3(vec2 q){                                                            // smooth between the 30 m squares
  vec2 s = vec2(textureSize(T,0)), p = q*s-.5, i = floor(p), f = p-i, w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = 2./3.-.5*f*f*(2.-f), w2 = 2./3.-.5*(1.-f)*(1.-f)*(1.+f), w3 = f*f*f/6., a = w0+w1, b = w2+w3, u = (i-.5+w1/a)/s, v = (i+1.5+w3/b)/s;
  return a.y*(a.x*texture(T,vec2(u.x,u.y)).rg + b.x*texture(T,vec2(v.x,u.y)).rg) + b.y*(a.x*texture(T,vec2(u.x,v.y)).rg + b.x*texture(T,vec2(v.x,v.y)).rg); }
float line(float x, float w){ float d = abs(fract(x+.5)-.5), g = max(fwidth(x), 1e-5); return (1.-smoothstep(w*.5-.5, w*.5+.5, d/g)) * (1.-smoothstep(.22, .5, g)); }
vec3 shade(vec2 q, out float inside){ vec2 a = T3(vec2(q.x, 1.-q.y)); inside = step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); return vec3(12.-.125-.25*a.g, 12.-.125+.25*a.r, a.r+a.g); }
void main(){
  vec2 f = vec2(gl_FragCoord.x, px.y-gl_FragCoord.y), q = (mid + (f-.5*px)*mpp)/(S*G); float in1; vec3 c = shade(q, in1);
  float up = c.x, dn = c.y, never = step(c.z, .35), e = .004 + fwidth(now < 12. ? up : dn)*.5;
  float dark = max(never, 1. - smoothstep(up-e, up+e, now)*(1.-smoothstep(dn-e, dn+e, now)));
  float d2 = max(never, 1. - smoothstep(up-e, up+e, now+span)*(1.-smoothstep(dn-e, dn+e, now+span)));
  float red = abs(d2-dark), grain = noise(f/dpr*1.7)*.6 + noise(f/dpr*.55)*.4;
  float am = 1.-smoothstep(11.4, 12.6, now), w = 1.05*dpr;
  float lu = max(line(up*4., w), line(up, w*2.3))*(1.-never), ld = max(line(dn*4., w), line(dn, w*2.3))*(1.-never);
  float ln = max(lu*am, ld*(1.-am))*lines;
  vec3 paper = vec3(.955,.965,.965) - .02*grain, blue = vec3(.035,.17,.56), rd = vec3(.87,.045,.2);
  float ink = dark*(.93+.07*grain); ink = mix(ink, 0., ln*.86*dark); ink = max(ink, ln*(1.-dark)*.95);
  vec3 col = mix(paper, blue, ink);
  float r = red*(.94+.06*grain); vec3 over = mix(rd, blue*.62, ln*.9); col = mix(col, over, r);
  o = vec4(col*in1 + paper*(1.-in1), 1); }`;
export async function land(url = 'land.webp') {
  const L = { W: 1600, N: 1200, S: 30, sx: 860, sy: 560, lat: 27.9561, lon: 86.3368 }, cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true }); if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw Error('no webgl');
  const im = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(L.W, L.N).getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
  const b = c.getImageData(0, 0, L.W, L.N).data, H = L.H = new Float32Array(L.W * L.N), up = new Float32Array(L.W * L.N * 2); for (let i = 0; i < H.length; i++) { H[i] = 800 + 2 * (b[i * 4] * 256 + b[i * 4 + 1]); up[i * 2] = Math.floor(H[i] / 64) * 64; up[i * 2 + 1] = H[i] - up[i * 2]; }
  const prog = (fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
  const A = prog(DAY), B = prog(INK); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  gl.activeTexture(gl.TEXTURE0); const tH = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, L.W, L.N, 0, gl.RG, gl.FLOAT, up);
  gl.activeTexture(gl.TEXTURE1); const make = (w, h) => { const t = tex(), f = gl.createFramebuffer(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
  const big = make(L.W, L.N), small = make(L.W / 2, L.N / 2); let cur = big, job = null;
  // day = midnight in Nepal of that date, in ms
  L.start = (day, fine = true) => { const at = h => sun(day + h * 36e5, L.lat, L.lon), P = [], ta = s => Math.tan(Math.max(s.el, -2) * Math.PI / 180);
    for (let k = 0; k < 32; k++) for (const [h, v] of [[12 + k * .25, [1, 0]], [12 - (k + 1) * .25, [0, 1]]]) { const s = at(h); if (s.el < .3) continue; const st = Math.max(.012, Math.abs(ta(at(h + .125)) - ta(at(h - .125)))); P.push({ s, v, st, ta: ta(s) }); }
    job = { P, i: 0, T: fine ? big : small, day }; };
  L.work = (n) => { if (!job) return false; const { P, T } = job; gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(0, 0, T.w, T.h); if (!job.i) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); cur = T; L.half = null; }
    gl.useProgram(A.p); gl.uniform1i(A.u.H, 0); gl.uniform2f(A.u.G, L.W, L.N); gl.uniform1f(A.u.S, L.S); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (; n-- && job.i < P.length; job.i++) { const p = P[job.i], a = p.s.az * Math.PI / 180; gl.uniform2f(A.u.dir, Math.sin(a), -Math.cos(a)); gl.uniform1f(A.u.ta, p.ta); gl.uniform1f(A.u.step1, p.st); gl.uniform2f(A.u.pick, ...p.v); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND); const done = job.i / P.length; if (done === 1) job = null; return done; };
  L.busy = () => !!job;
  L.read = () => { const a = new Float32Array(cur.w * cur.h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, cur.f); gl.readPixels(0, 0, cur.w, cur.h, gl.RGBA, gl.FLOAT, a); L.half = { a, w: cur.w, h: cur.h }; };
  // sun up and shadow time at x, y metres east and south of the sheet's corner
  L.at = (x, y) => { if (!L.half) return null; const { a, w, h } = L.half, i = Math.floor(x / L.S / L.W * w), j = h - 1 - Math.floor(y / L.S / L.N * h); if (i < 0 || j < 0 || i >= w || j >= h) return null; const k = (j * w + i) * 4, r = a[k], g = a[k + 1]; return { up: 11.875 - .25 * g, down: 11.875 + .25 * r, sum: r + g, h: H[Math.floor(y / L.S) * L.W + Math.floor(x / L.S)] }; };
  L.area = (t, span) => { if (!L.half) return 0; const { a, w, h } = L.half, lit = (r, g, t) => r + g > .35 && t > 11.875 - .25 * g && t < 11.875 + .25 * r; let n = 0, m = 0; for (let k = 0; k < a.length; k += 28) { m++; if (lit(a[k], a[k + 1], t) !== lit(a[k], a[k + 1], t + span)) n++; } return n / m * L.W * L.N * .0009; };
  L.draw = (v) => { if (cv.width !== v.w || cv.height !== v.h) { cv.width = v.w; cv.height = v.h; } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, v.w, v.h); gl.useProgram(B.p); const u = B.u; gl.uniform1i(u.T, 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, cur.t); gl.uniform2f(u.G, L.W, L.N); gl.uniform2f(u.mid, v.x, v.y); gl.uniform2f(u.px, v.w, v.h); gl.uniform1f(u.mpp, v.mpp); gl.uniform1f(u.now, v.now); gl.uniform1f(u.span, v.span); gl.uniform1f(u.S, L.S); gl.uniform1f(u.dpr, v.dpr); gl.uniform1f(u.lines, v.lines ?? 1); gl.drawArrays(gl.TRIANGLES, 0, 3); return cv; };
  L.cv = cv; return L;
}
