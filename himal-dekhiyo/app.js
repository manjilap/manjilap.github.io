import { range } from './range.js';
// हिमाल देखियो. The page redoes the sums itself: haze along each line of sight, from the dust and humidity of one hour.
const $ = q => document.querySelector(q), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const [D, bin] = await Promise.all([fetch('days.json').then(r => r.json()), fetch('days.bin').then(r => r.arrayBuffer())]);
const N = D.days, HN = D.hours.length, BE = new Uint16Array(bin, 0, N * HN), PM = new Uint16Array(bin, N * HN * 2, N * HN), CL = new Uint8Array(bin, N * HN * 4), NONE = 65535, T0 = Date.UTC(...D.start.split('-').map((v, i) => i === 1 ? v - 1 : +v));
const dayOf = s => Math.round((Date.parse(s + 'T00:00Z') - T0) / 864e5), dateOf = d => new Date(T0 + d * 864e5), MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const clock = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM'), nice = d => { const t = dateOf(d); return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`; }, num = v => v.toLocaleString('en');

// ---- the sums ----
const along = (H, sin, dh) => H / sin * (1 - Math.exp(-dh / H)), PATH = D.depth.map(H => along(H, D.sin, D.dh)), RAY = D.ray * along(8, D.sin, D.dh), LIMIT = -Math.log(D.see);
const tau = (b, h, k) => b * PATH[h] * k + RAY;                              // haze between the roof and Langtang Lirung
function judge(d, k = keep) { let n = 0, open = 0, best = 99, bh = -1, any = 99, ah = 0; for (let h = 0; h < HN; h++) { const i = d * HN + h; if (BE[i] === NONE) continue; n++; const t = tau(BE[i] / 5000, h, k); if (t < any) { any = t; ah = h; } if (CL[i] / 200 < D.cloud) { open++; if (t < best) { best = t; bh = h; } } } if (n < 6) return [-1, 99, ah]; if (!open) return [0, any, ah]; return [best < LIMIT ? 2 : 1, best, bh]; }

// ---- state ----
let keep = 1, day = 0, hour = 0, live = null, face = 41.2, toward = null, playing = false, slow = .5, dirty = true, view, wall; const cur = { b: .8, H: 1.2, c: 0, s: 15 }, aim = { ...cur };
const here = () => live || (() => { const i = day * HN + hour; return BE[i] === NONE ? null : { b: BE[i] / 5000, c: CL[i] / 200, pm: PM[i], h: hour }; })();

// ---- the big view ----
const cv = $('#sky'), V = D.view, narrow = () => cv.clientWidth < 700, scale = () => Math.max(cv.clientWidth / 16, Math.min(cv.clientHeight / 9.6, cv.clientWidth / 6)), low = () => .25 - (narrow() ? .40 : cv.clientWidth <= 900 ? .34 : .215) * cv.clientHeight / scale();
const clampFace = v => { const half = cv.clientWidth / scale() / 2; return Math.min(V.A1 - half, Math.max(V.A0 + half, v)); };
const labels = D.peaks.map(([ne, en, m, az, dist, el]) => { const e = document.createElement('div'); e.innerHTML = `<span lang="ne">${ne}</span><span>${en}</span><span>${num(m)} m</span>`; $('#names').append(e); return { e, en, az, dist, el, dh: m / 1000 - D.eye / 1000 }; });
// rubbing the picture clears the dust there, and it slowly comes back
const wipe = document.createElement('canvas'), wx = wipe.getContext('2d', { willReadFrequently: true }); wipe.width = 192; wipe.height = 108; let wet = 0, from = null;
function rub(e) { const b = cv.getBoundingClientRect(), k = wipe.width / b.width, q = wipe.height / b.height, x = (e.clientX - b.left) * k, y = (e.clientY - b.top) * q, r = Math.max(46, Math.min(130, b.width * .085)); const [x0, y0] = from || [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / 3)); for (let i = 1; i <= n; i++) { const a = x0 + (x - x0) * i / n, c = y0 + (y - y0) * i / n; wx.save(); wx.translate(a, c); wx.scale(r * k, r * q); const g = wx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(255,255,255,.42)'); g.addColorStop(.55, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); wx.fillStyle = g; wx.fillRect(-1, -1, 2, 2); wx.restore(); } from = [x, y]; wet = 1; }
const cleared = (x, y) => { if (!wet) return 0; const i = Math.round(x / cv.clientWidth * 191), j = Math.round(y / cv.clientHeight * 107); return i < 0 || j < 0 || i > 191 || j > 107 ? 0 : wx.getImageData(i, j, 1, 1).data[3] / 255; };
let fine = 1, coarse = false, late = 0;                                      // a slow device gets a coarser drawing while things move, and the full one when they stop
function draw(q = 1) {
  coarse = q < 1; const dpr = Math.min(devicePixelRatio || 1, 2) * q, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } face = clampFace(face); const ppd = scale(), lo = low();
  view.draw({ wall: 0, dpr, face, ppd, low: lo, beta: cur.b, H: cur.H, cloud: cur.c, hour: cur.s, doy: (live ? live.doy : day) % 365.25, seed: (live ? 77 : day) % 97, grid: [0, 0, 0, 0] });
  const half = cv.clientWidth / 2, T = [...document.querySelectorAll('h1 span, h1 small')].map(e => { const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(), v = cv.getBoundingClientRect(); return [q.right - v.left, q.bottom - v.top]; }); for (const l of labels) { const x = half + (l.az - face) * ppd, y = cv.clientHeight - (l.el - lo) * ppd, b = cur.b * Math.exp(-4.6 * cleared(x, y)), t = b * along(cur.H, l.dh / l.dist, l.dh) + D.ray * along(8, l.dh / l.dist, l.dh), v = l.dist > 28 && cur.c >= D.cloud ? 0 : 1 - t / LIMIT; l.e.style.left = x + 'px'; l.e.style.top = y + 'px'; l.e.style.opacity = x < 60 || x > cv.clientWidth - 60 || v <= 0 || T.some(([r, b]) => x - 70 < r && y - 92 < b) ? 0 : Math.min(1, .35 + v * 2.2); }
  const span = half / ppd - .4, L = labels.filter(l => l.az < face - span).at(-1), R = labels.find(l => l.az > face + span); for (const [b, l, t] of [[$('#left'), L, `← ${L?.en}`], [$('#right'), R, `${R?.en} →`]]) { b.hidden = !l; if (l && b.textContent !== t) { b.textContent = t; b.setAttribute('aria-label', 'Turn toward ' + l.en); b.az = l.az; } }
}
let last = 0; function frame(t) {
  const dt = Math.min(1000, t - last) / 1000; let go = dirty; last = t; const step = still ? 1 : 1 - Math.exp(-dt / slow); for (const k in cur) { const d = aim[k] - cur[k]; if (Math.abs(d) > 1e-3) { cur[k] += d * step; go = true; } else cur[k] = aim[k]; }
  if (toward !== null) { const d = toward - face; if (Math.abs(d) < .02) toward = null; else { face += d * (still ? 1 : 1 - Math.exp(-dt / .38)); go = true; } }
  if (wet) { wx.globalCompositeOperation = 'destination-out'; wx.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt / 2.6)})`; wx.fillRect(0, 0, 192, 108); wx.globalCompositeOperation = 'source-over'; wet -= dt / 11; if (wet <= 0) { wet = 0; wx.clearRect(0, 0, 192, 108); } view.mask(wipe); go = true; }
  if (go) { const ms = dt * 1000; if (frame.was && ms < 240) { late = late * .8 + ms * .2; if (late > 42 && fine > .4) { fine *= .7; late = 24; } } dirty = false; draw(fine); } else if (coarse) draw(); frame.was = go; requestAnimationFrame(frame);
}

// ---- every day: a row is a year, a strip is a day, and the strips of a row make one panorama ----
const yc = $('#years'), Y0 = dateOf(0).getUTCFullYear(), Y1 = dateOf(N - 1).getUTCFullYear(), RN = Y1 - Y0 + 1, pos = d => { const t = dateOf(d); return [t.getUTCFullYear() - Y0, Math.round((Date.UTC(2024, t.getUTCMonth(), t.getUTCDate()) - Date.UTC(2024, 0, 1)) / 864e5)]; };
let G = null, sums = [0, 0, 0], book = []; const plate = document.createElement('canvas');
function years() {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = yc.clientWidth, small = w < 700, left = small ? 40 : 66, cw = (w - left) / 366, ppd = small ? (w - left) / 19 : (w - left) / 40, a0 = small ? 33 : 15, rowH = Math.round((small ? 3 : 3.05) * ppd), gap = small ? 7 : 9, top = 30, hgt = RN * (rowH + gap); G = { left, cw, top, rowH, gap };
  yc.style.height = top + hgt + 'px'; yc.width = Math.round(w * dpr); yc.height = Math.round((top + hgt) * dpr); const q = new Float32Array(366 * RN * 4).fill(-1); sums = [0, 0, 0];
  for (let d = 0; d < N; d++) { const [k, , h] = book[d] = judge(d); if (k < 0) continue; sums[2 - k]++; const [r, c] = pos(d), i = d * HN + h; q.set([BE[i] / 5000 * keep, D.depth[h], CL[i] / 200, D.hours[h]], (r * 366 + c) * 4); }
  const x = yc.getContext('2d'); x.scale(dpr, dpr); x.textBaseline = 'middle'; x.fillStyle = '#e9ebe9'; x.font = `${small ? 15 : 21}px Rozha`; for (let y = 0; y < RN; y++) x.fillText(Y0 + y, 0, top + y * (rowH + gap) + rowH / 2); x.font = '15px Mukta'; x.fillStyle = '#a9b4c4'; for (let m = 0; m < 12; m += small ? 3 : 1) x.fillText(MONTHS[m].slice(0, 3), left + (Date.UTC(2024, m, 1) - Date.UTC(2024, 0, 1)) / 864e5 * cw, 11);
  if (wall) { plate.width = Math.round((w - left) * dpr); plate.height = Math.round(hgt * dpr); wall.days(q, RN); wall.draw({ wall: 1, dpr, face: a0, ppd, low: small ? 2.15 : 2.35, grid: [0, cw * dpr, rowH * dpr, gap * dpr] }); x.drawImage(plate, left, top, w - left, hgt); }
  mark(); const all = sums[0] + sums[1] + sums[2], less = Math.round((1 - keep) * 100);
  $('#cleanOut').textContent = keep === 1 ? 'As it was' : `${less}% less`; $('#sum').textContent = keep === 1 ? `On ${num(sums[0])} of ${num(all)} days the mountains came out. On ${num(sums[1])} more, the clouds parted but the air hid them.` : `With ${less}% less dust they would have come out on ${num(sums[0])} of ${num(all)} days, instead of ${num(D.count[0])}.`;
}
function mark(d = day) { const m = $('#mark'); m.hidden = !!live && d === day; if (!G) return; const [r, c] = pos(d); m.style.left = G.left + (c + .5) * G.cw + 'px'; m.style.top = G.top + r * (G.rowH + G.gap) - 4 + 'px'; m.style.height = G.rowH + 8 + 'px'; yc.setAttribute('aria-valuemax', N - 1); yc.setAttribute('aria-valuenow', d); yc.setAttribute('aria-valuetext', nice(d) + '. ' + tell(d)); }
const tell = d => { const [k, , h] = book[d] || judge(d); return k < 0 ? 'Too few readings that day.' : k === 0 ? 'Cloud covered them all day.' : (k === 2 ? 'The mountains came out' : 'The clouds parted, but the air hid them') + `. Clearest at ${clock(D.hours[h])}, with ${Math.round(PM[d * HN + h] * keep)} µg/m³ of dust.`; };

// ---- words and controls ----
function show(quick) {
  const s = here(), hr = live ? live.h : hour; $('#hour').value = hr; $('#hour').style.setProperty('--v', hr / (HN - 1) * 100 + '%'); $('#hourOut').textContent = clock(D.hours[hr]);
  $('#when').textContent = live ? live.title : `${nice(day)}, ${clock(D.hours[hour])}`; dirty = true; mark(); $('#live').classList.toggle('on', !!live);
  if (!s) { $('#what').textContent = 'There is no reading for this hour, so there is nothing to draw. The view shows the last one.'; cv.setAttribute('aria-label', 'No reading for this hour'); return; }
  Object.assign(aim, { b: s.b, H: D.depth[s.h], c: s.c, s: D.hours[s.h] }); if (quick) Object.assign(cur, aim); const T = tau(s.b, s.h, 1), out = T < LIMIT, dim = T > 2.3 ? ', but only faintly' : '', covered = s.c >= D.cloud, past = !live, P = `Dust (PM2.5): ${Math.round(s.pm)} µg/m³${s.pm <= 5 && !live ? ' or less' : ''}. The WHO guideline for a day is 15.`;
  const w = covered ? (past ? 'Cloud covered them.' : 'Cloud covers them.') : out ? (past ? 'The mountains were out' : 'The mountains are out') + dim + '.' : past ? 'The sky was open, but the air hid them.' : 'The sky is open, but the air hides them.'; $('#what').textContent = (live ? live.note + ' ' : '') + w + ' ' + P + (!covered && T > 2.3 && !playing ? ' Rub the picture to clear the dust.' : ''); cv.setAttribute('aria-label', `The Himalaya from Pulchowk, ${$('#when').textContent}. ${w}`);
}
function pick(d, h) { live = null; if (!playing) slow = .35; day = Math.max(0, Math.min(N - 1, d)); const j = book[day] || judge(day); hour = h ?? j[2]; show(); }
function play(v) { playing = v; $('#play').textContent = v ? 'Stop' : 'Play every day'; $('#play').classList.toggle('on', v); clearInterval(play.t); slow = v ? .22 : .35; if (v) play.t = setInterval(() => { let d = day; do d = (d + 1) % N; while (book[d][0] < 0); pick(d); }, 330); else if (book.length) show(); }
$('#play').onclick = () => play(!playing); document.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { play(false); pick(dayOf(b.dataset.day), b.dataset.hour && +b.dataset.hour); });
$('#hour').oninput = e => { live = null; if (playing) play(false); hour = +e.target.value; show(); };
let pend; $('#clean').oninput = e => { keep = 1 - e.target.value / 100; e.target.style.setProperty('--v', e.target.value / 90 * 100 + '%'); cancelAnimationFrame(pend); pend = requestAnimationFrame(years); };
for (const b of [$('#left'), $('#right')]) b.onclick = () => { toward = clampFace(b.az); };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); toward = null; cv.grab = [e.clientX, face]; from = null; if (e.pointerType !== 'mouse') rub(e); }; cv.onpointermove = e => { if (cv.grab && e.pointerType === 'mouse') { face = clampFace(cv.grab[1] - (e.clientX - cv.grab[0]) / scale()); dirty = true; } else if (cv.grab || e.pointerType === 'mouse') rub(e); }; cv.onpointerup = cv.onpointercancel = () => { cv.grab = null; from = null; }; cv.onpointerleave = () => { from = null; };
cv.onkeydown = e => { const s = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (s) { e.preventDefault(); toward = clampFace((toward ?? face) + s); } };
const at = e => { const b = yc.getBoundingClientRect(), r = Math.max(0, Math.min(RN - 1, Math.floor((e.clientY - b.top - G.top + G.gap / 2) / (G.rowH + G.gap)))), c = Math.max(0, Math.min(365, Math.floor((e.clientX - b.left - G.left) / G.cw))), t = new Date(Date.UTC(2024, 0, 1 + c)); return Math.max(0, Math.min(N - 1, Math.round((Date.UTC(Y0 + r, t.getUTCMonth(), t.getUTCDate()) - T0) / 864e5))); };
const over = $('#over'), rest = over.textContent; yc.onpointermove = e => { const d = at(e); mark(d); over.textContent = `${nice(d)}. ${tell(d)}`; }; yc.onpointerleave = () => { mark(); over.textContent = rest; };
const stand = d => { play(false); pick(d); $('#view').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); }; yc.onclick = e => stand(at(e));
yc.onkeydown = e => { const s = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -365, PageDown: 365 }[e.key]; if (s) { e.preventDefault(); play(false); pick(day + s); over.textContent = `${nice(day)}. ${tell(day)}`; } else if (e.key === 'Enter') stand(day); };

// ---- this hour in Kathmandu, from a computer estimate ----
$('#live').onclick = async () => {
  const b = $('#live'); play(false); b.disabled = true; b.textContent = 'Asking'; try {
    const q = 'latitude=27.68&longitude=85.32&timezone=Asia%2FKathmandu&past_days=1&forecast_days=1', J = async u => { const r = await fetch(u); if (!r.ok) throw 0; return (await r.json()); }, [a, w, m] = await Promise.all([J(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&hourly=pm2_5`), J(`https://api.open-meteo.com/v1/forecast?${q}&hourly=relative_humidity_2m`), J('https://api.open-meteo.com/v1/forecast?latitude=28.2,28.35&longitude=85.6,85.1&timezone=Asia%2FKathmandu&past_days=1&forecast_days=1&hourly=cloud_cover_low,cloud_cover_mid')]);
    const ktm = new Date(Date.now() + 345 * 6e4), h = ktm.getUTCHours(), dark = h < 7 || h > 17, back = h < 7 ? 1 : 0, use = dark ? 17 : h, key = new Date(ktm - back * 864e5).toISOString().slice(0, 10) + 'T' + String(use).padStart(2, '0') + ':00', i = a.hourly.time.indexOf(key), j = w.hourly.time.indexOf(key), k = m[0].hourly.time.indexOf(key), pm = a.hourly.pm2_5[i], rh = Math.min(95, w.hourly.relative_humidity_2m[j]) / 100; if (pm == null || i < 0 || j < 0 || k < 0) throw 0;
    const c = Math.min(...m.map(o => 1 - (1 - o.hourly.cloud_cover_low[k] / 100) * (1 - o.hourly.cloud_cover_mid[k] / 100))), t = ktm.getUTCMinutes(); live = { b: pm * D.A * ((1 - rh) / .6) ** -D.G, c, pm: Math.round(pm), h: use - 7, doy: (Date.now() - T0) / 864e5, title: `Kathmandu, ${h % 12 || 12}:${String(t).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`, note: dark ? `It is dark there now. This is ${back ? 'yesterday' : 'today'} at 5 PM, estimated.` : 'Estimated for this hour.' }; show();
  } catch { $('#what').textContent = 'The live estimate did not arrive. Check your connection and try again.'; } b.disabled = false; b.textContent = 'Right now'; };

// ---- begin: thick air, then the evening of a clear day comes through ----
$('#range').textContent = `Judging the haze a little more or less strictly moves the days they came out between ${D.range[0].map(num).join(' and ')}, and the days the air hid them between ${D.range[1].map(num).join(' and ')}.`;
await Promise.all([document.fonts.load('21px Rozha', '2'), document.fonts.load('15px Mukta')]); let lastW = innerWidth; addEventListener('resize', () => { dirty = true; if (innerWidth !== lastW) { lastW = innerWidth; years(); } });
try { view = await range(cv, D); } catch (e) { console.error(e); } years(); slow = .55; day = dayOf(document.querySelector('[data-day]').dataset.day); hour = 10; if (matchMedia('(max-width:700px)').matches) face = 46.2; show(still || document.hidden);
if (view) { draw(); requestAnimationFrame(t => { last = t; frame(t); }); new IntersectionObserver(async (e, o) => { if (!e.some(x => x.isIntersecting)) return; o.disconnect(); wall = await range(plate, D); years(); }, { rootMargin: '900px' }).observe(yc); } else $('#what').textContent = 'This browser cannot draw the view. The words and dates still work.';
window.himal = { D, judge, pick, years, get state() { return { day, hour, keep, sums, live, cur: { ...cur }, face, playing }; }, look: v => { face = v; toward = null; dirty = true; }, set: o => { Object.assign(cur, o); Object.assign(aim, o); draw(); }, cv, plate };
