// Tissue paper and bamboo.
export const PAPER = { pink: '#ee0a72', sun: '#ffc60a', leaf: '#00a45c', fire: '#ff4b1f', milk: '#fff3dc', plum: '#6a1b9a', red: '#d8102f', sea: '#00b2c8' };
const K = Object.keys(PAPER), rnd = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
export function design(seed) { const r = rnd(seed * 7919 + 13), a = K[Math.floor(r() * K.length)]; let b, c; do b = K[Math.floor(r() * K.length)]; while (b === a || (a === 'pink' && b === 'red') || (a === 'red' && (b === 'pink' || b === 'fire')) || (a === 'fire' && b === 'red')); do c = K[Math.floor(r() * K.length)]; while (c === a || c === b); return { a: PAPER[a], b: PAPER[b], c: PAPER[c], kind: Math.floor(r() * 9) }; }
const poly = (g, p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
// unit kite: nose up at (0,-1), wings at (+-.98,-.06), foot at (0,.92)
const N = [0, -1], W = [-.98, -.06], E = [.98, -.06], S = [0, .92], C = [0, -.06];
export function kite(g, x, y, s, turn, d, o = {}) {
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(s * (o.squash ?? 1), s); g.globalAlpha = o.alpha ?? 1; g.lineJoin = 'round';
  const tail = () => { poly(g, [[0, .74], [.27, 1.24], [0, 1.13], [-.27, 1.24]]); g.fillStyle = d.b; g.fill(); }; tail();
  const out = () => { g.beginPath(); g.moveTo(...N); g.quadraticCurveTo(.5, -.56, ...E); g.lineTo(...S); g.lineTo(...W); g.quadraticCurveTo(-.5, -.56, ...N); g.closePath(); };
  out(); g.fillStyle = d.a; g.fill(); if (!o.small || s > 7) { g.save(); out(); g.clip(); g.fillStyle = d.b;
    switch (d.kind) {
      case 0: g.fillRect(0, -1, 1, 2); break;
      case 1: g.fillRect(0, -1, 1, .94); g.fillRect(-1, -.06, 1, 1); break;
      case 2: for (const k of [-.62, -.06, .5]) { poly(g, [[-1.1, k + .62], [0, k - .32], [1.1, k + .62], [1.1, k + .9], [0, k - .04], [-1.1, k + .9]]); g.fill(); } break;
      case 3: g.beginPath(); g.arc(0, -.1, .4, 0, 7); g.fill(); g.fillStyle = d.c; g.beginPath(); g.arc(0, -.1, .2, 0, 7); g.fill(); break;
      case 4: g.fillRect(-.2, -1, .4, 2); g.fillStyle = d.c; g.fillRect(-1, -.2, 2, .28); break;
      case 5: poly(g, [N, [.36, -.06], S, [-.36, -.06]]); g.fill(); break;
      case 6: for (const q of [-1, 1]) { g.beginPath(); g.arc(q * .4, -.14, .2, 0, 7); g.fill(); } poly(g, [[-1, .3], [1, .3], [0, .95]]); g.fill(); break;
      case 7: poly(g, [W, C, S]); g.fill(); poly(g, [N, C, E]); g.fill(); g.fillStyle = d.c; g.beginPath(); g.arc(0, -.06, .19, 0, 7); g.fill(); break;
      case 8: g.beginPath(); g.arc(0, -.16, .43, 0, 7); g.arc(.0, -.34, .4, 0, 7, true); g.fill('evenodd'); poly(g, [[-1, .36], [1, .36], [1, .5], [-1, .5]]); g.fill(); break; }
    if (s > 9) { // the sun comes through; paper doubles at the glued edge and creases a little
      const c = Math.cos(-turn - 2.3), n = Math.sin(-turn - 2.3), l = g.createLinearGradient(c, n, -c, -n); l.addColorStop(0, 'rgba(255,250,225,.55)'); l.addColorStop(.5, 'rgba(255,255,255,.08)'); l.addColorStop(1, 'rgba(30,0,60,.26)'); g.fillStyle = l; g.fillRect(-1, -1.1, 2, 2.2);
      g.strokeStyle = 'rgba(40,0,30,.14)'; g.lineWidth = .1; out(); g.stroke(); g.lineWidth = .012; g.strokeStyle = 'rgba(255,255,255,.28)'; for (const [a, b] of [[-.7, .1], [-.42, -.45], [.35, .5], [.62, -.2], [-.2, .55]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(a * .3 + .1, b * .2 - .1); g.stroke(); } }
    g.restore(); }
  if (s > 7) { g.strokeStyle = '#4a2413'; g.lineCap = 'round'; g.lineWidth = .05; g.beginPath(); g.moveTo(...N); g.lineTo(0, 1.02); g.stroke(); g.lineWidth = .038; g.beginPath(); g.moveTo(...W); g.quadraticCurveTo(0, -.92, ...E); g.stroke(); }
  g.restore(); }
