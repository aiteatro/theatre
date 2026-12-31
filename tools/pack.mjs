// AITeatro · pack.mjs · Turns the original weights of both minds into files for the web: one file for each
// layer, the vocabulary in eight parts.
//     node tools/pack.mjs            (about a minute; writes 1.3 GB to public/minds/)
// The weights are rounded to 8 bits, every 64 numbers have a scale of their own. The original files are not
// changed.
import {openSync, readSync, closeSync, writeFileSync, readFileSync, mkdirSync, existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const HERE = new URL('../', import.meta.url).pathname;
const ORIGINAL = process.env.AITEATRO_WEIGHTS || HERE + 'weights/';
const TO = HERE + 'public/minds/';
const D = 1024;
const LAYERS = 28;
const G = 64;
const WORDS = 151936;
const PARTS = 8;
const M = {
  S: 'raw',
  V: 'taught'
};
export function header(fd) {
  const b = Buffer.alloc(8);
  readSync(fd, b, 0, 8, 0);
  const n = Number(b.readBigUInt64LE());
  const h = Buffer.alloc(n);
  readSync(fd, h, 0, n, 8);
  return {since: 8 + n, h: JSON.parse(h.toString())};
}
function mind(k) {
  const to = TO + k + '/';
  mkdirSync(to, {recursive: true});
  const fd = openSync(ORIGINAL + M[k] + '/model.safetensors', 'r');
  const {since, h} = header(fd);
  const u32 = new Uint32Array(1 << 21);
  const f32 = new Float32Array(u32.buffer);
  const numbers = (name, from = 0, howMany = null) => {
    const t = h[name];
    if (t.dtype !== 'BF16') throw new Error('an unknown format of weights: ' + name);
    const n = howMany ?? t.shape.reduce((a, b) => a * b, 1);
    const b = Buffer.allocUnsafe(n * 2);
    readSync(fd, b, 0, n * 2, since + t.data_offsets[0] + from * 2);
    return new Uint16Array(b.buffer, b.byteOffset, n);
  };
  const toFloats = u => {
    const o = new Float32Array(u.length);
    const q = new Uint32Array(o.buffer);
    for (let i = 0; i < u.length; i++) q[i] = u[i] << 16;
    return o;
  };
  const matrix = u => {
    const g = u.length / G;
    const scales = new Float32Array(g);
    const w = new Int8Array(u.length);
    for (let a = 0; a < u.length; a += u32.length) {
      const n = Math.min(u32.length, u.length - a);
      for (let i = 0; i < n; i++) u32[i] = u[a + i] << 16;
      for (let i = 0; i < n; i += G) {
        let m = 0;
        for (let j = i; j < i + G; j++) {
          const x = f32[j] < 0 ? -f32[j] : f32[j];
          if (x > m) m = x;
        }
        const s = m / 127 || 1e-12;
        const r = 1 / s;
        scales[(a + i) / G] = s;
        for (let j = i; j < i + G; j++) {
          const x = f32[j] * r;
          w[a + j] = x < 0 ? -((.5 - x) | 0) : (x + .5) | 0;
        }
      }
    }
    return [scales, w];
  };
  const save = (f, parts) =>
      writeFileSync(to + f, Buffer.concat(parts.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength))));
  for (let l = 0; l < LAYERS; l++) {
    const p = 'model.layers.' + l + '.';
    const m = x => matrix(numbers(p + x + '.weight'));
    const n = x => toFloats(numbers(p + x + '.weight'));
    save(String(l).padStart(2, '0') + '.bin', [
      n('input_layernorm'), n('self_attn.q_norm'), n('self_attn.k_norm'), n('post_attention_layernorm'),
      ...m('self_attn.q_proj'), ...m('self_attn.k_proj'), ...m('self_attn.v_proj'), ...m('self_attn.o_proj'),
      ...m('mlp.gate_proj'), ...m('mlp.up_proj'), ...m('mlp.down_proj')
    ]);
    if (l % 7 === 6) console.log('  ' + M[k] + ': ' + (l + 1) + ' of ' + LAYERS + ' layers');
  }
  const r = WORDS / PARTS;
  for (let c = 0; c < PARTS; c++)
    save('words' + c + '.bin', matrix(numbers('model.embed_tokens.weight', c * r * D, r * D)));
  save('end.bin', [toFloats(numbers('model.norm.weight'))]);
  closeSync(fd);
  console.log('  ' + M[k] + ': done');
}
// the vocabulary: the numbers of the words by bytes, the pairs that are joined (in the order in which the
// model learned it), and the length of every word in bytes
function vocabulary() {
  const d = JSON.parse(readFileSync(ORIGINAL + 'raw/tokenizer.json', 'utf8'));
  const v = d.model.vocab;
  const b = [];
  for (let x = 33; x < 127; x++) b.push(x);
  for (let x = 161; x < 173; x++) b.push(x);
  for (let x = 174; x < 256; x++) b.push(x);
  const c = b.slice();
  let n = 0;
  for (let x = 0; x < 256; x++)
    if (!b.includes(x)) {
      b.push(x);
      c.push(256 + n++);
    }
  const byte = new Uint32Array(256);
  b.forEach((x, i) => byte[x] = v[String.fromCharCode(c[i])]);
  const M = d.model.merges;
  const sp = new Uint32Array(M.length * 3);
  M.forEach((m, i) => {
    const [a, z] = typeof m === 'string' ? m.split(' ') : m;
    sp[i * 3] = v[a];
    sp[i * 3 + 1] = v[z];
    sp[i * 3 + 2] = v[a + z];
    if (v[a] === undefined || v[z] === undefined || v[a + z] === undefined)
      throw new Error('the vocabulary does not fit: ' + m);
  });
  mkdirSync(TO, {recursive: true});
  writeFileSync(TO + 'vocabulary.bin', Buffer.concat([byte, sp].map(q => Buffer.from(q.buffer))));
  console.log('  vocabulary: ' + M.length + ' joins');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv[2];
  if (a === 'S' || a === 'V') mind(a);
  else {
    for (const k in M)
      if (!existsSync(ORIGINAL + M[k] + '/model.safetensors')) {
        console.error(
            'The original weights are missing in ' + ORIGINAL +
            '. Put model.safetensors and tokenizer.json of Qwen/Qwen3-0.6B-Base into weights/raw and those of Qwen/Qwen3-0.6B into weights/taught');
        process.exit(1);
      }
    vocabulary();
    const r = await Promise.all(
        ['S', 'V'].map(k => new Promise(r => spawn(process.execPath, [fileURLToPath(import.meta.url), k], {
                                               stdio: 'inherit'
                                             }).on('exit', r))));
    process.exit(Math.max(...r));
  }
}
