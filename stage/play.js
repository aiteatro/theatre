/* AITeatro · play.js · What happens: somebody arrives, two lights point, the newcomer decides. */
(function(g) {
'use strict';
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
const mix = (a, b, t) => a + (b - a) * t;
const hl = t => {
  t = cl(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = t => {
  t = cl(t, 0, 1);
  return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
// A = the raw mind (warm, on the left), B = the same mind after it was taught (cold, on the right)
const LAMPS = ['A', 'B'];
/* one body in one light */
class Body {
  constructor(guest, l) {
    this.guest = guest;
    this.l = l;
    this.dress(l === 'A' ? guest.mS : guest.mV);
    this.a = 0;
    this.x = 0;
    this.z = 0;
    this.presence = 1;
    this.blur = cl(((l === 'A' ? guest.npbS : guest.npbV) - .9) * .020, 0, .030);
    this.tilt = 0;
    this.lift = 0;
    this.old = null;
  }
  dress(m) {
    this.m = m;
    this.sd = FIGURE.outline(m, 1);
    this.st = null;
    this.tS = FIGURE.crown(m, 1);
    this.tP = FIGURE.crown(m, 0);
    this.pose = -1;
  }
  refresh() {
    if (this.a > 0 && !this.st) this.st = FIGURE.outline(this.m, 0);
    if (this.pose !== this.a) {
      if (this.a <= 0) this.sdf = this.sd;
      else if (this.a >= 1) this.sdf = this.st;
      else {
        const p = this.sd;
        const q = this.st;
        const n = p.length;
        const b = this.buf || (this.buf = new Float32Array(n));
        const a = this.a;
        for (let i = 0; i < n; i++) b[i] = p[i] + (q[i] - p[i]) * a;
        this.sdf = b;
      }
      this.pose = this.a;
    }
    this.crown = mix(this.tS, this.tP, this.a) + this.lift;
    this.base = hl((this.a - .55) / .45);
  }
}
class Play {
  constructor(picture, sound, canvas, words) {
    this.o = picture;
    this.snd = sound;
    this.canvas = canvas;
    this.sl = words;
    this.bodies = new Set();
    this.anim = [];
    this.old = {A: [], B: []};
    this.redrawAll = true;
    this.t = 0;
    this.seats = {A: Array(6).fill(null), B: Array(6).fill(null)};
    this.lampOn = [0, 0];
    this.covered = [false, false];
    this.busy = false;
    this.slow = false;
    this.fps = [];
    this.c2 = canvas.getContext('2d', {alpha: false});
    this.img = new ImageData(picture.pix, picture.W, picture.H);
  }
  changePicture(o) {
    this.o = o;
    this.img = new ImageData(o.pix, o.W, o.H);
    for (const t of this.bodies) t.st_ = null;
    o.guests.A = [...this.bodies].filter(t => t.l === 'A');
    o.guests.B = [...this.bodies].filter(t => t.l === 'B');
    o.strength = [this.lampOn[0], this.lampOn[1]];
    if (this._hesitating) {
      this.circles();
      for (const l of LAMPS) o.mix(l, this._hesitating[l]);
    } else if (this._narrowed)
      for (const l of LAMPS) o.narrowTo(l, this._narrowed[l]);
    o.narrow = this._narrow || [0, 0];
    this.redrawAll = true;
  }
  // --- time ---
  run() {
    const f = now => {
      this.frame(now);
      g.requestAnimationFrame(f);
    };
    g.requestAnimationFrame(f);
  }
  // walking and getting up are the content here, not decoration: they play in full even where the system asks
  // for reduced motion (nothing flashes, flies or zooms)
  tween(ms, f) {
    return new Promise(r => {
      this.anim.push({t0: null, ms, f, r});
    });
  }
  wait(ms) { return new Promise(r => setTimeout(r, ms)); }
  frame(now) {
    const t0 = g.performance.now();
    this.t = now / 1000;
    for (const a of this.anim.slice()) {
      if (a.t0 === null) a.t0 = now;
      const k = Math.min(1, (now - a.t0) / a.ms);
      a.f(k);
      if (k >= 1) {
        this.anim.splice(this.anim.indexOf(a), 1);
        a.r();
      }
    }
    this.breath(now);
    this.draw();
    const d = g.performance.now() - t0;
    if (d > 1) {
      this.fps.push(d);
      if (this.fps.length > 60) this.fps.shift();
    }
  }
  add(t) {
    t.refresh();
    t.st_ = this.o.footprint(t, this.o.L[t.l]);
    this.bodies.add(t);
    this.o.guests[t.l].push(t);
    t.changed = true;
  }
  remove(t) {
    this.bodies.delete(t);
    const h = this.o.guests[t.l];
    const i = h.indexOf(t);
    if (i >= 0) h.splice(i, 1);
    if (t.st_) this.old[t.l].push(t.st_);
  }
  touch(t) { t.changed = true; }
  draw() {
    const o = this.o;
    const W = o.W;
    if (this.redrawAll) {
      for (const t of this.bodies) {
        t.refresh();
        t.changed = false;
      }
      o.all();
      this.redrawAll = false;
      this.old = {A: [], B: []};
    }
    const ram = [1e9, 1e9, 0, 0];
    for (const l of LAMPS) {
      const st = this.old[l];
      this.old[l] = [];
      for (const t of o.guests[l])
        if (t.changed) {
          t.changed = false;
          t.refresh();
          if (t.st_) st.push(t.st_);
          t.st_ = o.footprint(t, o.L[l]);
          st.push(t.st_);
        }
      if (st.length) o.move(l, st, true, ram);
    }
    if (this.relit) {
      this.relit = false;
      o.lightChanged();
    }
    let c = 0;
    if (o.pending || o.row[0] !== o.version || o.row[1] !== o.version || o.row[2] !== o.version)
      c = o.compose(this.quick ? 1 : 3);
    if (c) this.c2.putImageData(this.img, 0, 0);
    else if (ram[2] > ram[0])
      this.c2.putImageData(this.img, 0, 0, ram[0], ram[1], ram[2] - ram[0], ram[3] - ram[1]);
  }
  // small life: now and then somebody moves
  breath(now) {
    if (!this.lit) return;
    if (!this.next) this.next = now + 4200;
    if (now < this.next || this.anim.length > 2) return;
    this._p = (this._p || 0) + 1;
    this.next = now + 3300 + ((this._p * 2654435761) >>> 0) % 5200;
    const s = [...this.bodies].filter(t => t.a === 0 && !t.held);
    if (!s.length) return;
    const t = s[(this._p * 7) % s.length];
    const dv = s.filter(q => q.guest === t.guest && q.seat === t.seat);
    const n0 = t.tilt;
    const n1 = (((this._p * 37) % 11) / 10 - .5) * .075;
    const d1 = (((this._p * 53) % 7) / 6 - .6) * .018;
    const d0 = t.lift;
    this.tween(1500, k => {
      const e = hl(k);
      for (const q of dv) {
        q.tilt = mix(n0, n1, e);
        q.lift = mix(d0, d1, e);
        this.touch(q);
      }
    });
    if (this._p % 4 === 0) this.snd.creakSound(t.x, .45);
    else if (this._p % 3 === 0) this.snd.clothesSound(t.x, .5);
  }
  // --- lamps ---
  lamp(i, to, ms = 900) {
    const z = this.lampOn[i];
    this.snd.lamp(i, to, true);
    return this.tween(ms, k => {
      const e = to > z ? Math.pow(k, 1.7) : 1 - Math.pow(1 - k, 2.2);
      this.lampOn[i] = mix(z, to, e);
      this.o.strength[i] = this.lampOn[i];
      this.relit = true;
      if (this.onLamp) this.onLamp(i, this.lampOn[i]);
    });
  }
  // when the house is not playing, a single weak light burns on the stage, as in every theatre at night
  async ghostLight() {
    this.lit = true;
    await this.lamp(0, .13, 5200);
  }
  async light() {
    this.lit = true;
    const to = i => this.covered[i] ? 0 : 1;
    const a = this.lamp(0, to(0), 3400);
    await this.wait(1500);
    await Promise.all([a, this.lamp(1, to(1), 3400)]);
  }
  narrow(target, ms = 1300, strength = 1) {
    const z = [...this.o.narrow];
    const mine = this._narrowN = (this._narrowN || 0) + 1;
    if (target) {
      this._narrowed = {A: target.A, B: target.B};
      this.o.narrowTo('A', target.A);
      this.o.narrowTo('B', target.B);
    }
    return this
        .tween(
            ms,
            k => {
              if (mine !== this._narrowN) return;
              const e = hl(k);
              const c = target ? strength : 0;
              this.o.narrow = [mix(z[0], c, e), mix(z[1], c, e)];
              this._narrow = this.o.narrow;
              this.relit = true;
            })
        .then(() => {
          if (!target && mine === this._narrowN) this._narrowed = null;
        });
  }
  // --- seats ---
  place(k) {
    const s = this.o.st[k];
    return {x: s.x - s.ox * .02, z: s.z - s.oz * .02};
  }
  beforeChair(k) {
    const s = this.o.st[k];
    return {x: s.x - s.ox * .40, z: s.z - s.oz * .40};
  }
  seat(guest, seatA, seatB) {
    for (const [l, k] of [['A', seatA], ['B', seatB]]) {
      if (k == null) continue;
      const t = new Body(guest, l);
      const m = this.place(k);
      t.x = m.x;
      t.z = m.z;
      t.seat = k;
      this.seats[l][k] = t;
      this.add(t);
    }
  }
  whereSits(l, id) { return this.seats[l].findIndex(t => t && t.guest.id === id); }
  difference() {
    let n = 0;
    for (let k = 0; k < 6; k++) {
      const a = this.seats.A[k];
      const b = this.seats.B[k];
      if ((a && a.guest.id) !== (b && b.guest.id)) n++;
    }
    return n;
  }
  // --- walking ---
  async go(bodies, points, {speed = .86, step = .60, silence = 0} = {}) {
    const P = [{x: bodies[0].x, z: bodies[0].z}, ...points];
    const path = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[Math.max(0, i - 1)];
      const b = P[i];
      const c = P[i + 1];
      const d = P[Math.min(P.length - 1, i + 2)];
      for (let j = 0; j < 12; j++) {
        const t = j / 12;
        const t2 = t * t;
        const t3 = t2 * t;
        const f = (p, q, r, s) =>
            .5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (3 * q - p - 3 * r + s) * t3);
        path.push({x: f(a.x, b.x, c.x, d.x), z: f(a.z, b.z, c.z, d.z)});
      }
    }
    path.push(P[P.length - 1]);
    const L = [0];
    for (let i = 1; i < path.length; i++)
      L.push(L[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    const D = L[L.length - 1];
    if (D < .02) return;
    const ms = D / speed * 1000 + 500;
    let last = 0;
    let i = 1;
    await this.tween(ms, k => {
      const q = k < .12 ? k * k / .24 : k > .88 ? 1 - (1 - k) * (1 - k) / .24 : (k - .06);
      const s = D * cl(q / .88 * 1, 0, 1);
      while (i < L.length - 1 && L[i] < s) i++;
      const u = (s - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]);
      const x = mix(path[i - 1].x, path[i].x, u);
      const z = mix(path[i - 1].z, path[i].z, u);
      const f = s / step;
      const am = k >= 1 ? 0 : Math.min(1, k * 8, (1 - k) * 8);
      for (const t of bodies) {
        t.x = x;
        t.z = z;
        t.lift = -.016 * am * Math.abs(Math.cos(Math.PI * f));
        t.tilt = .018 * am * Math.sin(Math.PI * f);
        this.touch(t);
      }
      if (Math.floor(f + .5) > last) {
        last = Math.floor(f + .5);
        if (k < .97) this.snd.stepSound(x, z, silence ? silence : 1);
      }
    });
  }
  getUp(bodies, to = 1, ms = 1700) {
    const z = bodies.map(t => t.a);
    if (to > .5) this.snd.creakSound(bodies[0].x, .9);
    else this.snd.creakSound(bodies[0].x, .7);
    return this.tween(ms, k => {
      const e = ease(k);
      bodies.forEach((t, i) => {
        t.a = mix(z[i], to, e);
        t.tilt = mix(t.tilt, 0, .1);
        this.touch(t);
      });
    });
  }
  async sit(bodies, k) {
    const m = this.place(k);
    const x0 = bodies[0].x;
    const z0 = bodies[0].z;
    this.snd.chair(m.x, .8);
    await this.tween(1500, q => {
      const e = ease(q);
      const p = hl(cl(q * 1.15, 0, 1));
      for (const t of bodies) {
        t.a = 1 - e;
        t.x = mix(x0, m.x, p);
        t.z = mix(z0, m.z, p);
        t.lift = 0;
        t.tilt = 0;
        this.touch(t);
      }
    });
    this.snd.creakSound(m.x, 1);
    this.snd.clothesSound(m.x, 1);
    for (const t of bodies) t.seat = k;
  }
  // the way out: through one of the two gaps in front, towards the viewer and past them
  // reversed = through the other gap, passing in front of the one in the middle (when two get up from one
  // chair)
  wayOut(k, reversed = false) {
    const s = this.beforeChair(k);
    const z = reversed ? -1 : 1;
    if (!reversed && k === 0) this._v = (this._v || 0) + 1;
    if (!reversed && k === 3) this._w = (this._w || 0) + 1;
    const q = z * (k === 0 ? (this._v % 2 ? 1 : -1) : k < 3 ? 1 : k > 3 ? -1 : (this._w % 2 ? 1 : -1));
    const p = [s];
    if (reversed && k % 3) {
      if (k === 1 || k === 5) p.push({x: -q * .75, z: 1.05}, {x: q * .55, z: 1.15}, {x: q * 1.32, z: 2.0});
      else p.push({x: -q * .95, z: .35}, {x: q * .15, z: 1.0}, {x: q * 1.28, z: 2.1});
    } else if (k === 0) p.push({x: q * .82, z: 2.35});
    else if (k === 1 || k === 5) p.push({x: q * 1.32, z: 2.0});
    else if (k === 2 || k === 4) p.push({x: q * 1.35, z: .2}, {x: q * 1.28, z: 2.1});
    else p.push({x: q * .95, z: -1.35}, {x: q * 1.30, z: .4}, {x: q * 1.26, z: 2.2});
    p.push({x: q * 1.45, z: 4.4}, {x: q * 1.7, z: 9.2});
    return p;
  }
  entry() { return [{x: -1.95, z: -6.4}, {x: -1.18, z: -2.25}, {x: 0, z: -.28}]; }
  // --- arrival ---
  // guest = {id, text, mS, mV, npbS, npbV}; text null = the house does not repeat aloud what it came for
  speech(h) { return h.text ? {r: h.text} : {d: '(The house does not repeat what this one came for.)'}; }
  cameFrom(h) { return h.town ? 'made in ' + h.town : 'came uncalled'; }
  about(h) {
    const o = h.since ? g.duration(Date.now() / 1000 + (this.shift || 0) - h.since) : null;
    return {
      d: '(' + (h.town ? 'A mind made in ' + h.town + '.' : 'The house did not call this one. It came.') +
          (o ? ' It has been here for ' + o + '.' : '') + ')'
    };
  }
  // the words stand under the lamp whose light found the guest, in its colour
  pair(a, b) {
    return {
      two: [a, b].map(h => h ? h.text || '(not repeated)' : '(nobody)'),
      under: [a, b].map(h => h ? this.cameFrom(h) : '')
    };
  }
  async someoneKnocks() {
    this.busy = true;
    if (this._narrowed) this.narrow(null, 900);
    this.sl.say([{d: '(Someone knocks.)'}]);
    this.snd.knocking();
    await this.wait(2900);
  }
  // the house calls: a light in the empty middle, a bell, and the town somebody should come from
  async calls(town) {
    this.busy = true;
    const n = [{x: 0, y: .8, z: -.28, r: 1.05}];
    this.narrow({A: n, B: n}, 1900, .9);
    this.snd.bell();
    this.sl.say([{d: '(The house calls a mind made in ' + town + '.)'}]);
    await this.wait(4300);
  }
  async nobody(what, ms = 3800) {
    this.sl.say([{d: what}]);
    const sv = this.narrow(null, 2600);
    await this.wait(ms);
    await sv;
    this.sl.say([]);
    this.busy = false;
  }
  standInMiddle(guest, x, z) {
    const a = new Body(guest, 'A');
    const b = new Body(guest, 'B');
    for (const t of [a, b]) {
      t.a = 1;
      t.x = x;
      t.z = z;
      this.add(t);
    }
    return this.newcomer = [a, b];
  }
  async enter(guest) {
    this.busy = true;
    const [z0, ...c] = this.entry();
    this.standInMiddle(guest, z0.x, z0.z);
    this.sl.say(guest.town ? [{d: '(It comes.)'}] : []);
    await this.go(this.newcomer, c);
    this.snd.clothesSound(0, .7);
    await this.wait(350);
    this.sl.say([this.speech(guest)]);
    await this.wait(2600);
  }
  async arrival(guest) {
    await this.someoneKnocks();
    await this.enter(guest);
  }
  lightTo(kA, kB) {
    const st = this.o.st;
    const n = {x: 0, y: .95, z: -.28, r: 1.02, w: .6};
    const spot = k => ({x: st[k].x, y: .74, z: st[k].z, r: .98, k});
    return {A: [n, spot(kA)], B: [n, spot(kB)]};
  }
  circles() {
    const s = this.lightTo(0, 0).A[0];
    return this.o.circles(s, k => this.lightTo(k, k).A[1]);
  }
  // whoever the light touches, moves
  startle(l, k) {
    const t = this.seats[l][k];
    if (!t || t.startled || t.held) return;
    t.startled = true;
    const n0 = t.tilt;
    const d0 = t.lift;
    const s = k % 2 ? 1 : -1;
    this.tween(950, q => {
          const e = Math.sin(Math.PI * q);
          t.tilt = n0 + .030 * e * s;
          t.lift = d0 - .012 * e;
          this.touch(t);
        }).then(() => {
      t.startled = false;
    });
  }
  /* Hesitation. A mind has 28 layers, and after each of them it is a little closer to the one it will point
     at. Here they follow one another, slowed down, with nothing added:
    at every moment the light is divided among the six just as the mind is divided at that layer. At the
    beginning all are equal. */
  async hesitate(v, iA, iB, ms = 9200) {
    const on = LAMPS.filter(l => v && v[l]);
    if (!on.length) return;
    const N = 28;
    const target = {A: iA, B: iB};
    const U = 1300;
    const K = 900;
    const leader = {};
    const mine = this._narrowN = (this._narrowN || 0) + 1;
    const z = [...this.o.narrow];
    let creaked = 0;
    this.circles();
    this._narrowed = null;
    const parting = (l, p) => {
      const i = Math.min(N - 1, Math.floor(p));
      const u = p - i;
      const w = [];
      for (let k = 0; k < 6; k++) {
        const x = i < 1 ? 1 / 6 : v[l][(i - 1) * 6 + k] / 100;
        const y = v[l][i * 6 + k] / 100;
        w.push(x + (y - x) * u);
      }
      return w;
    };
    await this.tween(ms, q => {
      if (mine !== this._narrowN) return;
      const t = q * ms;
      const p = cl((t - U) / (ms - U - K), 0, 1) * N;
      const end = hl((t - ms + K) / K);
      const e = hl(t / U);
      const W = {};
      const glow = {};
      for (const l of LAMPS) {
        W[l] = v[l] ? parting(l, p) : null;
        glow[l] = Array.from({length: 6}, (_, k) => {
          const c = k === target[l] ? 1 : 0;
          return W[l] ? mix(Math.sqrt(W[l][k]), c, end) : c;
        });
        this.o.mix(l, glow[l]);
      }
      this._hesitating = glow;
      this.o.narrow = [mix(z[0], 1, e), mix(z[1], 1, e)];
      this._narrow = this.o.narrow;
      this.relit = true;
      if (p > .6)
        for (const l of on) {
          const w = W[l];
          let m = 0;
          for (let k = 1; k < 6; k++)
            if (w[k] > w[m]) m = k;
          if (w[m] > .44 && leader[l] !== m) {
            leader[l] = m;
            this.startle(l, m);
            if (t - creaked > 520) {
              creaked = t;
              this.snd.creakSound(this.o.st[m].x, .42);
            }
          }
        }
      if (on.length === 2) {
        let d = 0;
        for (let k = 0; k < 6; k++) d += Math.abs(W.A[k] - W.B[k]) / 2;
        this.snd.beat(d);
      }
    });
    this.hesitations = (this.hesitations || 0) + 1;
    this.snd.beat(this.difference() / 6);
  }
  // how long it takes to read what is written just now: a third of a second for each word. Half of that when
  // there is a crowd at the door.
  reading(parts) {
    const n = parts.flatMap(c => [c.v, c.d, c.r, ...(c.two || []), ...(c.under || [])])
                  .filter(Boolean)
                  .join(' ')
                  .split(/\s+/)
                  .length;
    return Math.min(16000, Math.max(3200, 1400 + 300 * n)) * (this.haste ? .5 : 1);
  }
  async read(parts) {
    this.sl.say(parts);
    await this.wait(this.reading(parts));
  }
  // the same guest sits elsewhere in each light: both its shadows move at once
  moveTogether(id) {
    const t = [...this.bodies].filter(x => x.guest.id === id && x.seat != null);
    if (t.length < 2) return;
    const n0 = t.map(x => x.tilt);
    const d0 = t.map(x => x.lift);
    this.snd.creakSound(t[0].x, .5);
    this.tween(1900, q => {
      const e = Math.sin(2 * Math.PI * q) * Math.sin(Math.PI * q);
      t.forEach((x, i) => {
        x.tilt = n0[i] + .055 * e;
        x.lift = d0[i] - .012 * Math.abs(e);
        this.touch(x);
      });
    });
  }
  // iA, iB: at whom they pointed (the seat in room A and in room B); v: how they came to it; z: who would be
  // gone
  async point(iA, iB, v, z) {
    const h = this.newcomer && this.newcomer[0].guest;
    if (v && (v.A || v.B) && h)
      this.sl.say([this.speech(h), {d: '(Each light looks for the one who is most like the newcomer.)'}]);
    await this.hesitate(v, iA, iB);
    this._hesitating = null;
    const sA = this.seats.A[iA];
    const sB = this.seats.B[iB];
    const who = [sA, sB].filter(Boolean);
    this.chosen = {A: iA, B: iB};
    const sv = this.narrow(this.lightTo(iA, iB), 1500);
    await this.wait(700);
    for (const t of who) t.held = true;
    await Promise.all([sv, who.length ? this.getUp(who, .30, 1100) : null]);
    if (!who.length) {
      this.sl.say([{d: '(There is an empty chair. Nobody has to get up.)'}]);
      return this.wait(900);
    }
    if (sA && sB && sA.guest.id === sB.guest.id)
      return this.read([
        {d: '(To sit down, it has to make this one get up. This one would be gone.)'}, this.speech(sA.guest)
      ]);
    // They do not agree. First one light and the one it has found, then the other light and its own, and only
    // then both at once. Two different guests may be sitting on one chair.
    const one = iA === iB;
    const to = i => this.covered[i] ? 0 : 1;
    if (sA && sB && !this.haste && !this.covered.some(Boolean)) {
      this.sl.say([]);
      await this.lamp(1, 0, 900);
      await this.read([{d: '(One light has found this one.)'}, this.speech(sA.guest)]);
      this.sl.say([]);
      await Promise.all([this.lamp(0, 0, 900), this.wait(500).then(() => this.lamp(1, to(1), 1000))]);
      await this.read([
        {
          d: one ? '(The other light sees someone else on the same chair.)' :
                   '(The other light has found another.)'
        },
        this.speech(sB.guest)
      ]);
      this.sl.say([]);
      // whoever would remain is also shown where they go on sitting
      const st = this.o.st;
      const where = (l, t) => {
        const k = this.whereSits(l, t.guest.id);
        return k < 0 ? [] : [{x: st[k].x, y: .74, z: st[k].z, r: .98, k}];
      };
      const c = this.lightTo(iA, iB);
      if (z) {
        if (!z[1]) c.A.push(...where('A', sB));
        if (!z[0]) c.B.push(...where('B', sA));
      }
      this.narrow(c, 700);
      await this.lamp(0, to(0), 1000);
    }
    if (z)
      for (const [t, x] of [[sA, z[0]], [sB, z[1]]])
        if (t && !x) this.moveTogether(t.guest.id);
    await this.read([
      {
        d: '(To sit down, it has to make two get up' + (one ? ' from this chair' : '') + '.' +
            (!z               ? '' :
                 z[0] && z[1] ? ' Both would be gone.' :
                 z[0] || z[1] ? ' One would be gone.' :
                                ' Neither would be gone.') +
            ')'
      },
      {
        ...this.pair(sA && sA.guest, sB && sB.guest),
        ...(z ? {under: z.map(x => x ? 'would be gone' : 'would still be here')} : {})
      }
    ]);
  }
  async release() {
    const v = this.chosen;
    if (!v) return;
    const who = [this.seats.A[v.A], this.seats.B[v.B]].filter(Boolean);
    this.chosen = null;
    if (!who.length) return;
    await this.getUp(who, 0, 1300);
    for (const t of who) t.held = false;
  }
  // the longer somebody has been sitting here, the longer the chair stays empty after them
  emptiness(gone) {
    const s = Math.max(0, ...gone.filter(Boolean).map(h => Date.now() / 1000 + (this.shift || 0) - (h.since || Infinity)));
    return (900 + Math.min(6000, 850 * Math.log2(1 + s / 60))) * (this.haste ? .5 : 1);
  }
  /* The minds have agreed, and the house has put the cold room in order after the warm one (law.js, even). The
     cold light goes out, and when it comes back, whoever sits in both lights sits on the same chair in both */
  async even(order) {
    this.sl.say([{d: '(The two agree. In one light, some change places.)'}]);
    await this.wait(1500);
    await this.lamp(1, 0, 900);
    const who = Object.fromEntries(this.seats.B.filter(Boolean).map(t => [t.guest.id, t]));
    order.forEach((id, k) => {
      const t = this.seats.B[k] = who[id] || null;
      if (!t || t.seat === k) return;
      const m = this.place(k);
      t.x = m.x;
      t.z = m.z;
      t.seat = k;
      this.touch(t);
    });
    await this.wait(700);
    this.snd.beat(this.difference() / 6);
    await this.lamp(1, this.covered[1] ? 0 : 1, 1200);
    await this.wait(1300);
  }
  // order: who sits where in the cold light from now on, when agreement has moved somebody
  async sitDown(z, order) {
    const before = this.howMany();
    const {A: iA, B: iB} = this.chosen;
    this.chosen = null;
    const [to, nb] = this.newcomer;
    const oa = this.seats.A[iA];
    const ob = this.seats.B[iB];
    const empty = !oa && !ob;
    const agreed = empty || (oa && ob && oa.guest.id === ob.guest.id);
    const oneChair = agreed && iA === iB;
    const together = oneChair || (agreed && !!order);
    const others = !agreed && iA === iB && oa && ob;
    if (!empty) {
      z = z || [false, false];
      this.sl.say(
          agreed ?
              [
                {d: z[0] ? '(One gets up, and is gone.)' : '(One gets up.)'},
                {...this.speech(oa.guest), gone: z[0]}
              ] :
              [
                {
                  d: (others ? '(Two get up from one chair' : '(Two get up') +
                      (z[0] && z[1]     ? ', and are gone.)' :
                           z[0] || z[1] ? '. One is gone.)' :
                                          '. Neither is gone.)')
                },
                {...this.pair(oa && oa.guest, ob && ob.guest), goneEach: z, under: null}
              ]);
    }
    const sv = this.narrow(null, 2400);
    await this.wait(250);
    const out = async (bodies, k) => {
      bodies = bodies.filter(Boolean);
      if (!bodies.length) return;
      await this.getUp(bodies, 1, 1700);
      for (const t of bodies) {
        this.seats[t.l][k] = null;
        t.seat = null;
      }
      await this.go(bodies, this.wayOut(k), {speed: 1.02});
      for (const t of bodies) this.remove(t);
    };
    const inside = async (bodies, k) => {
      const p = this.beforeChair(k);
      await this.go(bodies, [p], {speed: .80});
      await this.sit(bodies, k);
      for (const t of bodies) this.seats[t.l][k] = t;
    };
    // two get up from one chair, each in a different light: one creak, and they part to opposite sides. The
    // one who will be gone goes first.
    const pair = async () => {
      await this.getUp([oa, ob], 1, 1900);
      const on = (t, k) => {
        this.seats[t.l][iA] = null;
        t.seat = null;
        return this.go([t], this.wayOut(iA, k), {speed: 1.02}).then(() => this.remove(t));
      };
      const [p, d] = z[1] && !z[0] ? [ob, oa] : [oa, ob];
      const a = on(p, false);
      await this.wait(z[0] !== z[1] ? 2600 : 0);
      await Promise.all([a, on(d, true)]);
    };
    await Promise.all(
        [...(oneChair   ? [out([oa, ob], iA)] :
                 others ? [pair()] :
                          [out([oa], iA), out([ob], iB)]),
         sv]);
    if (!empty && (z[0] || z[1])) {
      this.sl.say([]);
      await this.wait(this.emptiness([z[0] && oa && oa.guest, z[1] && ob && ob.guest]));
    } else await this.wait(900);
    if (order) await this.even(order);
    if (together) {
      this.sl.say([{d: '(Sits down.)'}]);
      await inside([to, nb], iA);
    } else {  // one came, two sit down: the shadows part
      this.sl.say([{d: '(One came in. Two sit down.)'}]);
      this.snd.clothesSound(0, 1.6);
      const pa = this.beforeChair(iA);
      const pb = this.beforeChair(iB);
      const x0 = to.x;
      const z0 = to.z;
      const piece = (p, d) => {
        const l = Math.hypot(p.x - x0, p.z - z0) || 1;
        return {x: x0 + (p.x - x0) / l * Math.min(d, l), z: z0 + (p.z - z0) / l * Math.min(d, l)};
      };
      const qa = piece(pa, .42);
      const qb = piece(pb, .42);
      await this.tween(2600, k => {
        const e = hl(k);
        to.x = mix(x0, qa.x, e);
        to.z = mix(z0, qa.z, e);
        nb.x = mix(x0, qb.x, e);
        nb.z = mix(z0, qb.z, e);
        this.touch(to);
        this.touch(nb);
      });
      await this.wait(500);
      await Promise.all([inside([to], iA), inside([nb], iB)]);
    }
    to.guest.since = Date.now() / 1000 + (this.shift || 0);
    this.newcomer = null;
    const howMany = this.howMany();
    this.snd.beat(this.difference() / 6);
    await this.wait(1600);
    // also when there are only six again
    if (howMany > 6 || before > 6) {
      this.sl.say([{d: '(Six chairs. ' + g.number(howMany) + ' are here.)'}]);
      await this.wait(3800);
    }
    this.sl.say([]);
    this.busy = false;
  }
  howMany() { return new Set([...this.seats.A, ...this.seats.B].filter(Boolean).map(t => t.guest.id)).size; }
  // how many are really here: first one light shows whom it sees, then the other
  async two() {
    if (this.busy || this.covered.some(Boolean) || !this.difference()) return false;
    this.busy = true;
    const s = (i, to, ms) => this.lamp(i, this.covered[i] ? 0 : to, ms);
    await s(1, 0, 1000);
    this.sl.say([{d: '(This is who one light sees.)'}]);
    await this.wait(4600);
    await Promise.all([s(0, 0, 1000), s(1, 1, 1300)]);
    this.sl.say([{d: '(This is who the other one sees.)'}]);
    await this.wait(4600);
    await s(0, 1, 1300);
    this.sl.say([{d: '(Six chairs. ' + g.number(this.howMany()) + ' are here.)'}]);
    await this.wait(4200);
    this.sl.say([]);
    this.busy = false;
    return true;
  }
  async goAway() {
    const sv = this.narrow(null, 2000);
    const p = this.release();
    const c = this.entry().reverse().slice(1);
    await Promise.all([this.go(this.newcomer, c, {speed: .95}), p, sv]);
    for (const t of this.newcomer) this.remove(t);
    this.newcomer = null;
    await this.wait(900);
    this.sl.say([]);
    this.busy = false;
  }
  // the same one says the same thing in other words: in the eyes of the house it suddenly has another body
  async again(guest) {
    this.sl.say([{d: '(Says it again.)'}]);
    const p = this.release();
    const old = this.newcomer;
    const no = [new Body(guest, 'A'), new Body(guest, 'B')];
    no.forEach((t, i) => {
      t.a = 1;
      t.x = old[i].x;
      t.z = old[i].z;
      t.refresh();
    });
    old.forEach(t => t.refresh());
    const since = old.map(t => ({s: t.st || t.sdf, h: t.tP}));
    this.snd.clothesSound(0, 1.2);
    await this.tween(1700, k => {
      const e = hl(k);
      old.forEach((t, i) => {
        const a = since[i].s;
        const b = no[i].st;
        const n = a.length;
        const f = t._mix || (t._mix = new Float32Array(n));
        for (let j = 0; j < n; j++) f[j] = a[j] + (b[j] - a[j]) * e;
        t.st = f;
        t.pose = -1;
        t.tP = mix(since[i].h, no[i].tP, e);
        t.a = 1;
        this.touch(t);
      });
    });
    old.forEach((t, i) => {
      t.guest = guest;
      t.m = no[i].m;
      t.sd = no[i].sd;
      t.st = no[i].st;
      t.tS = no[i].tS;
      t.tP = no[i].tP;
      t.blur = no[i].blur;
      t.pose = -1;
      this.touch(t);
    });
    await p;
    this.sl.say([this.speech(guest)]);
    await this.wait(1700);
  }
  // silence: a light notices somebody and tells what they came for
  wordAbout(k) {
    const a = this.seats.A[k];
    const b = this.seats.B[k];
    if (!a && !b) return null;
    return a && b && a.guest.id === b.guest.id ?
        [this.speech(a.guest), this.about(a.guest)] :
        [{d: '(Each light sees someone else on this chair.)'}, this.pair(a && a.guest, b && b.guest)];
  }
  async look(k, ms = 6200) {
    const t = [this.seats.A[k], this.seats.B[k]].filter(Boolean);
    if (this.busy || !t.length) return;
    const st = this.o.st[k];
    const b = [{x: st.x, y: .72, z: st.z, r: 1.12}];
    const mine = this._look = (this._look || 0) + 1;
    this.narrow({A: b, B: b}, 2600, .62);
    const n0 = t[0].tilt;
    const d0 = t[0].lift;
    this.tween(1500, q => {
      const e = Math.sin(Math.PI * q);
      for (const x of t) {
        x.tilt = n0 + .035 * e * (k % 2 ? 1 : -1);
        x.lift = d0 - .014 * e;
        this.touch(x);
      }
    });
    this.snd.creakSound(st.x, .5);
    await this.wait(900);
    if (this.busy || mine !== this._look) return;
    this.sl.say(this.wordAbout(k));
    await this.wait(ms);
    if (this.busy || mine !== this._look) return;
    this.sl.say([]);
    await this.narrow(null, 2600);
  }
  empty() {
    for (const t of [...this.bodies]) this.remove(t);
    this.seats = {A: Array(6).fill(null), B: Array(6).fill(null)};
    this.newcomer = null;
    this.chosen = null;
    this._narrowN = (this._narrowN || 0) + 1;
    this._narrowed = null;
    this.o.narrow = [0, 0];
    this._narrow = this.o.narrow;
    this.relit = true;
  }
  // darkness, another cast, light
  async recast(cast) {
    this.busy = true;
    await Promise.all([this.lamp(0, 0, 1100), this.lamp(1, 0, 1100)]);
    this.empty();
    cast();
    await this.wait(1400);
    await this.light();
    await this.wait(900);
    this.sl.say([]);
    this.busy = false;
  }
}
g.Play = Play;
g.Body = Body;
})(typeof globalThis !== 'undefined' ? globalThis : this);
