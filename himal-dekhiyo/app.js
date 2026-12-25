// हिमाल देखियो. The page redoes the sums itself: haze along each line of sight, from the dust and humidity of one hour.
const $ = q => document.querySelector(q), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const [D, bin] = await Promise.all([fetch('days.json').then(r => r.json()), fetch('days.bin').then(r => r.arrayBuffer())]);
const N = D.days, HN = D.hours.length, BE = new Uint16Array(bin, 0, N * HN), PM = new Uint16Array(bin, N * HN * 2, N * HN), CL = new Uint8Array(bin, N * HN * 4), NONE = 65535, T0 = Date.UTC(...D.start.split('-').map((v, i) => i === 1 ? v - 1 : +v));
const dayOf = s => Math.round((Date.parse(s + 'T00:00Z') - T0) / 864e5), dateOf = d => new Date(T0 + d * 864e5), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const clock = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM'), nice = d => { const t = dateOf(d); return `${t.getUTCDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][t.getUTCMonth()]} ${t.getUTCFullYear()}`; };
// ---- the sums ----
const along = (H, sin, dh) => H / sin * (1 - Math.exp(-dh / H)), PATH = D.depth.map(H => along(H, D.sin, D.dh)), RAY = D.ray * along(8, D.sin, D.dh), LIMIT = -Math.log(D.see);
const tau = (b, h, k) => b * PATH[h] * k + RAY;                              // haze between the roof and Langtang Lirung
function judge(d, k = keep) { let n = 0, open = 0, best = 99, bh = -1, any = 99, ah = 0; for (let h = 0; h < HN; h++) { const i = d * HN + h; if (BE[i] === NONE) continue; n++; const t = tau(BE[i] / 5000, h, k); if (t < any) { any = t; ah = h; } if (CL[i] / 200 < D.cloud) { open++; if (t < best) { best = t; bh = h; } } } if (n < 6) return [-1, 99, ah]; if (!open) return [0, any, ah]; return [best < LIMIT ? 2 : 1, best, bh]; }
// ---- state ----
let keep = 1, day = 0, hour = 0, live = null, face = 40, playing = false; const cur = { b: 3, H: 1, c: 0, s: 0 }, aim = { b: 0, H: 1, c: 0, s: 0 }; let slow = .5;
const here = () => live || (() => { const i = day * HN + hour; return BE[i] === NONE ? null : { b: BE[i] / 5000, c: CL[i] / 200, pm: PM[i], h: hour }; })();

// ---- the view ----
const cv = $('#sky'), gl = cv.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true }), V = D.view; let U = {}, dirty = true;
const VS = `#version 300 es
void main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D T; uniform vec2 res; uniform float face,ppd,low,beta,H,cloud,eye,day; uniform vec3 sun; uniform vec4 V; uniform ivec2 size; out vec4 O;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
vec3 L(vec3 c){ return pow(c,vec3(2.2)); }
float path(float d,float dh,float h){ float x=dh/h; return abs(x)<.01?d:d*(1.-exp(-x))/x; }
void main(){
  vec2 p=gl_FragCoord.xy; float az=face+(p.x-res.x*.5)/ppd, el=low+p.y/ppd, warm=1.-smoothstep(.05,.45,sun.z);
  // air: thin air scatters blue, dust scatters pale brown
  float sinE=max(sin(radians(max(el,.2))),.004), veil=1.-exp(-beta*H*.9/max(sinE,.03)*.35), dust=1.-exp(-beta*1.1);
  vec3 clear=mix(L(vec3(.70,.84,.93)),L(vec3(.27,.54,.82)),smoothstep(0.,15.,el)), dirt=mix(L(vec3(.80,.84,.85)),L(vec3(.765,.655,.50)),dust); clear=mix(clear,L(vec3(.98,.80,.62)),warm*.35*exp(-max(el,0.)*.16));
  vec3 sky=mix(clear,dirt,veil*mix(.55,1.,dust)), air=sky;
  // cloud: the model says how much of the sky is covered, the shapes are drawn
  float n=fbm(vec2(az*.16+day*3.7,el*.62+day)), cov=smoothstep(.04,.96,cloud), th=mix(.80,.16,cov), cl=smoothstep(th-.05,th+.09,n+.05*smoothstep(2.,5.,el))*step(.03,cloud)*exp(-beta*H*(1.-exp(-3./H))/max(sinE,.07)*.45); vec3 grey=mix(L(vec3(.90,.92,.93)),L(vec3(.62,.66,.68)),cov*.75); grey=mix(grey,dirt,.45*dust);
  sky=mix(sky,grey,cl*.94);
  vec2 q=vec2((az-V.x)/V.w-.5,(V.z-el)/V.w-.5); vec3 col=vec3(0.); ivec2 b=ivec2(floor(q)); vec2 f=fract(q);
  for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1), t=b+o; float w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y); vec3 c=sky;
    t.x=clamp(t.x,0,size.x-1); if(t.y>=0){ t.y=min(t.y,size.y-1); vec3 A=texelFetch(T,t,0).rgb*255., B=texelFetch(T,t+ivec2(0,size.y),0).rgb; float d=(A.r*256.+A.g)/400.;
      if(d>0.){ float h=A.b*35.; vec2 m=(B.rg*255.-127.5)/127.; vec3 nn=vec3(m,sqrt(max(0.,1.-dot(m,m)))); float lit=max(0.,dot(nn,sun)), snowline=5000.+500.*(noise(vec2(az*3.,el*9.))-.5);
        vec3 g=mix(L(vec3(.20,.33,.25)),L(vec3(.33,.37,.27)),smoothstep(1300.,2600.,h)); g=mix(g,L(vec3(.45,.42,.38)),smoothstep(3400.,4600.,h)); g=mix(g,L(vec3(.99,.99,1.)),smoothstep(-250.,250.,h-snowline)*smoothstep(.30,.55,nn.z)); if(d<9.) g=mix(L(vec3(.12,.19,.16)),g,smoothstep(2.,9.,d));
        vec3 light=mix(vec3(1.,.98,.95),vec3(1.,.72,.5),warm)*lit*1.25+vec3(.20,.26,.36); c=g*light; c*=1.-.72*step(.5,B.b)*smoothstep(1.,8.,d);
        float dh=(h-eye)/1000., ta=beta*path(d,dh,H)+${D.ray.toFixed(4)}*path(d,dh,8.); c=mix(air,c,exp(-ta)); if(d>28.) c=mix(c,sky,cl*smoothstep(28.,40.,d)); } }
    col+=c*w; }
  col=pow(clamp(col,0.,1.),vec3(1./2.2)); O=vec4(col+(hash(p)-.5)/255.,1.);
}`;
async function setup() {
  if (!gl) { $('#what').textContent = 'This browser cannot draw the view. The days below still work.'; return; }
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }, P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P);
  for (const n of ['res', 'face', 'ppd', 'low', 'beta', 'H', 'cloud', 'eye', 'day', 'sun', 'V', 'size']) U[n] = gl.getUniformLocation(P, n);
  const im = await createImageBitmap(await (await fetch('view.png')).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  gl.uniform4f(U.V, V.A0, V.A1, V.E1, V.S); gl.uniform2i(U.size, V.W, V.N); gl.uniform1f(U.eye, D.eye); setup.ok = true;
}
const LOW = -.5, scale = () => Math.max(cv.clientWidth / 34, cv.clientHeight / 12.5);                             // CSS pixels per degree, the same up as across: nothing is stretched
const clampFace = v => { const half = cv.clientWidth / scale() / 2; return Math.min(V.A1 - half, Math.max(V.A0 + half, v)); };
function sunAt(h, d) { const doy = d % 365.25 + 59, dec = 23.44 * Math.sin((doy - 81) / 365.25 * 2 * Math.PI) * Math.PI / 180, la = 27.68 * Math.PI / 180, ha = (h - 12.1) * 15 * Math.PI / 180; return [-Math.cos(dec) * Math.sin(ha), Math.cos(la) * Math.sin(dec) - Math.sin(la) * Math.cos(dec) * Math.cos(ha), Math.max(.03, Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha))]; }
const labels = D.peaks.map(([ne, en, m, az, dist, el]) => { const e = document.createElement('div'); e.innerHTML = `<span lang="ne">${ne}</span><span>${en}</span><span>${m.toLocaleString('en')} m</span>`; $('#names').append(e); return { e, az, dist, el, dh: m / 1000 - D.eye / 1000 }; });
function draw() {
  const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } face = clampFace(face); const ppd = scale();
  if (setup.ok) { gl.viewport(0, 0, W, H); gl.uniform2f(U.res, W, H); gl.uniform1f(U.face, face); gl.uniform1f(U.ppd, ppd * dpr); gl.uniform1f(U.low, LOW); gl.uniform1f(U.beta, cur.b); gl.uniform1f(U.H, cur.H); gl.uniform1f(U.cloud, cur.c); gl.uniform1f(U.day, (live ? 77 : day) % 97); gl.uniform3f(U.sun, ...sunAt(cur.s, live ? live.doy : day)); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  for (const l of labels) { const x = cv.clientWidth / 2 + (l.az - face) * ppd, y = cv.clientHeight - (l.el - LOW) * ppd, seen = Math.exp(-(cur.b * along(cur.H, l.dh / l.dist, l.dh) + D.ray * along(8, l.dh / l.dist, l.dh))) * (l.dist > 28 && cur.c >= D.cloud ? 0 : 1); l.e.style.left = x + 'px'; l.e.style.top = y + 'px'; l.e.style.opacity = x < 40 || x > cv.clientWidth - 40 ? 0 : seen < D.see ? 0 : Math.min(1, .45 + seen * 3); }
}
let last = 0; function frame(t) { let go = dirty; const step = still ? 1 : 1 - Math.exp(-Math.min(1000, t - last) / 1000 / slow); last = t; for (const k in cur) { const d = aim[k] - cur[k]; if (Math.abs(d) > 1e-3) { cur[k] += d * step; go = true; } else cur[k] = aim[k]; } if (go && setup.ok) { draw(); dirty = false; } requestAnimationFrame(frame); }

// ---- every day, one row per year ----
const yc = $('#years'), Y0 = dateOf(0).getUTCFullYear(), Y1 = dateOf(N - 1).getUTCFullYear(), RN = Y1 - Y0 + 1, pos = d => { const t = dateOf(d); return [t.getUTCFullYear() - Y0, Math.round((Date.UTC(2024, t.getUTCMonth(), t.getUTCDate()) - Date.UTC(2024, 0, 1)) / 864e5)]; };
const hazeCol = b => { const t = 1 - Math.exp(-b * 1.6), a = [111, 176, 228], m = [169, 185, 189], z = [194, 162, 121], [p, q, u] = t < .5 ? [a, m, t * 2] : [m, z, t * 2 - 1]; return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * u))})`; };
let G = null, sums = [0, 0, 0], book = [];
function years() {
  const dpr = devicePixelRatio || 1, w = yc.clientWidth, left = w < 600 ? 40 : 56, rowH = w < 600 ? 30 : 42, gap = 8, top = 26; yc.style.height = top + RN * (rowH + gap) + 'px'; yc.width = Math.round(w * dpr); yc.height = Math.round((top + RN * (rowH + gap)) * dpr); const x = yc.getContext('2d'), cw = (w - left) / 366; x.scale(dpr, dpr); G = { left, cw, top, rowH, gap }; x.fillStyle = '#f3efe4'; x.font = '600 15px Mukta'; x.textBaseline = 'middle';
  for (let y = 0; y < RN; y++) x.fillText(Y0 + y, 0, top + y * (rowH + gap) + rowH / 2); x.font = '15px Mukta'; x.fillStyle = '#b6c0b6'; for (let m = 0; m < 12; m += w < 600 ? 2 : 1) x.fillText(MON[m], left + (Date.UTC(2024, m, 1) - Date.UTC(2024, 0, 1)) / 864e5 * cw, 10);
  sums = [0, 0, 0]; for (let d = 0; d < N; d++) { const [k, t, h] = book[d] = judge(d); if (k < 0) continue; sums[2 - k]++; const [r, c] = pos(d), X = left + c * cw, Y = top + r * (rowH + gap), W = cw + .35; if (!k) { x.fillStyle = '#6d7a76'; x.fillRect(X, Y, W, rowH); continue; } x.fillStyle = hazeCol(BE[d * HN + h] / 5000 * keep); x.fillRect(X, Y, W, rowH); if (k === 2) { const hgt = rowH * (.12 + .88 * Math.min(1, Math.exp(-t) / .3)); x.fillStyle = '#fff'; x.fillRect(X, Y + rowH - hgt, W, hgt); } }
  years.img = x.getImageData(0, 0, yc.width, yc.height); mark(); const f = v => v.toLocaleString('en'), all = sums[0] + sums[1] + sums[2];
  $('#cleanOut').textContent = (keep === 1 ? 'As it was' : `${Math.round((1 - keep) * 100)}% less dust`) + `: mountains out on ${f(sums[0])} days`;
  $('#sum').textContent = keep === 1 ? `On ${f(sums[0])} of ${f(all)} days the mountains came out. On ${f(sums[1])} more, the clouds parted but the air hid them.` : `With ${Math.round((1 - keep) * 100)}% less dust they would have come out on ${f(sums[0])} of ${f(all)} days, instead of ${f(D.count[0])}.`;
}
function mark() { if (!years.img) return; const x = yc.getContext('2d'); x.putImageData(years.img, 0, 0); yc.setAttribute('aria-valuemax', N - 1); yc.setAttribute('aria-valuenow', day); yc.setAttribute('aria-valuetext', nice(day)); if (live) return; const [r, c] = pos(day), X = G.left + (c + .5) * G.cw, Y = G.top + r * (G.rowH + G.gap); x.fillStyle = '#ffd257'; x.fillRect(X - 1.5, Y - 4, 3, G.rowH + 8); }

// ---- words and controls ----
function show(quick) {
  const s = here(), hr = live ? live.h : hour; $('#hour').value = hr; $('#hour').style.setProperty('--v', hr / (HN - 1) * 100 + '%'); $('#hourOut').textContent = clock(D.hours[hr]);
  $('#when').textContent = live ? live.title : `${nice(day)}, ${clock(D.hours[hour])}`; dirty = true; mark(); $('#live').classList.toggle('on', !!live);
  if (!s) { $('#what').textContent = 'There is no reading for this hour, so there is nothing to draw. The view shows the last one.'; cv.setAttribute('aria-label', 'No reading for this hour'); return; }
  Object.assign(aim, { b: s.b * keep, H: D.depth[s.h], c: s.c, s: D.hours[s.h] }); if (quick) Object.assign(cur, aim); const T = tau(s.b, s.h, keep), out = T < LIMIT, dim = T > 2.3 ? ', but only faintly' : '', covered = s.c >= D.cloud, past = !live, pm = Math.round(s.pm * keep), P = `Dust (PM2.5): ${pm} µg/m³${keep === 1 && s.pm <= 5 && !live ? ' or less' : ''}${keep < 1 ? `, cut from ${s.pm}` : ''}. The WHO guideline for a day is 15.`;
  const w = covered ? (past ? 'Cloud covered them.' : 'Cloud covers them.') : out ? (past ? 'The mountains were out' : 'The mountains are out') + dim + '.' : (past ? 'The sky was open, but the air hid them.' : 'The sky is open, but the air hides them.'); $('#what').textContent = (live ? live.note + ' ' : '') + w + ' ' + P; cv.setAttribute('aria-label', `The Himalaya from Pulchowk, ${$('#when').textContent}. ${w}`);
}
function pick(d, h) { live = null; if (!playing) slow = .35; day = Math.max(0, Math.min(N - 1, d)); const j = book[day] || judge(day); hour = h ?? j[2]; show(); }
function play(v) { playing = v; $('#play').textContent = v ? 'Pause' : 'Play the days'; clearInterval(play.t); slow = v ? .22 : .35; if (v) play.t = setInterval(() => { let d = day; do d = (d + 1) % N; while (book[d][0] < 0); pick(d); }, 330); }
$('#play').onclick = () => play(!playing); document.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { play(false); pick(dayOf(b.dataset.day)); });
$('#hour').oninput = e => { play(false); live = null; hour = +e.target.value; show(); };
let pend; $('#clean').oninput = e => { keep = 1 - e.target.value / 100; e.target.style.setProperty('--v', e.target.value / 90 * 100 + '%'); cancelAnimationFrame(pend); pend = requestAnimationFrame(() => { years(); show(); }); };
const at = e => { const b = yc.getBoundingClientRect(), r = Math.max(0, Math.min(RN - 1, Math.floor((e.clientY - b.top - G.top + G.gap / 2) / (G.rowH + G.gap)))), c = Math.max(0, Math.min(365, Math.floor((e.clientX - b.left - G.left) / G.cw))), t = new Date(Date.UTC(2024, 0, 1 + c)); let d = Math.round((Date.UTC(Y0 + r, t.getUTCMonth(), t.getUTCDate()) - T0) / 864e5); return Math.max(0, Math.min(N - 1, d)); };
yc.onpointerdown = e => { play(false); if (e.pointerType === 'mouse') yc.setPointerCapture(e.pointerId); yc.down = true; pick(at(e)); }; yc.onpointermove = e => { if (yc.down) { const d = at(e); if (d !== day || live) pick(d); } }; yc.onpointerup = yc.onpointercancel = () => { yc.down = false; };
yc.onkeydown = e => { const s = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -365, PageDown: 365 }[e.key]; if (s) { e.preventDefault(); play(false); pick(day + s); } };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); cv.grab = [e.clientX, face]; }; cv.onpointermove = e => { if (cv.grab) { face = clampFace(cv.grab[1] - (e.clientX - cv.grab[0]) / scale()); dirty = true; } }; cv.onpointerup = cv.onpointercancel = () => { cv.grab = null; }; cv.onkeydown = e => { const s = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (s) { e.preventDefault(); face = clampFace(face + s); dirty = true; } };
// ---- this hour in Kathmandu, from a computer estimate ----
$('#live').onclick = async () => {
  const b = $('#live'); play(false); b.disabled = true; b.textContent = 'Asking'; try {
    const q = 'latitude=27.68&longitude=85.32&timezone=Asia%2FKathmandu&past_days=1&forecast_days=1', J = async u => { const r = await fetch(u); if (!r.ok) throw 0; return (await r.json()); }, [a, w, m] = await Promise.all([J(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&hourly=pm2_5`), J(`https://api.open-meteo.com/v1/forecast?${q}&hourly=relative_humidity_2m`), J('https://api.open-meteo.com/v1/forecast?latitude=28.2,28.35&longitude=85.6,85.1&timezone=Asia%2FKathmandu&past_days=1&forecast_days=1&hourly=cloud_cover_low,cloud_cover_mid')]);
    const ktm = new Date(Date.now() + 345 * 6e4), h = ktm.getUTCHours(), dark = h < 7 || h > 17, back = h < 7 ? 1 : 0, use = dark ? 17 : h, key = new Date(ktm - back * 864e5).toISOString().slice(0, 10) + 'T' + String(use).padStart(2, '0') + ':00', i = a.hourly.time.indexOf(key), j = w.hourly.time.indexOf(key), k = m[0].hourly.time.indexOf(key), pm = a.hourly.pm2_5[i], rh = Math.min(95, w.hourly.relative_humidity_2m[j]) / 100; if (pm == null || i < 0 || j < 0 || k < 0) throw 0;
    const c = Math.min(...m.map(o => 1 - (1 - o.hourly.cloud_cover_low[k] / 100) * (1 - o.hourly.cloud_cover_mid[k] / 100))), t = ktm.getUTCMinutes(); live = { b: pm * D.A * ((1 - rh) / .6) ** -D.G, c, pm: Math.round(pm), h: use - 7, doy: (Date.now() - T0) / 864e5, title: `Kathmandu, ${h % 12 || 12}:${String(t).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`, note: dark ? `It is dark there now. This is ${back ? 'yesterday' : 'today'} at 5 PM, estimated.` : 'Estimated for this hour.' }; show();
  } catch { $('#what').textContent = 'The live estimate did not arrive. Check your connection and try again.'; } b.disabled = false; b.textContent = 'Right now'; };

// ---- begin: thick air, then the clearest day comes through ----
$('#range').textContent = `Judging the haze a little more or less strictly moves the days they came out between ${D.range[0].map(v => v.toLocaleString('en')).join(' and ')}, and the days the air hid them between ${D.range[1].map(v => v.toLocaleString('en')).join(' and ')}.`;
await document.fonts.load('600 15px Mukta'); years(); let lastW = innerWidth; addEventListener('resize', () => { dirty = true; if (innerWidth !== lastW) { lastW = innerWidth; years(); } });
await setup().catch(e => { console.error(e); $('#what').textContent = 'The view could not be drawn in this browser. The days below still work.'; }); slow = 1.1; const first = document.querySelector('[data-day]').dataset.day; day = dayOf(first); hour = judge(day)[2]; show(still); requestAnimationFrame(frame);
window.himal = { D, judge, pick, get state() { return { day, hour, keep, sums, live, cur: { ...cur }, face, playing }; }, look: v => { face = v; dirty = true; }, set: o => { Object.assign(cur, o); Object.assign(aim, o); draw(); }, cv };
