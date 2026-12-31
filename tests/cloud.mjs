// AITeatro · cloud.mjs · Imitates the cloud in Node: several “computers”, each with a memory of its own and
// room for one lodger only; objects land on them at random.
//     node tests/cloud.mjs          (about half a minute, needs 1.5 GB of free memory)
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Store} from './stand-in.mjs';
const W = new URL('../', import.meta.url).pathname;
const MACHINES = 26;
const buf = f => {
  const b = readFileSync(W + f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
let good = 0;
let wrong = 0;
let files = 0;
let fall = 0;
const check = (what, ok, n = '') => {
  if (ok) good++;
  else {
    wrong++;
    console.log('  NOT RIGHT:', what, n);
  }
};
const machines =
    await Promise.all(Array.from({length: MACHINES}, (_, i) => import('../src/minds.js?machine=' + i)));
const {Eye} = await import('../src/eye.js');
const eye = new Eye(buf('src/eye.bin'));
const env = {
  ASSETS: {
    async fetch(u) {
      files++;
      if (fall > 0) {
        fall--;
        throw new Error('network');
      }
      try {
        return new Response(readFileSync(W + 'public' + new URL(u).pathname));
      } catch { return new Response('', {status: 404}); }
    }
  }
};
const alive = new Map();
const where = n => createHash('sha256').update(n).digest().readUInt32LE(0) % MACHINES;
const putToSleep = () => alive.clear();  // the objects fall asleep, the memory of the machines stays
env.CAST = {
  idFromName: n => n,
  get: n => new Proxy({}, {
    get: (_, what) => async (...a) => {
      if (!alive.has(n))
        alive.set(n, new machines[where(n)].Cast({waitUntil(p) { p.catch(() => {}); }}, env));
      return structuredClone(await alive.get(n)[what](...structuredClone(a)));
    }
  })
};
const ref = JSON.parse(readFileSync(W + 'tests/reference.json', 'utf8'));
const direction = b => {
  const v = Float64Array.from(new Int8Array(Buffer.from(b, 'base64')));
  let s = 0;
  for (const x of v) s += x * x;
  s = Math.sqrt(s);
  return v.map(x => x / s);
};
const kv = new Store();
const o = new machines[0].Cloud(env, kv);
const agreed = async (i, step) => {
  const t = Date.now();
  const r = await o.read(ref.lines[i], step);
  const z = eye.measure(r, r.guest, r.bytes);
  return {
    s: (Date.now() - t) / 1000,
    z: Math.min(...['S', 'V'].map(k => {
      const q = direction(ref['p' + k][i]);
      const p = z.v['p' + k];
      let s = 0;
      for (let j = 0; j < q.length; j++) s += q[j] * p[j];
      return s;
    }))
  };
};
const renames = () => Object.values(kv.get('names') || {}).reduce((a, b) => a + b, 0);
let r = await agreed(6, 4);
check('the first reading agrees with the original mind', r.z > .99, r);
console.log(`  the first reading ${r.s.toFixed(1)} s, files ${files}, renamed ${
    renames()} (that many times two parts met in one memory)`);
const s1 = files;
const p1 = renames();
r = await agreed(7, 4);
check(
    'the second one loads nothing any more', r.z > .99 && files === s1 && renames() === p1, [r, files - s1]);
putToSleep();
r = await agreed(11, 4);
check(
    'after falling asleep each part finds its weights where it left them',
    r.z > .99 && files - s1 <= 1 && renames() === p1, [r, files - s1, renames() - p1]);
r = await agreed(8, 2);
check('the same with two layers at a time', r.z > .99, r);
r = await agreed(9, 1);
check('the same with one layer at a time', r.z > .99, r);
{
  const [a, b] = await Promise.all([agreed(10, 4), agreed(12, 4)]);
  check('two lines at once do not mix', a.z > .99 && b.z > .99, [a, b]);
}
// one part moves to an occupied machine: first it is full, after a while of idleness it takes the place over
// and overwrites it
{
  const M = machines[where('x')];
  const A = new M.Cast({waitUntil() {}}, env);
  const B = new M.Cast({waitUntil() {}}, env);
  const vol = [...Array(MACHINES).keys()];
  void vol;
  const N = await import('../src/minds.js?machine=new');
  const a = new N.Cast({waitUntil() {}}, env);
  const b = new N.Cast({waitUntil() {}}, env);
  const ca = {k: 'S', d: 'v', from: 0, to: 4};
  const cb = {k: 'V', d: 'v', from: 0, to: 4};
  const cs = {k: 'S', d: 's', from: 0, to: 3};
  const x = new Float32Array(2 * 1024).fill(.01);
  const ra = await a.go(ca, x, 2, 0, 1);
  check('the first part lives there', !!ra.x);
  check('the second is told that it is full', (await b.go(cb, x, 2, 0, 1)).full === true);
  const right = Date.now;
  Date.now = () => right() + 30000;
  check('another kind of part does not get in even later', (await b.embed(cs, [1, 2])).full === true);
  const rb = await b.go(cb, x, 2, 0, 1);
  check('an idle neighbour is replaced', !!rb.x && Math.abs(rb.x[5] - ra.x[5]) > 1e-9);
  Date.now = right;
  check('and finds out that it does not live there any more', (await a.go(ca, x, 2, 0, 1)).full === true);
  const Q = await import('../src/minds.js?machine=slip');
  const q = new Q.Cast({waitUntil() {}}, env);
  fall = 1;
  let error = 0;
  try {
    await q.go(ca, x, 2, 0, 1);
  } catch { error = 1; }
  const rq = await q.go(ca, x, 2, 0, 1);
  check(
      'after a network failure it loads again, and correctly',
      error === 1 && rq.x.every((v, i) => v === ra.x[i]));
  void A;
  void B;
}
console.log(`THE CLOUD: ${good} checks are right${wrong ? `, ${wrong} NO` : ''}`);
process.exit(wrong ? 1 : 0);
