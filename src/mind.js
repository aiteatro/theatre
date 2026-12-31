// AITeatro · mind.js · A mind divided into parts that read one line together. Runs the same on the web and in
// Node.
// It never answers: the house stops it at the end of its last layer, just before the first word of an answer.
export const D = 1024;
export const LAYERS = 28;
export const WORDS = 151936;
export const PARTS = 8;
export const MAXT = 256;
// chosen by measurement: from this place the lights find a kindred one in about four cases out of five
export const STOP_BEFORE = '\nWhat this person really wants is';
const align = x => (x + 15) & ~15;
const PAGE = 65536;
class Core {
  constructor(module) {
    this.e = new WebAssembly.Instance(module, {}).exports;
    this.m = this.e.memory;
    this.from = align(this.e.base());
  }
  grow(end) {
    const p = Math.ceil((end - this.m.buffer.byteLength) / PAGE);
    if (p > 0) this.m.grow(p);
  }
  // pours a file straight into the memory of the core; there is never a second copy
  async pour(to, size, source) {
    const z = await source;
    if (z instanceof Uint8Array) {
      if (z.length !== size) throw new Error('a part of the mind has a different size: ' + z.length);
      new Uint8Array(this.m.buffer, to, size).set(z);
      return;
    }
    let n = 0;
    const r = z.getReader();
    for (;;) {
      const {done, value} = await r.read();
      if (done) break;
      if (n + value.length > size) throw new Error('a part of the mind is longer than it should be');
      new Uint8Array(this.m.buffer, to + n, value.length).set(value);
      n += value.length;
    }
    if (n !== size) throw new Error('a part of the mind arrived incomplete: ' + n + ' of ' + size);
  }
}
/* several layers in a row */
export class Layers extends Core {
  constructor(module, from, to) {
    super(module);
    this.l0 = from;
    this.n = to - from;
    this.V = this.e.size();
    this.rot = align(this.from + this.n * this.V);
    this.x = align(this.rot + MAXT * 64 * 4 * 2);
    this.grow(this.x + MAXT * D * 4);
    const c = new Float32Array(this.m.buffer, this.rot, MAXT * 64);
    const s = new Float32Array(this.m.buffer, this.rot + MAXT * 256, MAXT * 64);
    for (let t = 0; t < MAXT; t++)
      for (let i = 0; i < 64; i++) {
        const w = t / Math.pow(1e6, 2 * i / 128);
        c[t * 64 + i] = Math.cos(w);
        s[t * 64 + i] = Math.sin(w);
      }
  }
  rent(from) {
    this.l0 = from;
    return this;
  }
  get bytes() { return this.m.buffer.byteLength; }
  load(put) {
    return Promise.all(
        Array.from({length: this.n}, (_, i) => this.pour(this.from + i * this.V, this.V, put(this.l0 + i))));
  }
  // x: T·D numbers; returns them after layers from..to (nothing = all that are here), and the state at the
  // last word after each of them
  go(x, T, from = this.l0, to = this.l0 + this.n) {
    const workspace = align(this.x + T * D * 4);
    this.grow(workspace + this.e.workspace(T));
    new Float32Array(this.m.buffer, this.x, T * D).set(x);
    const states = new Float32Array((to - from) * D);
    for (let l = from; l < to; l++) {
      this.e.layer(this.from + (l - this.l0) * this.V, this.x, T, workspace, this.rot, this.rot + MAXT * 256);
      states.set(new Float32Array(this.m.buffer, this.x + (T - 1) * D * 4, D), (l - from) * D);
    }
    return {x: new Float32Array(this.m.buffer, this.x, T * D).slice(), states};
  }
}
/* a part of the vocabulary: puts the words in at the beginning and measures the surprise at the end */
export const R = WORDS / PARTS;
export const PART_SIZE = R * (D / 64) * 4 + R * D;
export class Vocabulary extends Core {
  constructor(module, from, to) {
    super(module);
    this.c0 = from;
    this.n = to - from;
    this.nw = align(this.from + this.n * PART_SIZE);
    this.x = align(this.nw + D * 4);
    this.grow(this.x + MAXT * D * 4);
  }
  rent(from) {
    this.c0 = from;
    return this;
  }
  get bytes() { return this.m.buffer.byteLength; }
  load(put) {
    return Promise.all([
      ...Array.from(
          {length: this.n},
          (_, i) => this.pour(this.from + i * PART_SIZE, PART_SIZE, put('words' + (this.c0 + i)))),
      this.pour(this.nw, D * 4, put('end'))
    ]);
  }
  has(id) {
    const c = Math.floor(id / R);
    return c >= this.c0 && c < this.c0 + this.n ? this.from + (c - this.c0) * PART_SIZE : 0;
  }
  embed(ids) {
    this.grow(this.x + MAXT * D * 4);
    const out = new Float32Array(ids.length * D);
    ids.forEach((id, t) => {
      const m = this.has(id);
      if (!m) return;
      this.e.word(m, R, id % R, this.x);
      out.set(new Float32Array(this.m.buffer, this.x, D), t * D);
    });
    return out;
  }
  // x: the states at places 0..n-1 of the guest's line, next: the word that really followed at each of them
  surprise(x, next) {
    const T = next.length;
    const mx = align(this.x + T * D * 4);
    const su = mx + T * 4;
    const st = align(su + T * 4);
    this.grow(st + T * D * 8 + 1024);
    new Float32Array(this.m.buffer, this.x, T * D).set(x.subarray(0, T * D));
    new Float32Array(this.m.buffer, mx, T).fill(-1e30);
    new Float32Array(this.m.buffer, su, T).fill(0);
    for (let i = 0; i < this.n; i++)
      this.e.surprise(this.from + i * PART_SIZE, R, this.nw, this.x, T, mx, su, st);
    const a = [...new Float32Array(this.m.buffer, mx, T)];
    const b = [...new Float32Array(this.m.buffer, su, T)];
    const c = next.map((id, t) => {
      const m = this.has(id);
      return m ? this.e.one(m, R, id % R, this.nw, this.x + t * D * 4, st) : null;
    });
    return {mx: a, su: b, number: c};
  }
}
/* which layers and which parts of the vocabulary belong to which part of the mind: on the web one part may
   have at most 128 MB, its working memory included */
export const LAYER_SIZE = [[0, 4], [4, 8], [8, 12], [12, 16], [16, 20], [20, 24], [24, 28]];
export const VOCABULARIES = [[0, 3], [3, 6], [6, 8]];
// a whole mind in one computer (tests, measuring, a home for the minds); reads the weights from public/minds
export async function inNode(k, W) {
  const {readFileSync} = await import('node:fs');
  const module = new WebAssembly.Module(readFileSync(W + 'core/core.wasm'));
  const read = f => new Uint8Array(readFileSync(W + 'public/minds/' + k + '/' + f + '.bin'));
  const c = {
    layers: LAYER_SIZE.map(([a, b]) => new Layers(module, a, b)),
    words: VOCABULARIES.map(([a, b]) => new Vocabulary(module, a, b))
  };
  for (const x of c.layers) await x.load(l => read(String(l).padStart(2, '0')));
  for (const x of c.words) await x.load(f => read(f));
  return c;
}
const rms = (a, o) => {
  let s = 0;
  for (let i = 0; i < D; i++) s += a[o + i] * a[o + i];
  return 1 / Math.sqrt(s / D + 1e-6);
};
// parts: {words:[2], layers:[6]} with the methods embed, go, surprise (they may also be on another computer)
export async function readMind(parts, ids, guest) {
  const T = ids.length;
  const pieces = await Promise.all(parts.words.map(s => s.embed(ids)));
  let x = pieces[0];
  for (let k = 1; k < pieces.length; k++)
    for (let i = 0; i < x.length; i++) x[i] += pieces[k][i];
  const path = new Float32Array(LAYERS * D);
  let l = 0;
  for (const v of parts.layers) {
    const r = await v.go(x, T);
    x = r.x;
    path.set(r.states, l * D);
    l += r.states.length / D;
  }
  for (let q = 0; q < LAYERS; q++) {
    const s = rms(path, q * D);
    for (let i = 0; i < D; i++) path[q * D + i] *= s;
  }
  let nll = 0;
  if (guest > 1) {
    const next = ids.slice(1, guest);
    const r = await Promise.all(parts.words.map(s => s.surprise(x.slice(0, (guest - 1) * D), next)));
    for (let t = 0; t < next.length; t++) {
      let m = -1e30;
      let c = 0;
      for (const q of r) {
        if (q.mx[t] > m) m = q.mx[t];
        if (q.number[t] !== null) c = q.number[t];
      }
      let s = 0;
      for (const q of r) s += q.su[t] * Math.exp(q.mx[t] - m);
      nll += m + Math.log(s) - c;
    }
  }
  // a broken state must not reach the stage
  for (const q of path)
    if (!(q > -1e30 && q < 1e30)) throw new Error('the mind returned something that is not a number');
  // path: 28 states at the last word; the last of them is where the house stopped the mind
  return {path, nll};
}
/* divides a line into words as the model knows them */
const PIECES =
    /'(?:[sS]|[tT]|[rR][eE]|[vV][eE]|[mM]|[lL][lL]|[dD])|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}| ?[^\s\p{L}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+/gu;
export class Words {
  constructor(buf) {
    const u = new Uint32Array(buf);
    this.byte = u.subarray(0, 256);
    const sp = u.subarray(256);
    const n = sp.length / 3;
    this.n = n;
    this.sp = sp;
    const N = this.N = 1 << 19;
    this.h = new Int32Array(N).fill(-1);
    for (let i = 0; i < n; i++) {
      let q = this.where(sp[i * 3], sp[i * 3 + 1]);
      while (this.h[q] >= 0) q = (q + 1) & (N - 1);
      this.h[q] = i;
    }
    this.end = this.numbers(STOP_BEFORE);
  }
  where(a, b) { return (Math.imul(a, 0x9E3779B1) ^ Math.imul(b, 0x85EBCA6B)) >>> 13 & (this.N - 1); }
  order(a, b) {
    let q = this.where(a, b);
    for (;;) {
      const i = this.h[q];
      if (i < 0) return -1;
      if (this.sp[i * 3] === a && this.sp[i * 3 + 1] === b) return i;
      q = (q + 1) & (this.N - 1);
    }
  }
  numbers(t) {
    const out = [];
    const enc = new TextEncoder();
    for (const k of t.normalize('NFC').match(PIECES) || []) {
      let p = Array.from(enc.encode(k), b => this.byte[b]);
      for (;;) {
        let r = -1;
        for (let i = 0; i + 1 < p.length; i++) {
          const q = this.order(p[i], p[i + 1]);
          if (q >= 0 && (r < 0 || q < r)) r = q;
        }
        if (r < 0) break;
        const a = this.sp[r * 3];
        const b = this.sp[r * 3 + 1];
        const c = this.sp[r * 3 + 2];
        const n = [];
        for (let i = 0; i < p.length; i++)
          if (i + 1 < p.length && p[i] === a && p[i + 1] === b) {
            n.push(c);
            i++;
          } else n.push(p[i]);
        p = n;
      }
      out.push(...p);
    }
    return out;
  }
  // the words of the line with the unfinished ending, how many of them belong to the guest, and how many
  // bytes the line has after its first word
  prepare(line) {
    const v = line.normalize('NFC');
    const ids = this.numbers(v).slice(0, MAXT - this.end.length);
    const enc = new TextEncoder();
    let b = enc.encode(v).length;
    const first = this.bytes(ids[0]);
    return {ids: [...ids, ...this.end], guest: ids.length, bytes: Math.max(1, b - first)};
  }
  bytes(id) {
    if (!this._b) {
      const b = this._b = new Map();
      for (const x of this.byte) b.set(x, 1);
      for (let i = 0; i < this.n; i++)
        b.set(this.sp[i * 3 + 2], (b.get(this.sp[i * 3]) || 1) + (b.get(this.sp[i * 3 + 1]) || 1));
    }
    return this._b.get(id) || 1;
  }
}
