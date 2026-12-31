// AITeatro · mind.mjs · Does the mind on the web (8 bits, WebAssembly) read like the original one? Compares
// it on 26 lines with a reference taken from the original.
//   node tests/mind.mjs S   and   node tests/mind.mjs V
import {readFileSync} from 'node:fs';
import * as M from '../src/mind.js';
import {Eye} from '../src/eye.js';
const k = process.argv[2] === 'V' ? 'V' : 'S';
const W = new URL('../', import.meta.url).pathname;
const D = M.D;
const buf = f => {
  const b = readFileSync(W + f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
const ref = JSON.parse(readFileSync(W + 'tests/reference.json', 'utf8'));
const eye = new Eye(buf('src/eye.bin'));
const sl = new M.Words(buf('public/minds/vocabulary.bin'));
let t = performance.now();
const parts = await M.inNode(k, W);
const loading = performance.now() - t;
const direction = b => {
  const c = new Int8Array(Buffer.from(b, 'base64').buffer.slice(0));
  const q = Buffer.from(b, 'base64');
  const v = Float64Array.from(new Int8Array(q.buffer, q.byteOffset, q.length));
  let s = 0;
  for (const x of v) s += x * x;
  s = Math.sqrt(s);
  return v.map(x => x / s);
};
const cos = (a, b) => {
  let s = 0;
  for (let i = 0; i < D; i++) s += a[i] * b[i];
  return s;
};
const v = [];
const r = [];
let time = 0;
let wrong = 1;
let nb = 0;
for (const [i, x] of ref.lines.entries()) {
  const p = sl.prepare(x);
  t = performance.now();
  const y = await M.readMind(parts, p.ids, p.guest);
  time += performance.now() - t;
  const z = eye.measure({S: y, V: y}, p.guest, p.bytes);
  v.push(z.v['p' + k]);
  r.push(direction(ref['p' + k][i]));
  wrong = Math.min(wrong, cos(v[i], r[i]));
  nb = Math.max(nb, Math.abs(z.h['npb' + k] - ref['npb' + k][i]));
}
let ok = 0;
const best = (a, q) => {
  const s = q.map(b => cos(a, b));
  return [s.indexOf(Math.max(...s)), s];
};
for (let i = 6; i < v.length; i++) {
  const [a, p] = best(v[i], v.slice(0, 6));
  const [b, q] = best(r[i], r.slice(0, 6));
  if (a === b) ok++;
  else
    console.log(
        '  another choice:', ref.lines[i], '|', p.map(x => x.toFixed(3)).join(' '), '|',
        q.map(x => x.toFixed(3)).join(' '));
}
// after rounding to 8 bits the raw mind is a little more surprised by the second word of short lines; that
// changes only the blur of a shadow, by less than a centimetre
console.log(`${k}: loaded in ${(loading / 1000).toFixed(1)} s, ${
    (time / v.length / 1000).toFixed(2)} s for a line | the worst agreement with the original ${
    wrong.toFixed(4)} | the surprise differs by at most ${nb.toFixed(3)} | pointed at the same one in ${
    ok} of ${v.length - 6}`);
process.exit(wrong > .98 && nb < .6 && ok >= v.length - 9 ? 0 : 1);
