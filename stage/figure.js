/* AITeatro · figure.js · Out of the twelve measures that a mind of the house took of a guest, the outline of
   its shadow is sewn.
   The measures are the mind's. The cut is ours: pilgrims, messengers, those whom somebody sent. */
(function(g) {
'use strict';
// u = sideways (m), t = down from the crown of the head (m)
const SW = 128;
const SH = 208;
const U0 = -.80;
const U1 = .80;
const T0 = -.36;
const T1 = 2.10;
const SITTING = 1.300;
const STANDING = 1.735;
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
const mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * .25;
};
const ellipse = (x, y, cx, cy, rx, ry) => {
  const p = (x - cx) / rx;
  const q = (y - cy) / ry;
  const k0 = Math.hypot(p, q);
  const k1 = Math.hypot(p / rx, q / ry);
  return k1 < 1e-6 ? -Math.min(rx, ry) : k0 * (k0 - 1) / k1;
};
const section = (x, y, ax, ay, bx, by, ra, rb) => {
  const px = x - ax;
  const py = y - ay;
  const dx = bx - ax;
  const dy = by - ay;
  const h = cl((px * dx + py * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(px - dx * h, py - dy * h) - mix(ra, rb, h);
};
// a smooth curve through the points [t,w], without overshoot
function curve(b) {
  const n = b.length;
  const h = [];
  const s = [];
  const m = [];
  for (let i = 0; i < n - 1; i++) {
    h[i] = b[i + 1][0] - b[i][0];
    s[i] = (b[i + 1][1] - b[i][1]) / h[i];
  }
  m[0] = s[0];
  m[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++)
    m[i] = s[i - 1] * s[i] <= 0 ?
        0 :
        3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / s[i - 1] + (h[i] + 2 * h[i - 1]) / s[i]);
  return t => {
    if (t <= b[0][0]) return b[0][1];
    if (t >= b[n - 1][0]) return b[n - 1][1];
    let i = 0;
    while (t > b[i + 1][0]) i++;
    const x = (t - b[i][0]) / h[i];
    const x2 = x * x;
    const x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * b[i][1] + (x3 - 2 * x2 + x) * h[i] * m[i] +
        (-2 * x3 + 3 * x2) * b[i + 1][1] + (x3 - x2) * h[i] * m[i + 1];
  };
}
// m: 12 numbers, roughly between -2 and 2
function measures(m) {
  const s = i => Math.tanh((m[i] || 0) / 1.3);
  return {
    tall: s(0),
    head: 1 + .10 * s(1),
    tilt: .060 * s(2),
    shoulders: 1 + .20 * s(3),
    drop: s(4),
    crooked: .034 * s(5),
    cover: s(6),
    hat: cl((s(7) - .10) / .75, 0, 1),
    node: cl((s(8) - .15) / .70, 0, 1) * (1 - cl((s(7) - .10) / .35, 0, 1)),
    tip: cl((-s(8) - .05) / .75, 0, 1) * (1 - cl((s(7) - .10) / .35, 0, 1)),
    cloak: s(9),
    belt: s(10),
    burden: s(11)
  };
}
function outline(m, sits) {
  const p = measures(m);
  const d = new Float32Array(SW * SH);
  // t at the level of the seat
  const crown = (sits ? SITTING + .050 * p.tall : STANDING + .085 * p.tall);
  const ts = crown - .46;
  const hr = .086 * p.head;
  const hy = .103 * p.head;
  const hx = p.tilt;
  const hc = hy;
  const veil = Math.max(0, -p.cover);
  const bare = Math.max(0, p.cover);  // veil | bare neck
  const n0 = 2 * hy - .012;
  const w = p.shoulders;
  const sp = .5 + .5 * p.drop;                       // sp 0 level … 1 drooping
  const neck = mix(.060, .052, bare) + .056 * veil;  // half the width of the neck
  const T = n0 + .030 + .020 * bare;                 // where the neck breaks into the shoulders
  const plain = [
    [n0 - .03, neck * .98], [T - .012, neck * 1.04], [T + .030, mix(.118, .088, sp) * w + .022 * veil],
    [T + .070, mix(.186, .138, sp) * w + .012 * veil], [T + .125, mix(.212, .183, sp) * w],
    [T + .20, .212 * w], [T + .34, .218 * w], [T + .47, (.207 - .020 * p.belt) * w]
  ];
  let L;
  if (sits)
    L = curve([
      ...plain, [ts - .055, .214 * mix(1, w, .5)], [ts + .020, .222], [ts + .070, .205], [ts + .125, .118],
      [ts + .20, .100], [crown - .075, .088], [crown - .030, .108], [crown + .02, .112]
    ]);
  else
    L = curve([
      ...plain, [1.02, (.206 - .012 * p.belt) * mix(1, w, .6)], [1.30, .226 + .020 * p.cloak],
      [1.58, .248 + .040 * p.cloak], [1.76, .268 + .055 * p.cloak], [2.1, .29 + .06 * p.cloak]
    ]);
  const W = new Float32Array(SH);
  const G = new Float32Array(SH);
  for (let j = 0; j < SH; j++) {
    const t = T0 + (j + .5) / SH * (T1 - T0);
    W[j] = L(t);
    G[j] = 1 / Math.sqrt(1 + ((L(t + .004) - L(t - .004)) / .008) ** 2);
  }
  const sy = hc - hy * .30;
  const br = hr + .135 * p.hat;  // the brim of the hat
  for (let j = 0; j < SH; j++) {
    const t = T0 + (j + .5) / SH * (T1 - T0);
    for (let i = 0; i < SW; i++) {
      const u = U0 + (i + .5) / SW * (U1 - U0);
      let q = ellipse(u, t, hx, hc, hr, hy);
      if (veil > 0)
        q = smin(q, ellipse(u, t, hx * .7, hc + .050, hr * (1 + .16 * veil), hy * (1.05 + .30 * veil)), .05);
      if (p.tip > 0)
        q = smin(
            q, section(u, t, hx * 1.6 + .012, hc - hy - .090 * p.tip, hx, hc - hy * .10, .007, hr * .93),
            .050);
      if (p.node > 0)
        q = smin(
            q, ellipse(u, t, hx * 1.35, hc - hy - .022 * p.node, .040 * p.node + .006, .032 * p.node + .005),
            .020);
      if (p.hat > 0) {
        let k =
            section(u, t + .35 * Math.abs(u - hx) * Math.abs(u - hx), hx - br, sy, hx + br, sy, .0100, .0100);
        k = smin(k, ellipse(u, t, hx, sy - .026, hr * 1.00, .050 + .030 * p.hat), .026);
        q = smin(q, k, .016);
      }
      const nk = T + .10;
      const cx = t < n0 ? hx * .8 : hx * .8 * cl(1 - (t - n0) / (nk - n0), 0, 1);
      const kv = p.crooked * Math.sign(u) * cl((Math.abs(u) - .06) / .10, 0, 1);
      const jj = cl((t + kv - T0) / (T1 - T0) * SH - .5, 0, SH - 1.001);
      const j0 = jj | 0;
      const f = jj - j0;
      const ww = W[j0] * (1 - f) + W[j0 + 1] * f;
      const gg = G[j0] * (1 - f) + G[j0 + 1] * f;
      let b = (Math.abs(u - cx) - ww) * gg;
      if (t < n0 - .03) b = Math.max(b, Math.hypot(Math.max(0, Math.abs(u - cx) - ww), n0 - .03 - t));
      if (Math.abs(p.burden) > .30) {
        const z = (Math.abs(p.burden) - .30) / .70;
        b = smin(
            b,
            ellipse(
                u, t, Math.sign(p.burden) * (.165 * w + .02 * z), T + .30, .055 + .085 * z, .10 + .09 * z),
            .05);
      }
      d[j * SW + i] = -smin(q, b, .030);  // positive inside
    }
  }
  return d;
}
g.FIGURE = {
  SW,
  SH,
  U0,
  U1,
  T0,
  T1,
  measures,
  outline,
  SITTING,
  STANDING,
  crown: (m, s) => s ? SITTING + .050 * measures(m).tall : STANDING + .085 * measures(m).tall
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
