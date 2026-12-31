// AITeatro · minds.js · Both minds in the cloud. One mind has 600 MB, one object on Cloudflare may have 128
// MB,
// so each is divided into ten parts (7 × four layers, 3 × a piece of the vocabulary). The parts hand the
// half-read line on to one another.
import {DurableObject} from 'cloudflare:workers';
import module from '../core/core.wasm';
import {D, LAYERS, LAYER_SIZE, VOCABULARIES, Layers, Vocabulary, Words, readMind} from './mind.js';
const key = c => `${c.k}:${c.d}${c.from}-${c.to}`;
/* Lodging: only one part of a mind may live in one memory. A second one says “full”, and the conductor tries
   to put it elsewhere.
   When an object falls asleep and wakes up in the same memory, it finds its weights where it left them. (At
   home on one computer they all live together.) */
const lodgings = new Map();
const IDLE = 20000;
export class Cast extends DurableObject {
  // c: {k:'S'|'V', d:'v' layers | 's' vocabulary, from, to}
  _lodging(c) {
    const k = key(c);
    let b = lodgings.get(k);
    if (b) return b;
    if (!this.env.LOCAL && lodgings.size) {
      const [[k0, s]] = lodgings;
      if (s.running || Date.now() - s.last < IDLE || s.c.d !== c.d || s.c.to - s.c.from !== c.to - c.from)
        return null;
      // takes the place of a long idle neighbour of the same size: overwrites its weights, no new memory is
      // created
      lodgings.delete(k0);
      s.out = true;
      b = {c, j: s.j.rent(c.from)};
    } else b = {c, j: c.d === 'v' ? new Layers(module, c.from, c.to) : new Vocabulary(module, c.from, c.to)};
    b.running = 0;
    b.last = Date.now();
    lodgings.set(k, b);
    return b;
  }
  async _file(f) {
    const r = await this.env.ASSETS.fetch('https://house/minds/' + f + '.bin');
    if (!r.ok || !r.body) throw new Error('missing: ' + f + ' (' + r.status + ')');
    return r.body;
  }
  // the loading is always done by the object that is alive now; a loading left unfinished by a predecessor
  // starts again
  _weights(b) {
    if (b.have) return Promise.resolve();
    if (b.who === this && b.promise) return b.promise;
    b.who = this;
    const c = b.c;
    return b.promise = b.j.load(x => this._file(c.k + '/' + (c.d === 'v' ? String(x).padStart(2, '0') : x)))
                           .then(() => {
                             if (b.who === this) {
                               b.have = true;
                               b.promise = null;
                             }
                           })
                           .catch(e => {
                             if (b.who === this) b.promise = null;
                             throw e;
                           });
  }
  async _u(c, make) {
    const b = this._lodging(c);
    if (!b) return {full: true};
    b.running++;
    try {
      await this._weights(b);
      if (b.out) return {full: true};
      return make(b.j, b);
    } finally {
      b.running--;
      b.last = Date.now();
    }
  }
  // starts preparing its weights and returns at once; hold = how many seconds it should stay awake afterwards
  rouse(c, hold = 0) {
    const b = this._lodging(c);
    if (!b) return {full: true};
    const p = this._u(c, () => 1);
    this.ctx.waitUntil(p.then(() => hold ? new Promise(r => setTimeout(r, hold * 1000)) : 0).catch(() => {}));
    return {have: !!b.have};
  }
  embed(c, ids) { return this._u(c, j => j.embed(ids)); }
  go(c, x, T, from, to) { return this._u(c, j => j.go(x, T, from, to)); }
  surprise(c, x, next) { return this._u(c, j => j.surprise(x, next)); }
  words(c, line) {
    return this._u(c, async (j, b) => {
      const sl = b.sl ||= new Words(await new Response(await this._file('vocabulary')).arrayBuffer());
      return sl.prepare(line);
    });
  }
}
const list = k =>
    [...LAYER_SIZE.map(([from, to]) => ({k, d: 'v', from, to})),
     ...VOCABULARIES.map(([from, to]) => ({k, d: 's', from, to}))];
const ALL = [...list('S'), ...list('V')];
export const PARTS = ALL.length;
/* the conductor: knows where each part lives, and leads the line through them */
export class Cloud {
  constructor(env, store) {
    this.env = env;
    this.s = store;
  }
  name(c) { return (this.s.get('names') || {})[key(c)] || 0; }
  stub(c, p) {
    return this.env.CAST.get(this.env.CAST.idFromName(key(c) + (p ? '/' + p : '')), {locationHint: 'weur'});
  }
  // another attempt under another name; if another call has done it meanwhile, that one is followed
  next(c, p) {
    const m = this.s.get('names') || {};
    if ((m[key(c)] || 0) === p) {
      m[key(c)] = p + 1;
      this.s.put('names', m);
    }
  }
  async call(c, what, ...a) {
    let error;
    for (let i = 0, falls = 0; i < 16; i++) {
      const p = this.name(c);
      try {
        const r = await this.stub(c, p)[what](c, ...a);
        if (!r.full) return r;
        error = new Error('no place for ' + key(c));
        this.next(c, p);
      } catch (e) {
        error = e;
        if (++falls > 1) break;
        if (/memory|reset/i.test(String(e && e.message))) this.next(c, p);
      }
    }
    throw error;
  }
  rouse(hold) { return Promise.all(ALL.map(c => this.call(c, 'rouse', hold))); }
  // step: how many layers at a time; 1 = one by one, should the provider allow only little work at once
  parts(k, step) {
    const z = list(k);
    return {
      words: z.filter(c => c.d === 's').map(c => ({
                                              embed: ids => this.call(c, 'embed', ids),
                                              surprise: (x, d) => this.call(c, 'surprise', x, d)
                                            })),
      layers: z.filter(c => c.d === 'v').flatMap(c => {
        const v = [];
        for (let l = c.from; l < c.to; l += step) {
          const to = Math.min(c.to, l + step);
          v.push({go: (x, T) => this.call(c, 'go', x, T, l, to)});
        }
        return v;
      })
    };
  }
  async read(line, step = 4) {
    const first = ALL.find(c => c.d === 's');
    this.rouse(0).catch(() => {});
    const p = await this.call(first, 'words', line);
    const [S, V] = await Promise.all(['S', 'V'].map(k => readMind(this.parts(k, step), p.ids, p.guest)));
    return {S, V, guest: p.guest, bytes: p.bytes};
  }
}
