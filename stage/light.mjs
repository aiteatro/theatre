// AITeatro · light.mjs · Computes the pictures of the light on the empty stage from scene.js. Needed only when the
// chairs, the lamps or the camera move; the finished pictures are kept in maps/.
//   node stage/light.mjs wide 256
//   node stage/light.mjs tall 256        (256 = rays for each point; the fewer, the more grain)
// Needs a C compiler, and Python with numpy and Pillow.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir, cpus} from 'node:os';
import './scene.js';
const HERE = new URL('./', import.meta.url).pathname;
const [shot = 'wide', rays = '256', to = HERE + 'maps/'] = process.argv.slice(2);
const {chairs, lamps, shots, light} = globalThis.SCENE;
const z = shots[shot];
if (!z) throw new Error('There are two shots: ' + Object.keys(shots).join(', '));
const [ax, ay, az] = lamps.A;
const [bx, by, bz] = lamps.B;
const scene = {...z, spp: +rays, threads: Math.min(16, cpus().length), lr: lamps.r, ...light, ax, ay, az, bx, by, bz};
chairs.forEach((c, k) => [c.x, c.z, c.ox, c.oz].forEach((v, i) => scene['ch' + k + i] = v));
const T = mkdtempSync(tmpdir() + '/light-');
const run = (...a) => execFileSync(a[0], a.slice(1), {stdio: 'inherit'});
try {
  writeFileSync(T + '/scene.txt', Object.entries(scene).map(([k, v]) => k + ' ' + v).join('\n') + '\n');
  run('cc', '-O3', '-march=native', '-ffast-math', '-o', T + '/light', HERE + 'light.c', '-lpthread', '-lm');
  run(T + '/light', T + '/scene.txt', T + '/output.f32');
  mkdirSync(to, {recursive: true});
  run('python3', HERE + 'maps.py', T + '/output.f32', String(z.W), String(z.H), to + shot + '_');
} finally { rmSync(T, {recursive: true, force: true}); }
console.log('done: ' + to + shot + '_*.webp');
