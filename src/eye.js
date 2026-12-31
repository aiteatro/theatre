// AITeatro · eye.js · What the house takes from a mind: in which direction a guest deviates from the others,
// after each of the 28 layers.
import {D, LAYERS} from './mind.js';
const round = (x, n) => Math.round(x * n) / n;
export const SHARPNESS = 12;  // how fast the light narrows when a mind begins to be sure
export class Eye {
  constructor(buf) {
    const f = new Float32Array(buf);
    const o = 64 + 13 * D + 16;
    this.threshold = f[56];
    this.norm = {S: f.subarray(0, LAYERS), V: f.subarray(LAYERS, 2 * LAYERS)};
    this.middle = f.subarray(64, 64 + D);
    this.axes = Array.from({length: 12}, (_, i) => f.subarray(64 + D * (1 + i), 64 + D * (2 + i)));
    this.widths = f.subarray(64 + 13 * D, 64 + 13 * D + 12);
    this.mu = {S: f.subarray(o, o + LAYERS * D), V: f.subarray(o + LAYERS * D, o + 2 * LAYERS * D)};
  }
  /* r: what both minds have read. h = what the stage may see, v = what only the house remembers:
    p = where the finished mind points (a unit direction), c = the directions after each layer (8 bits), s =
    how far the mind has deviated by then (1 = as far as usual at the end) */
  measure(r, guest, bytes) {
    const h = {};
    const v = {};
    const t = new Float64Array(D);
    for (const k of 'SV') {
      const x = r[k].path;
      const mu = this.mu[k];
      const c = new Int8Array(LAYERS * D);
      const s = new Float32Array(LAYERS);
      const p = new Float32Array(D);
      for (let l = 0; l < LAYERS; l++) {
        const o = l * D;
        let q = 0;
        let m = 1e-12;
        for (let j = 0; j < D; j++) {
          const y = t[j] = x[o + j] - mu[o + j];
          q += y * y;
          const a = y < 0 ? -y : y;
          if (a > m) m = a;
        }
        q = Math.sqrt(q) || 1;
        s[l] = q / this.norm[k][LAYERS - 1];
        const z = 127 / m;
        for (let j = 0; j < D; j++) c[o + j] = Math.round(t[j] * z);
        if (l === LAYERS - 1)
          for (let j = 0; j < D; j++) p[j] = t[j] / q;
      }
      h['npb' + k] = guest > 1 ? round(r[k].nll / bytes, 1000) : 0;
      h['m' + k] = this.axes.map((o, i) => {
        let a = 0;
        for (let j = 0; j < D; j++) a += (p[j] - this.middle[j]) * o[j];
        return round(a / this.widths[i], 1000);
      });
      v['p' + k] = p;
      v['c' + k] = c;
      v['s' + k] = s;
    }
    return {h, v};
  }
  /* the law: whom the newcomer is most like. sitting: six records v (or null) */
  whom(v, sitting, k) { return this.nearest(v, sitting, k).i; }
  // lead: by how much the nearest one is nearer than the second (zero = a tie, nothing is concluded from it)
  nearest(v, sitting, k) {
    let b = 0;
    let m = -9;
    let d = -9;
    sitting.forEach((w, i) => {
      if (!w) return;
      const a = v['p' + k];
      const q = w['p' + k];
      let s = 0;
      for (let j = 0; j < D; j++) s += a[j] * q[j];
      if (s > m) {
        d = m;
        m = s;
        b = i;
      } else if (s > d) d = s;
    });
    return {i: b, lead: m - d};
  }
  /* hesitation: after each layer, with what share the mind would already point at whom (percent, 28 × 6). At
     the beginning all are equal. */
  hesitation(v, sitting, k) {
    const out = [];
    for (let l = 0; l < LAYERS; l++) {
      const o = l * D;
      const a = v['c' + k];
      const e = sitting.map(w => {
        if (!w) return -1e9;
        const b = w['c' + k];
        let s = 0;
        let p = 0;
        let q = 0;
        for (let j = o; j < o + D; j++) {
          s += a[j] * b[j];
          p += a[j] * a[j];
          q += b[j] * b[j];
        }
        return SHARPNESS * v['s' + k][l] * s / Math.sqrt(p * q || 1);
      });
      const m = Math.max(...e);
      const w = e.map(x => Math.exp(x - m));
      const z = w.reduce((x, y) => x + y);
      for (const x of w) out.push(Math.round(100 * x / z));
    }
    return out;
  }
}
