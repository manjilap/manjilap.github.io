import { land } from './shade.js'; import { sun } from './sun.js';
const $ = q => document.querySelector(q), NP = 5.75 * 36e5, DAY = 864e5, still = matchMedia('(prefers-reduced-motion: reduce)').matches, fmt = (h) => { h = Math.round(h * 60) / 60; const H = Math.floor(h + 1e-6) % 24, m = Math.round((h - Math.floor(h + 1e-6)) * 60) % 60; return `${H % 12 || 12}:${String(m).padStart(2, '0')}`; }, ap = h => (h + 1 / 120) % 24 < 12 ? 'AM' : 'PM';
const nowNP = () => { const t = Date.now() + NP; return { day: Math.floor(t / DAY) * DAY - NP, h: t % DAY / 36e5 }; }, Y = new Date(Date.now() + NP).getUTCFullYear(), first = Date.UTC(Y, 0, 1) - NP;
const S = { day: nowNP().day, h: 15.75, to: null, play: false }, nice = d => new Date(d + NP).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const map = $('#map'), hour = $('#hour'), dayIn = $('#day'), ctx = map.getContext('2d'); let L, view, dirty = true, rise = 6, set = 18;
const edges = (d) => { let a, b; for (let h = 3; h < 21; h += 1 / 60) { const up = sun(d + h * 36e5, 27.9561, 86.3368).el > -.83; if (up && a === undefined) a = h; if (up) b = h; } return [a, b]; };
function fit() { const r = map.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2); map.width = Math.round(r.width * dpr); map.height = Math.round(r.height * dpr); const mc = Math.max(15200 / r.width, 11 );
  const m = Math.min(mc, 30000 / r.height); view = { w: map.width, h: map.height, dpr, mpp: m / dpr, x: 860 * 30 - 3500, y: 560 * 30 + 300, css: m, r }; const X = x => (x - view.x) / m + r.width / 2, Z = y => (y - view.y) / m + r.height / 2; $('#line').style.left = X(860 * 30 - 8535) - 1.5 + 'px'; $('#peak').style.left = X(860 * 30) + 'px'; $('#peak').style.top = Z(560 * 30) + 'px'; dirty = true; }
let told = '';
function say() {
  $('#time').innerHTML = `${fmt(S.h)}<small>${ap(S.h)}</small>`; $('#date').textContent = `In Nepal, ${nice(S.day)}`; hour.value = S.h; hour.setAttribute('aria-valuetext', `${fmt(S.h)} ${ap(S.h)}`); dayIn.setAttribute('aria-valuetext', nice(S.day));
  let s; if (S.h < rise - .25 || S.h > set) s = `The mountain is dark. ${S.h < 12 ? 'Today' : 'Tomorrow'} the first sun touches it at about ${fmt(rise)} AM, and the lines show where the light will go, quarter hour by quarter hour.`;
  else { const a = L.half ? Math.round(L.area(S.h, .25)) : 0; s = `When India’s clocks say ${fmt(S.h)} too, fifteen minutes later, the edge of the shadow will have crossed <b>the red</b>: <b>${a} square kilometres</b> of this sheet.`; }
  if (s !== told) $('#say').innerHTML = told = s; }
function newDay(d, fine) { S.day = d; dayIn.value = Math.round((d - first) / DAY); [rise, set] = edges(d); L.start(d, fine); dirty = true; }
let last = 0, slow = 0;
function frame(t) { requestAnimationFrame(frame); const dt = Math.min(.1, (t - last) / 1000); last = t; if (document.hidden) return;
  if (S.play) { S.h += dt * 1.05; if (S.h > set + .3) { S.h = rise - .3; } S.to = null; dirty = true; } else if (S.to !== null) { const d = S.to - S.h; S.h += d * Math.min(1, dt * 2.6); if (Math.abs(d) < .004) { S.h = S.to; S.to = null; } dirty = true; }
  if (L.busy()) { if (L.work(innerWidth < 860 ? 3 : 7) === 1) L.read(); dirty = true; }
  if (dirty) { dirty = false; draw(); } }
function draw() { ctx.drawImage(L.draw({ ...view, now: S.h, span: .25 }), 0, 0); say(); }
function to(h) { if (still || document.hidden) { S.h = h; S.to = null; } else S.to = h; dirty = true; }
const stop = () => { S.play = false; $('#play').textContent = 'Play the day'; $('#play').classList.remove('on'); };
hour.oninput = () => { stop(); S.to = null; S.h = +hour.value; dirty = true; };
dayIn.oninput = () => { newDay(first + dayIn.value * DAY, false); }; dayIn.onchange = () => newDay(first + dayIn.value * DAY, true);
$('#now').onclick = () => { stop(); const n = nowNP(); newDay(n.day, true); to(n.h); };
$('#play').onclick = () => { S.play = !S.play; if (S.play && S.h > set) S.h = rise - .2; $('#play').textContent = S.play ? 'Stop' : 'Play the day'; $('#play').classList.toggle('on', S.play); };
map.onkeydown = e => { const k = { ArrowLeft: -.25, ArrowRight: .25 }[e.key]; if (k) { e.preventDefault(); stop(); to(Math.max(0, Math.min(23.99, (S.to ?? S.h) + k))); } };
let drag = null; map.onpointerdown = e => { drag = { x: e.clientX, h: S.h, id: e.pointerId }; map.setPointerCapture(e.pointerId); stop(); };
map.onpointermove = e => { const r = map.getBoundingClientRect(), tip = $('#tip'); if (drag) { S.to = null; S.h = Math.max(4.5, Math.min(19.5, drag.h + (e.clientX - drag.x) / r.width * 9)); dirty = true; tip.hidden = true; return; } if (e.pointerType === 'touch') return;
  const a = L.at(view.x + (e.clientX - r.left - r.width / 2) * view.css, view.y + (e.clientY - r.top - r.height / 2) * view.css); if (!a) return tip.hidden = true; tip.hidden = false; tip.textContent = a.sum < .4 ? 'No sun here all day' : `Sun here ${fmt(a.up)} ${ap(a.up)} to ${fmt(a.down)} ${ap(a.down)}`; const x = e.clientX - r.left, w = tip.offsetWidth + 22; tip.style.left = Math.min(x, r.width - w - 8) + 'px'; tip.style.top = Math.min(e.clientY - r.top, r.height - 60) + 'px'; };
map.onpointerup = map.onpointercancel = () => drag = null; map.onpointerleave = () => $('#tip').hidden = true;

// where the tip of the summit's shadow would fall at a clock's noon, on a level sheet one kilometre lower: metres east, metres north
const tipAt = t => { const s = sun(t, 27.9561, 86.3368), a = s.az * Math.PI / 180, l = 1000 / Math.tan(s.el * Math.PI / 180); return [-Math.sin(a) * l, -Math.cos(a) * l]; };
const ec = $('#eight'), ex = ec.getContext('2d'), P = [5.75, 5.5].map(o => Array.from({ length: 365 }, (_, d) => tipAt(Date.UTC(Y, 0, 1 + d) + (12 - o) * 36e5)));
function eight() { const r = ec.getBoundingClientRect(), q = Math.min(devicePixelRatio || 1, 2), wide = r.width > r.height, d = +$('#eday').value, long = wide ? r.width : r.height, k = (long - (wide ? 170 : 120)) / 1200, e0 = 38; ec.width = r.width * q; ec.height = r.height * q; ex.scale(q, q); ex.clearRect(0, 0, r.width, r.height);
  const at = ([e, n]) => wide ? [r.width - 70 - (n - 65) * k, r.height / 2 - (e - e0) * k] : [r.width / 2 + (e - e0) * k, r.height - 60 - (n - 65) * k];
  ex.globalCompositeOperation = 'multiply'; for (const [c, col] of [[0, '#0a2c8e'], [1, '#dd0c33']]) { ex.fillStyle = col; P[c].forEach((p, i) => { const [x, y] = at(p); ex.beginPath(); ex.arc(x, y, i === d ? Math.max(9, k * 15) : Math.max(1.6, k * (new Date(Date.UTC(Y, 0, 1 + i)).getUTCDate() === 1 ? 5.4 : 3)), 0, 7); ex.fill(); }); } ex.globalCompositeOperation = 'source-over';
  ex.font = `700 ${wide ? 17 : 15}px Anek`; ex.textBaseline = 'middle'; for (let m = 0; m < 12; m++) { const i = Math.round((Date.UTC(Y, m, 1) - Date.UTC(Y, 0, 1)) / DAY), a = at(P[0][i]), b = at(P[1][i]), east = P[0][i][0] < P[0][(i + 182) % 365][0] ? 1 : 0, first = P[0][i][0], lo = high(Date.UTC(Y, m, 1)) > 12; const name = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m], late = m === 6 || m === 7 || m === 0 || m === 1 || m === 2 || m === 3; ex.fillStyle = late ? '#0a2c8e' : '#dd0c33'; if (wide) { ex.textAlign = 'center'; const p = late ? a : b; ex.fillText(name, p[0], p[1] + (late ? 1 : -1) * Math.max(18, k * 15)); } else { ex.textAlign = late ? 'right' : 'left'; const p = late ? a : b; ex.fillText(name, p[0] + (late ? -12 : 12), p[1]); } }
  const t = Date.UTC(Y, 0, 1 + d), hi = high(t), m = Math.round((hi - 12) * 60), dist = Math.hypot(P[0][d][0] - P[1][d][0], P[0][d][1] - P[1][d][1]); $('#esay').innerHTML = `<b>${nice(t - NP + 36e5)}.</b> The sun is highest at ${fmt(hi)}, ${m === 0 ? 'right on time' : `${Math.abs(m)} minute${Math.abs(m) === 1 ? '' : 's'} ${m > 0 ? 'late' : 'early'}`}. By <b>India’s clock</b> the noon mark would lie ${Math.round(dist)} metres away.`; $('#eday').setAttribute('aria-valuetext', nice(t)); }
function high(t) { let b = 0, best = -9; for (let m = 660; m < 780; m++) { const e = sun(t - NP + m * 6e4, 27.9561, 86.3368).el; if (e > best) best = e, b = m; } return b / 60; }
$('#eday').oninput = eight;

// the rows
const C = [['Kathmandu', 'Asia/Kathmandu', 27.7, 85.3], ['Doha', 'Asia/Qatar', 25.3, 51.5], ['Dubai', 'Asia/Dubai', 25.2, 55.3], ['Kuala Lumpur', 'Asia/Kuala_Lumpur', 3.1, 101.7], ['Seoul', 'Asia/Seoul', 37.6, 127], ['Sydney', 'Australia/Sydney', -33.9, 151.2], ['London', 'Europe/London', 51.5, -.1], ['New York', 'America/New_York', 40.7, -74]];
const off = (tz, t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, +x.value])); return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(t / 6e4) * 6e4) / 9e5) / 4; };
const rows = $('#rows'); rows.innerHTML = C.map(([n]) => `<div class="row"><p><b>${n}</b><span></span></p><canvas aria-hidden="true"></canvas></div>`).join('') + '<div class="row"><p></p><div class="hours"><span>12 AM</span><span style="left:25%">6 AM</span><span style="left:50%">12 PM</span><span style="left:75%">6 PM</span><span style="left:100%">12 AM</span></div></div>';
function calls() { const t = Date.now(), n = nowNP(); C.forEach(([, tz, la, lo], i) => { const o = off(tz, t), el = rows.children[i], cv = el.querySelector('canvas'), r = cv.getBoundingClientRect(), q = Math.min(devicePixelRatio || 1, 2), g = cv.getContext('2d'); cv.width = r.width * q; cv.height = r.height * q; const lh = (n.h + o - 5.75 + 48) % 24, df = o - 5.75, D = Math.abs(df);
    el.querySelector('span').textContent = `${fmt(lh)} ${ap(lh)}` + (i ? `, ${Math.floor(D)} h ${D % 1 ? D % 1 * 60 + ' min ' : ''}${df < 0 ? 'behind' : 'ahead'}` : ', home');
    for (let x = 0; x < cv.width; x++) { const h = x / cv.width * 24, e = sun(n.day + h * 36e5, la, lo).el, l = (h + df + 48) % 24, k = Math.max(0, Math.min(1, (e + 9) / 9)); g.fillStyle = `rgb(${10 + 232 * k},${44 + 201 * k},${142 + 103 * k})`; g.fillRect(x, 0, 1, cv.height); if (i && h >= 7 && h < 22 && l >= 7 && l < 22) { g.fillStyle = '#dd0c33'; g.fillRect(x, cv.height * .36, 1, cv.height * .28); } }
    g.fillStyle = '#dd0c33'; g.fillRect(n.h / 24 * cv.width - 1.5 * q, 0, 3 * q, cv.height); g.fillStyle = '#fff'; g.fillRect(n.h / 24 * cv.width + 1.5 * q, 0, 2 * q, cv.height); }); }

try { L = await land(); fit(); const n = nowNP(); newDay(n.day, true); const day = n.h > rise && n.h < set; S.h = still || document.hidden ? (day ? n.h : 15.75) : rise + 1.6; if (document.hidden) { while (L.work(20) < 1); L.read(); } S.to = day ? n.h : 15.75; draw(); requestAnimationFrame(frame); addEventListener('resize', () => { fit(); }); window.minet = { S, L, view: () => view, draw, newDay }; }
catch (e) { console.error(e); $('#none').hidden = false; $('#time').textContent = '5:45'; }
$('#eday').value = Math.round((nowNP().day - first) / DAY); document.fonts.load('700 17px Anek').then(eight, eight); addEventListener('resize', () => { eight(); calls(); }); calls(); setInterval(calls, 3e4);
