/* AITeatro · picture.js · Puts the light of the stage and the shadows of the guests together. No graphics
   card, point by point. */
(function(g) {
'use strict';
const {SW, SH, U0, U1, T0, T1} = g.FIGURE;
const ss = (a, b, x) => {
  x = (x - a) / (b - a);
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
};
const REACH = {
  A: [1.75, 1.85, 1.75, 1.35, 1, 1],
  B: [1.75, 1, 1, 1.35, 1.75, 1.85]
};
class Picture {
  // shot: SCENE.shots[..] with W, H; maps: {Ad, Bd, Ai, Bi} Float32Array W*H
  constructor(shot, maps, chairs, lamps) {
    this.z = shot;
    const W = this.W = shot.W;
    const H = this.H = shot.H;
    this.m = maps;
    this.st = chairs;
    this.L = lamps;
    this.k = g.SCENE.camera(shot);
    const n = W * H;
    this.VA = new Float32Array(n).fill(1);
    this.VB = new Float32Array(n).fill(1);
    this.FA = null;
    this.FB = null;
    // the floor: the depth of a row and the width of one point
    this.rz = new Float32Array(H);
    this.rx = new Float32Array(H);
    const c = this.k;
    for (let y = 0; y < H; y++) {
      const q = (H - 2 * (y + .5)) / H * c.tan + c.sy;
      const dy = c.F[1] + c.U[1] * q;
      const dz = c.F[2] + c.U[2] * q;
      if (dy > -1e-4) {
        this.rz[y] = NaN;
        continue;
      }
      const t = -c.o[1] / dy;
      this.rz[y] = c.o[2] + dz * t;
      this.rx[y] = 2 / H * c.tan * t;
    }
    this.colours = {warm: [1.0, .60, .27], cold: [.42, .66, 1.0]};
    this.expo = 2;
    this.strength = [1, 1];
    this.narrow = [0, 0];
    this.pix = new Uint8ClampedArray(n * 4).fill(255);
    this.p32 = new Uint32Array(this.pix.buffer);
    this.grain = new Float32Array(65536);
    let s = 2463534242;
    const rnd = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
    for (let i = 0; i < 65536; i++) this.grain[i] = (rnd() + rnd() - 1) * 1.15 + .5;
    this._wood();
    this._lut();
    this.guests = {A: [], B: []};
    this.version = 1;
    this.row = new Uint32Array(H);
    this.phase = 0;
  }
  // brightness -> colour through the bits of the number, without roots
  _lut() {
    const f = new Float32Array(1);
    const u = new Uint32Array(f.buffer);
    f[0] = 2 ** -20;
    this.b0 = u[0] >>> 15;
    f[0] = 8;
    const N = (u[0] >>> 15) - this.b0;
    this.LN = N;
    this.lut = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      u[0] = ((i + this.b0) << 15) | 0x4000;
      const c0 = 1 - Math.exp(-f[0] * this.expo);
      const c = Math.pow(c0, 1 / 2.2);
      this.lut[i] = 1.2 + 252.4 * (c * .6 + .4 * c * c * (3 - 2 * c));
    }
    this.lut[0] = 1.2;
  }
  // the points of the picture that show the wood of a chair: their position in space
  _wood() {
    const {W, H, k: c} = this;
    const C = g.CHAIR;
    this.wood = [];
    this.isWood = new Uint8Array(W * H);
    this.st.forEach((s, n) => {
      let x0 = 1e9;
      let x1 = -1e9;
      let y0 = 1e9;
      let y1 = -1e9;
      for (const a of [-.26, .26])
        for (const b of [-.26, .34])
          for (const h of [0, 1.04]) {
            const x = s.x + a * s.oz + b * s.ox;
            const z = s.z - a * s.ox + b * s.oz;
            const p = g.SCENE.project(c, x, h, z);
            x0 = Math.min(x0, p[0]);
            x1 = Math.max(x1, p[0]);
            y0 = Math.min(y0, p[1]);
            y1 = Math.max(y1, p[1]);
          }
      x0 = Math.max(0, Math.floor(x0) - 1);
      x1 = Math.min(W - 1, Math.ceil(x1) + 1);
      y0 = Math.max(0, Math.floor(y0) - 1);
      y1 = Math.min(H - 1, Math.ceil(y1) + 1);
      const id = [];
      const px = [];
      const py = [];
      const pz = [];
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const qx = (2 * (x + .5) - W) / H * c.tan;
          const q = (H - 2 * (y + .5)) / H * c.tan + c.sy;
          const dx = qx;
          const dy = c.F[1] + c.U[1] * q;
          const dz = c.F[2] + c.U[2] * q;
          const l = Math.hypot(dx, dy, dz);
          const t = C.hit(s, c.o, [dx / l, dy / l, dz / l]);
          if (t > 0 && !this.isWood[y * W + x]) {
            id.push(y * W + x);
            px.push(c.o[0] + dx / l * t);
            py.push(c.o[1] + dy / l * t);
            pz.push(c.o[2] + dz / l * t);
          }
        }
      for (const i of id) this.isWood[i] = n + 1;
      this.wood.push({
        id: new Int32Array(id),
        x: new Float32Array(px),
        y: new Float32Array(py),
        z: new Float32Array(pz)
      });
    });
  }
  // the footprint of a shadow: from where to where in each row, and which chairs it touches
  footprint(h, L) {
    const {W, H, rz, rx} = this;
    const wx = h.x - L[0];
    const wz = h.z - L[2];
    const D = Math.hypot(wx, wz);
    const ex = wx / D;
    const ez = wz / D;
    const top = Math.min(L[1] - .5, h.crown + .17);
    const U = (h.wide || .37) + Math.abs(h.tilt || 0);
    const sm = D * L[1] / (L[1] - top);
    const s0 = D - (h.base > 0 ? .17 : 0);
    const a = new Int16Array(H);
    const b = new Int16Array(H);
    let y0 = H;
    let y1 = 0;
    // x of the world, seen from the lamp
    for (let y = 0; y < H; y++) {
      const z = rz[y];
      if (z !== z) continue;
      const w = rx[y];
      const Z = z - L[2];
      let lo = -1e9;
      let hi = 1e9;
      const cut = (k, c) => { /* k*X<=c */
                              if (k > 1e-9) hi = Math.min(hi, c / k);
                              else if (k < -1e-9) lo = Math.max(lo, c / k);
                              else if (c < 0) hi = -1e9;
      };
      cut(-ex, Z * ez - s0);
      cut(ex, sm - Z * ez);
      const f = U / D;
      cut(ez - f * ex, Z * ex + f * Z * ez);
      cut(-ez - f * ex, -Z * ex + f * Z * ez);
      if (lo >= hi) continue;
      const x0 = Math.max(0, Math.floor((lo + L[0]) / w + W / 2 - 1.5));
      const x1 = Math.min(W, Math.ceil((hi + L[0]) / w + W / 2 + 1.5));
      if (x0 >= x1) continue;
      a[y] = x0;
      b[y] = x1;
      if (y < y0) y0 = y;
      y1 = y + 1;
    }
    const k = [];
    this.st.forEach((s, i) => {
      const px = s.x - L[0];
      const pz = s.z - L[2];
      const sp = px * ex + pz * ez;
      const q = Math.abs(px * ez - pz * ex) * D / Math.max(sp, 1e-3);
      if (sp > D - .45 && sp < sm + .45 && q < U + .42) k.push(i);
    });
    return {a, b, y0, y1, k, D, ex, ez};
  }
  _row(V, h, L, q, y, x0, x1) {
    if (y < q.y0 || y >= q.y1) return;
    x0 = Math.max(x0, q.a[y]);
    x1 = Math.min(x1, q.b[y]);
    if (x0 >= x1 || !(h.presence > 0)) return;
    const {W, isWood} = this;
    const {D, ex, ez} = q;
    const Ly = L[1];
    const sd = h.sdf;
    const lr = this.L.r * 1.1;
    const pr = h.presence;
    const ne = .005 + (h.blur || 0);
    const te = h.crown;
    const to = h.tilt || 0;
    const base = h.base || 0;
    const su = SW / (U1 - U0);
    const st = SH / (T1 - T0);
    const w = this.rx[y];
    const Z = this.rz[y] - L[2];
    let X = (x0 + .5 - W / 2) * w - L[0];
    let s = X * ex + Z * ez;
    let p = X * ez - Z * ex;
    const ds = w * ex;
    const dp = w * ez;
    let i = y * W + x0;
    for (let x = x0; x < x1; x++, i++, s += ds, p += dp) {
      if (isWood[i]) continue;
      if (s <= D) {
        if (base > 0 && s > D - .2) {
          const a = p / (.262 * base);
          const b = (D - s) / .150;
          const m = Math.sqrt(a * a + b * b);
          if (m < 1.06) {
            let v = (1.06 - m) / .12;
            v = v > 1 ? 1 : v * v * (3 - 2 * v);
            V[i] *= 1 - pr * base * v;
          }
        }
        continue;
      }
      const kk = D / s;
      const hh = Ly * (1 - kk);
      const t = te - hh;
      let u = kk * p;
      u -= to * (hh > .42 ? hh - .42 : 0);
      const fu = (u - U0) * su - .5;
      const ft = (t - T0) * st - .5;
      if (fu < 0 || ft < 0) continue;
      const iu = fu | 0;
      const it = ft | 0;
      if (iu >= SW - 1 || it >= SH - 1) continue;
      const a = fu - iu;
      const b = ft - it;
      const j = it * SW + iu;
      const d = (sd[j] * (1 - a) + sd[j + 1] * a) * (1 - b) + (sd[j + SW] * (1 - a) + sd[j + SW + 1] * a) * b;
      const soft = lr * (1 - kk) + ne;
      let v = (d + soft) / (2 * soft);
      if (v <= 0) continue;
      v = v >= 1 ? 1 : v * v * (3 - 2 * v);
      V[i] *= 1 - pr * v;
    }
  }
  // the shadow on the wood of one chair
  _chair(V, l, n) {
    const L = this.L[l];
    const K = this.wood[n];
    const N = K.id.length;
    for (let k = 0; k < N; k++) V[K.id[k]] = 1;
    const su = SW / (U1 - U0);
    const st = SH / (T1 - T0);
    const lr = this.L.r * 1.1;
    for (const h of this.guests[l]) {
      if (!(h.presence > 0) || !h.st_ || h.st_.k.indexOf(n) < 0) continue;
      const {D, ex, ez} = h.st_;
      const sd = h.sdf;
      const pr = h.presence;
      const ne = .005 + (h.blur || 0);
      const te = h.crown;
      const to = h.tilt || 0;
      for (let k = 0; k < N; k++) {
        const X = K.x[k] - L[0];
        const Y = K.y[k];
        const Z = K.z[k] - L[2];
        const s = X * ex + Z * ez;
        if (s <= D + .015) continue;
        const kk = D / s;
        const hh = L[1] + (Y - L[1]) * kk;
        const t = te - hh;
        let u = kk * (X * ez - Z * ex);
        u -= to * (hh > .42 ? hh - .42 : 0);
        const fu = (u - U0) * su - .5;
        const ft = (t - T0) * st - .5;
        if (fu < 0 || ft < 0 || fu >= SW - 1 || ft >= SH - 1) continue;
        const iu = fu | 0;
        const it = ft | 0;
        const a = fu - iu;
        const b = ft - it;
        const j = it * SW + iu;
        const d =
            (sd[j] * (1 - a) + sd[j + 1] * a) * (1 - b) + (sd[j + SW] * (1 - a) + sd[j + SW + 1] * a) * b;
        const soft = lr * (1 - kk) + ne;
        V[K.id[k]] *= 1 - pr * ss(-soft, soft, d);
      }
    }
  }
  // computes the shadows of lamp l again where something has moved (old and new footprints) and puts them
  // straight into the picture
  move(l, footprints, compose, area) {
    const V = l === 'A' ? this.VA : this.VB;
    const L = this.L[l];
    const W = this.W;
    let y0 = 1e9;
    let y1 = 0;
    const ks = new Set();
    for (const q of footprints) {
      if (q.y1 > q.y0) {
        if (q.y0 < y0) y0 = q.y0;
        if (q.y1 > y1) y1 = q.y1;
      }
      for (const k of q.k) ks.add(k);
    }
    for (const n of ks) {
      this._chair(V, l, n);
      if (compose) {
        const id = this.wood[n].id;
        for (let k = 0; k < id.length;) {
          const i = id[k];
          let m = k + 1;
          while (m < id.length && id[m] === i + (m - k)) m++;
          const y = (i / W) | 0;
          const x = i - y * W;
          this.composeRow(y, x, x + m - k);
          if (y < area[1]) area[1] = y;
          if (y >= area[3]) area[3] = y + 1;
          if (x < area[0]) area[0] = x;
          if (x + m - k > area[2]) area[2] = x + m - k;
          k = m;
        }
      }
    }
    const wd = this.isWood;
    for (let y = y0; y < y1; y++) {
      let a = 1e9;
      let b = 0;
      for (const q of footprints)
        if (y >= q.y0 && y < q.y1 && q.b[y] > q.a[y]) {
          if (q.a[y] < a) a = q.a[y];
          if (q.b[y] > b) b = q.b[y];
        }
      if (a >= b) continue;
      const o = y * W;
      for (let i = o + a, e = o + b; i < e; i++)
        if (!wd[i]) V[i] = 1;
      for (const h of this.guests[l])
        if (h.st_) this._row(V, h, L, h.st_, y, a, b);
      if (compose) {
        this.composeRow(y, a, b);
        if (a < area[0]) area[0] = a;
        if (b > area[2]) area[2] = b;
        if (y < area[1]) area[1] = y;
        if (y >= area[3]) area[3] = y + 1;
      }
    }
  }
  all() {
    for (const l of ['A', 'B']) {
      for (const h of this.guests[l]) h.st_ = this.footprint(h, this.L[l]);
      const V = l === 'A' ? this.VA : this.VB;
      V.fill(1);
      for (let n = 0; n < this.st.length; n++) this._chair(V, l, n);
      for (const h of this.guests[l])
        for (let y = h.st_.y0; y < h.st_.y1; y++) this._row(V, h, this.L[l], h.st_, y, 0, this.W);
    }
    this.version++;
  }
  // a spotlight: the lamp narrows to the chosen spots (a field of 1/4 size)
  /* w: how strong the spot is; k: a chair. A lamp hangs on one side and reaches the chairs on the other side with
     less light, so there it opens more: the chosen chair has to be the brightest place on the stage */
  field(l, points) {
    const L = this.L[l];
    const w = (this.W >> 2) + 2;
    const h = (this.H >> 2) + 2;
    const F = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const Y = Math.min(this.H - 1, y * 4);
      const z = this.rz[Y];
      for (let x = 0; x < w; x++) {
        let m = 0;
        if (z === z) {
          const X = (x * 4 + .5 - this.W / 2) * this.rx[Y];
          const bx = X - L[0];
          const by = -L[1];
          const bz = z - L[2];
          const bl = Math.sqrt(bx * bx + by * by + bz * bz);
          for (const b of points) {
            const ax = b.x - L[0];
            const ay = b.y - L[1];
            const az = b.z - L[2];
            const cx = (ay * bz - az * by);
            const cy = (az * bx - ax * bz);
            const cz = (ax * by - ay * bx);
            const d = Math.sqrt(cx * cx + cy * cy + cz * cz) / bl;
            m = Math.max(m, (b.w || 1) * (b.k === undefined ? 1 : REACH[l][b.k]) * ss(b.r * 1.6, b.r * .5, d));
          }
        }
        F[y * w + x] = m;
      }
    }
    return F;
  }
  _field(l, F) {
    if (l === 'A') this.FA = F;
    else this.FB = F;
    this.Fw = (this.W >> 2) + 2;
  }
  narrowTo(l, points) { this._field(l, this.field(l, points)); }
  // hesitation: the six chairs and the middle are separate rings of light, each with a brightness of its own
  circles(middle, spot) {
    if (!this._rings) {
      const r = this._rings = {A: [], B: []};
      for (const l of ['A', 'B']) {
        for (let k = 0; k < 6; k++) r[l].push(this.field(l, [spot(k)]));
        r[l].push(this.field(l, [middle]));
      }
      this._mixed = {A: new Float32Array(r.A[0].length), B: new Float32Array(r.A[0].length)};
    }
    return this._rings;
  }
  mix(l, glow) {
    const K = this._rings[l];
    const f = this._mixed[l];
    const n = f.length;
    f.set(K[6]);
    for (let k = 0; k < 6; k++) {
      const q = glow[k];
      const p = K[k];
      if (q > .01)
        for (let i = 0; i < n; i++) {
          const v = q * p[i];
          if (v > f[i]) f[i] = v;
        }
    }
    this._field(l, f);
  }
  lightChanged() { this.version++; }
  // composes at most a third of the rows at a time: the eye does not notice that slow changes of light come
  // in parts
  compose(share = 3) {
    const H = this.H;
    const v = this.version;
    const r = this.row;
    let pending = false;
    let done = 0;
    const f = this.phase = (this.phase + 1) % share;
    for (let y = 0; y < H; y++)
      if (r[y] !== v) {
        if (y % share === f || share === 1) {
          this.composeRow(y, 0, this.W);
          r[y] = v;
          done++;
        } else pending = true;
      }
    this.pending = pending;
    return done;
  }
  composeRow(y, x0, x1) {
    const {W, VA, VB, lut, grain, FA, FB} = this;
    const {Ad, Bd, Ai, Bi} = this.m;
    const sa = this.strength[0];
    const sb = this.strength[1];
    const [t0, t1, t2] = this.colours.warm;
    const [s0, s1, s2] = this.colours.cold;
    const b0 = this.b0;
    const M = this.LN;
    const ua = FA ? this.narrow[0] : 0;
    const ub = FB ? this.narrow[1] : 0;
    const fw = this.Fw;
    const TM = .10;
    const D = 1.30 - TM;
    const f = FF;
    const u = UU;
    const px = this.p32;
    const narrowed = ua > 0 || ub > 0;
    const E = 1e-6;
    let i = y * W + x0;
    const fy = (y >> 2) * fw;
    const yb = (y & 3) * .25;
    const d = 1 - yb;
    for (let x = x0; x < x1; x++, i++) {
      let A = (Ad[i] * VA[i] + Ai[i]) * sa;
      let B = (Bd[i] * VB[i] + Bi[i]) * sb;
      if (narrowed) {
        const j = fy + (x >> 2);
        const a = (x & 3) * .25;
        const c = 1 - a;
        if (ua > 0)
          A *= 1 +
              ua *
                  (TM - 1 +
                   D * ((FA[j] * c + FA[j + 1] * a) * d + (FA[j + fw] * c + FA[j + fw + 1] * a) * yb));
        if (ub > 0)
          B *= 1 +
              ub *
                  (TM - 1 +
                   D * ((FB[j] * c + FB[j + 1] * a) * d + (FB[j + fw] * c + FB[j + fw + 1] * a) * yb));
      }
      f[0] = A * t0 + B * s0 + E;
      f[1] = A * t1 + B * s1 + E;
      f[2] = A * t2 + B * s2 + E;
      let a = (u[0] >>> 15) - b0;
      let b = (u[1] >>> 15) - b0;
      let c = (u[2] >>> 15) - b0;
      if (a > M) a = M;
      if (b > M) b = M;
      if (c > M) c = M;
      const e = grain[i & 65535];
      px[i] = 0xff000000 | ((lut[c] + e) << 16) | ((lut[b] + e) << 8) | (lut[a] + e);
    }
  }
  whole() { return [0, 0, this.W, this.H]; }
}
const FF = new Float32Array(4);
const UU = new Uint32Array(FF.buffer);
/* the chair, needed to tell which point of the picture is wood (the same measures as in light.c) */
const CAP = [
  [-.196, 0, -.188, -.190, .440, -.182, .0172], [.196, 0, -.188, .190, .440, -.182, .0172],
  [-.186, 0, .206, -.180, .455, .186, .0178], [.186, 0, .206, .180, .455, .186, .0178],
  [-.180, .455, .186, -.190, 1.005, .268, .0165], [.180, .455, .186, .190, 1.005, .268, .0165],
  [-.193, .205, -.187, .193, .205, -.187, .0098], [-.193, .310, -.187, .193, .310, -.187, .0098],
  [-.194, .165, -.186, -.185, .165, .199, .0098], [.194, .165, -.186, .185, .165, .199, .0098],
  [-.192, .275, -.184, -.183, .275, .194, .0098], [.192, .275, -.184, .183, .275, .194, .0098],
  [-.184, .235, .196, .184, .235, .196, .0098]
];
const cN = Math.cos(.148);
const sN = Math.sin(.148);
g.CHAIR = {
  hit(s, o, d) {
    const xx = s.oz;
    const xz = -s.ox;
    const zx = s.ox;
    const zz = s.oz;
    const ax = o[0] - s.x;
    const az = o[2] - s.z;
    let ox = ax * xx + az * xz;
    let oy = o[1];
    let oz = ax * zx + az * zz;
    const dx = d[0] * xx + d[2] * xz;
    const dy = d[1];
    const dz = d[0] * zx + d[2] * zz;
    const t0 = -(ox * dx + (oy - .5) * dy + oz * dz);
    ox += dx * t0;
    oy += dy * t0;
    oz += dz * t0;
    if (ox * ox + (oy - .5) * (oy - .5) + oz * oz > .42) return -1;
    let T = 1e9;
    for (const c of CAP) {
      const bx = c[3] - c[0];
      const by = c[4] - c[1];
      const bz = c[5] - c[2];
      const px = ox - c[0];
      const py = oy - c[1];
      const pz = oz - c[2];
      const r = c[6] * 1.12;
      const bb = bx * bx + by * by + bz * bz;
      const bd = bx * dx + by * dy + bz * dz;
      const bo = bx * px + by * py + bz * pz;
      const rd = px * dx + py * dy + pz * dz;
      const oo = px * px + py * py + pz * pz;
      const a = bb - bd * bd;
      const b = bb * rd - bo * bd;
      const e = bb * oo - bo * bo - r * r * bb;
      const h = b * b - a * e;
      if (h < 0) continue;
      const t = (-b - Math.sqrt(h)) / a;
      const y = bo + t * bd;
      if (y >= 0 && y <= bb && t < T) T = t;
    }
    const box = (ox, oy, oz, dx, dy, dz, hx, hy, hz) => {
      const mx = 1 / (dx + 1e-9);
      const my = 1 / (dy + 1e-9);
      const mz = 1 / (dz + 1e-9);
      const a =
          Math.max(-mx * ox - Math.abs(mx) * hx, -my * oy - Math.abs(my) * hy, -mz * oz - Math.abs(mz) * hz);
      const b =
          Math.min(-mx * ox + Math.abs(mx) * hx, -my * oy + Math.abs(my) * hy, -mz * oz + Math.abs(mz) * hz);
      if (a <= b && a < T) T = a;
    };
    box(ox, oy - .452, oz + .002, dx, dy, dz, .216, .0145, .208);
    const wy = oy - .455;
    const wz = oz - .186;
    const p2 = cN * wy + sN * wz;
    const p3 = -sN * wy + cN * wz;
    const q2 = cN * dy + sN * dz;
    const q3 = -sN * dy + cN * dz;
    [[.175, .028], [.33, .028], [.485, .036]].forEach(
        ([y, h]) => box(ox, p2 - y, p3, dx, q2, q3, .186, h, .0068));
    return T < 1e8 ? T + t0 : -1;
  }
};
g.Picture = Picture;
})(typeof globalThis !== 'undefined' ? globalThis : this);
