// AITeatro · eye.mjs · Measures the centre from which people deviate in each of the two minds, after each of
// the 28 layers.
//     node tools/eye.mjs S   and at the same time   node tools/eye.mjs V      (about 4 minutes each; the lines
//                                                                             come from tools/calibration.txt)
//     node tools/eye.mjs join                                                → src/eye.bin
// The twelve measures of the body (axes, widths, centre) and the noise limit stay as they are in the present
// src/eye.bin, so that the shadows look the same.
import {readFileSync, writeFileSync, rmSync} from 'node:fs';
import * as M from '../src/mind.js';
const W = new URL('../', import.meta.url).pathname;
const D = M.D;
const V = M.LAYERS;
const what = process.argv[2];
const f32 = p => {
  const b = readFileSync(p);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
if (what === 'S' || what === 'V') {
  const parts = await M.inNode(what, W);
  const b = readFileSync(W + 'public/minds/vocabulary.bin');
  const words = new M.Words(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const lines = readFileSync(W + 'tools/calibration.txt', 'utf8')
                    .split('\n')
                    .map(s => s.trim())
                    .filter(s => s && !s.startsWith('#'));
  const mu = new Float64Array(V * D);
  const x = [];
  const t = Date.now();
  for (const [i, v] of lines.entries()) {
    const p = words.prepare(v);
    const r = await M.readMind(parts, p.ids, 0);
    x.push(r.path);
    for (let j = 0; j < V * D; j++) mu[j] += r.path[j] / lines.length;
    if (i % 40 === 39)
      console.log(what, i + 1, 'of', lines.length, Math.round((Date.now() - t) / 1000) + ' s');
  }
  const norm = new Float32Array(V);
  for (const c of x)
    for (let l = 0; l < V; l++) {
      let s = 0;
      for (let j = 0; j < D; j++) s += (c[l * D + j] - mu[l * D + j]) ** 2;
      norm[l] += Math.sqrt(s) / x.length;
    }
  const out = new Float32Array(V + V * D);
  out.set(norm);
  out.set(mu, V);
  writeFileSync(W + 'tools/eye_' + what + '.f32', Buffer.from(out.buffer));
  console.log(
      what, 'done, deviation by layers:', [...norm].map(q => (q / Math.sqrt(D)).toFixed(2)).join(' '));
} else if (what === 'join') {
  const b = f32(W + 'src/eye.bin');
  const S = f32(W + 'tools/eye_S.f32');
  const U = f32(W + 'tools/eye_V.f32');
  b.set(S.subarray(0, V), 0);
  b.set(U.subarray(0, V), V);
  b.set(S.subarray(V), 64 + 13 * D + 16);
  b.set(U.subarray(V), 64 + 13 * D + 16 + V * D);
  writeFileSync(W + 'src/eye.bin', Buffer.from(b.buffer));
  for (const k of 'SV') rmSync(W + 'tools/eye_' + k + '.f32');
  console.log('src/eye.bin', b.byteLength, 'bytes');
} else console.log('node tools/eye.mjs S|V|join');
