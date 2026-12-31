/* AITeatro · sound.js · Wood, footsteps and the hum of two lamps. Everything is computed in the page, there
   are no recordings. */
(function(g) {
'use strict';
let seed = 88172645;
const rnd = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
};
const noise = () => rnd() * 2 - 1;
class Sound {
  constructor() {
    this.on = false;
    this.enabled = true;
    this.difference = 0;
  }
  async start() {
    if (this.on || this.starting) return;
    const AC = g.AudioContext || g.webkitAudioContext;
    if (!AC) return;
    this.starting = true;
    const c = this.c = new AC();
    try {
      await c.resume();
    } catch {}
    this.out = c.createGain();
    this.out.gain.value = this.enabled ? .9 : 0;
    const k = c.createDynamicsCompressor();
    k.threshold.value = -14;
    k.ratio.value = 3;
    this.out.connect(k);
    k.connect(c.destination);
    this.hall = c.createConvolver();
    this.hall.buffer = this._hall(2.4);
    const w = c.createGain();
    w.gain.value = .55;
    this.hall.connect(w);
    w.connect(this.out);
    const F = c.sampleRate;
    const b = (d, f) => {
      const x = c.createBuffer(1, Math.ceil(F * d), F);
      const a = x.getChannelData(0);
      f(a, F);
      let m = 1e-9;
      for (const v of a) m = Math.max(m, Math.abs(v));
      for (let i = 0; i < a.length; i++) a[i] /= m;
      return x;
    };
    const modes = (a, F, t0, boost, M) => {
      const s = Math.floor(t0 * F);
      for (const [f, gain, dl] of M) {
        const w = 6.2831853 * f / F;
        const k = Math.exp(-1 / (dl * F));
        let e = gain * boost;
        let ph = rnd() * .6;
        const n = Math.min(a.length - s, Math.floor(dl * F * 7));
        for (let i = 0; i < n; i++) {
          a[s + i] += e * Math.sin(ph + w * i);
          e *= k;
        }
      }
    };
    const rustle = (a, F, t0, d, gain, lp) => {
      let y = 0;
      const s = Math.floor(t0 * F);
      const n = Math.floor(d * F);
      for (let i = 0; i < n && s + i < a.length; i++) {
        y += lp * (noise() - y);
        a[s + i] += y * gain * Math.exp(-i / (n * .28));
      }
    };
    this.knock = [0, 1, 2].map(q => b(.75, (a, F) => {
                                 const p = 1 + (q - 1) * .025;
                                 rustle(a, F, 0, .018, 2.6, .16);
                                 modes(a, F, .0006, 1, [
                                   [82 * p, 1.0, .085], [139 * p, .80, .070], [221 * p, .52, .055],
                                   [347 * p, .30, .036], [563 * p, .17, .022], [911 * p, .09, .013],
                                   [1490 * p, .05, .008]
                                 ]);
                               }));
    this.step = [0, 1, 2, 3].map(
        q => b(.5, (a, F) => {
          const p = .93 + q * .05;
          rustle(a, F, 0, .030, 1.5, .045);
          modes(
              a, F, .001, 1,
              [[58 * p, 1, .060], [96 * p, .65, .075], [171 * p, .24, .060], [288 * p, .10, .034]]);
          rustle(a, F, .045 + .01 * q, .028, .20, .30);
        }));
    const creak = (d, r0, r1, M, zr) => b(d, (a, F) => {
      let t = .01;
      while (t < d - .06) {
        const q = t / d;
        const r = r0 + (r1 - r0) * q;
        const e = Math.sin(Math.PI * Math.min(1, q * 1.05)) * (.55 + .45 * rnd());
        modes(a, F, t, e * .5, M.map(([f, z, l]) => [f * (1 + .05 * q + .015 * noise()), z, l]));
        t += (1 + zr * noise()) / r;
      }
    });
    this.creaks = [
      creak(.75, 31, 64, [[410, 1, .010], [742, .7, .008], [1190, .45, .006], [1930, .22, .004]], .32),
      creak(.55, 72, 38, [[520, 1, .009], [880, .6, .007], [1420, .42, .005], [2250, .2, .003]], .26),
      creak(.95, 24, 33, [[336, 1, .012], [655, .6, .009], [1040, .4, .006]], .4)
    ];
    this.shift = [
      creak(
          .46, 96, 130,
          [[262, 1, .012], [540, .7, .008], [905, .5, .006], [1710, .35, .004], [2620, .2, .003]], .5),
      creak(.34, 120, 88, [[235, 1, .012], [495, .7, .008], [850, .5, .006], [1620, .3, .004]], .5)
    ];
    this.switchSound = b(.6, (a, F) => {
      rustle(a, F, 0, .006, 1.4, .6);
      modes(a, F, 0, 1, [
        [118, .9, .050], [263, .6, .040], [611, .42, .030], [1370, .26, .024], [2290, .14, .018],
        [3720, .07, .012]
      ]);
      rustle(a, F, .031, .005, .5, .6);
      modes(a, F, .031, .4, [[263, .6, .03], [1370, .3, .02]]);
    });
    this.clothes = b(.9, (a, F) => {
      let y = 0;
      let y2 = 0;
      for (let i = 0; i < a.length; i++) {
        const q = i / a.length;
        y += .42 * (noise() - y);
        y2 += .10 * (y - y2);
        const e = Math.pow(Math.sin(Math.PI * q), 1.6) * (.6 + .4 * Math.sin(q * 31 + Math.sin(q * 9) * 2));
        a[i] = (y - y2) * e;
      }
    });
    // the bell with which a theatre calls people into the hall
    this.bellTone = b(4.2, (a, F) => {
      rustle(a, F, 0, .004, .5, .5);
      modes(a, F, 0, 1, [
        [262, .34, 1.50], [524, 1, 1.05], [624, .42, .80], [786, .30, .62], [1049, .46, .50],
        [1412, .20, .30], [1578, .15, .24], [2136, .10, .15]
      ]);
    });
    // the silence of the hall
    const t = b(6, (a) => {
      let y = 0;
      for (let i = 0; i < a.length; i++) {
        y = .9965 * y + .0035 * noise() * 6;
        a[i] = y;
      }
      const n = 4000;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        a[i] = a[i] * k + a[a.length - n + i] * (1 - k);
      }
    });
    const ts = c.createBufferSource();
    ts.buffer = t;
    ts.loop = true;
    const tg = c.createGain();
    tg.gain.value = .011;
    const tf = c.createBiquadFilter();
    tf.type = 'lowpass';
    tf.frequency.value = 240;
    ts.connect(tf);
    tf.connect(tg);
    tg.connect(this.out);
    ts.start();
    // two lamps: when the rooms agree they sound the same; the further apart the rooms drift, the faster the
    // two tones rub against each other
    this.lamps = [-1, 1].map((p, i) => {
      const o = c.createGain();
      o.gain.value = 0;
      const pn = c.createStereoPanner ? c.createStereoPanner() : null;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = i ? 620 : 430;
      f.Q.value = .4;
      const os = [[100, .62], [200, .30], [300, .13], [400, .05]].map(([h, z]) => {
        const q = c.createOscillator();
        const zg = c.createGain();
        q.frequency.value = h;
        zg.gain.value = z;
        q.connect(zg);
        zg.connect(f);
        q.start();
        return {q, h};
      });
      f.connect(o);
      if (pn) {
        pn.pan.value = p * .72;
        o.connect(pn);
        pn.connect(this.out);
      } else o.connect(this.out);
      return {o, os};
    });
    // only now is everything ready to be played; whoever has come back starts it in the middle of the play
    this.on = true;
    this.beat(this.difference);
    if (this.lit && this.enabled)
      this.lit.forEach((s, i) => this.lamps[i].o.gain.setTargetAtTime(.0135 * s, c.currentTime, .9));
  }
  // after the telephone has been locked, or after a call
  wake() {
    if (this.on && this.c.state !== 'running') this.c.resume().catch(() => {});
  }
  _hall(d) {
    const c = this.c;
    const F = c.sampleRate;
    const b = c.createBuffer(2, F * d, F);
    for (let k = 0; k < 2; k++) {
      const a = b.getChannelData(k);
      let y = 0;
      for (let i = 0; i < a.length; i++) {
        const t = i / F;
        const lp = .55 * Math.exp(-t * 1.9) + .035;
        y += lp * (noise() - y);
        a[i] = y * Math.exp(-t * 2.9) * (t < .012 ? t / .012 : 1) * .9;
      }
      for (const [t, z] of [[.013, .5], [.021, .38], [.034, .33], [.047, .22], [.063, .2]]) {
        const i = Math.floor((t + k * .0023) * F);
        a[i] += z * (rnd() > .5 ? 1 : -1);
      }
    }
    return b;
  }
  play(b, {gain = .5, pan = 0, rate = 1, wet = .35, delay = 0, muffled = 0} = {}) {
    if (!this.on || !this.enabled) return;
    const c = this.c;
    const s = c.createBufferSource();
    s.buffer = Array.isArray(b) ? b[Math.floor(rnd() * b.length)] : b;
    s.playbackRate.value = rate;
    const z = c.createGain();
    z.gain.value = gain;
    let e = s;
    if (muffled) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = muffled;
      s.connect(f);
      e = f;
    }
    e.connect(z);
    const p = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if (p.pan) p.pan.value = Math.max(-1, Math.min(1, pan));
    z.connect(p);
    p.connect(this.out);
    const m = c.createGain();
    m.gain.value = wet;
    p.connect(m);
    m.connect(this.hall);
    s.start(c.currentTime + delay);
  }
  knocking() {
    [[0, .62], [.78, .70], [1.56, .92]].forEach(
        ([t, z], i) => this.play(this.knock[i], {gain: z, delay: t, wet: .75, muffled: 1500, pan: -.12}));
  }
  bell() {
    this.play(this.bellTone, {gain: .17, wet: .9, muffled: 2600});
    this.play(this.bellTone, {gain: .12, delay: 1.15, wet: .95, muffled: 2200});
  }
  stepSound(x, z, strength = 1) {
    const d = Math.max(0, Math.min(1, (z + 6) / 13));
    this.play(
        this.step,
        {gain: (.10 + .34 * d) * strength, pan: x / 4.2, rate: .94 + rnd() * .12, wet: .55 - .3 * d});
  }
  creakSound(x, strength = 1) {
    this.play(this.creaks, {gain: .115 * strength, pan: x / 4, rate: .86 + rnd() * .25, wet: .5});
  }
  chair(x, strength = 1) {
    this.play(this.shift, {gain: .14 * strength, pan: x / 4, rate: .9 + rnd() * .2, wet: .45});
  }
  clothesSound(x, strength = 1) {
    this.play(this.clothes, {gain: .055 * strength, pan: x / 4, rate: .8 + rnd() * .3, wet: .4});
  }
  lamp(i, strength, suddenly) {
    this.lit = this.lit || [0, 0];
    this.lit[i] = strength;
    if (!this.on) return;
    const l = this.lamps[i];
    const t = this.c.currentTime;
    l.o.gain.cancelScheduledValues(t);
    l.o.gain.setTargetAtTime(this.enabled ? .0135 * strength : 0, t, suddenly ? .06 : .9);
    if (suddenly)
      this.play(
          this.switchSound,
          {gain: strength > 0 ? .20 : .13, pan: i ? .7 : -.7, wet: .8, rate: strength > 0 ? 1 : .86});
  }
  beat(r) {
    this.difference = r;
    if (!this.on) return;
    const t = this.c.currentTime;
    const df = r * 2.4;
    for (const o of this.lamps[1].os) o.q.frequency.setTargetAtTime(o.h + df * (o.h / 100) * .5, t, 2.5);
  }
  silence(on) {
    this.enabled = !on;
    if (!this.on) return;
    const t = this.c.currentTime;
    this.out.gain.setTargetAtTime(on ? 0 : .9, t, .08);
    if (!on && this.lit) this.lit.forEach((s, i) => this.lamps[i].o.gain.setTargetAtTime(.0135 * s, t, .3));
  }
}
g.Sound = Sound;
})(typeof globalThis !== 'undefined' ? globalThis : this);
