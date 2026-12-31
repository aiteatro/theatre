// AITeatro · build.mjs · Builds the stage from stage/ into public/ (one script, the pictures of the light,
// one page).
//   node tools/build.mjs
import {readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const W = new URL('../', import.meta.url).pathname;
const J = W + 'stage/';
const V = W + 'public/';
const c = f => readFileSync(J + f, 'utf8');
const hex = b => createHash('sha256').update(b).digest('hex').slice(0, 10);
mkdirSync(V + 's', {recursive: true});
for (const f of readdirSync(V + 's')) rmSync(V + 's/' + f);
const save = (name, b) => {
  const i = name.lastIndexOf('.');
  const n = name.slice(0, i) + '.' + hex(b) + name.slice(i);
  writeFileSync(V + 's/' + n, b);
  return '/s/' + n;
};
const maps = {};
for (const z of ['wide', 'tall'])
  maps[z] = Object.fromEntries([['A', 'dA'], ['B', 'dB'], ['a', 'iA'], ['b', 'iB']].map(
      ([k, n]) => [k, save(z + '_' + n + '.webp', readFileSync(J + 'maps/' + z + '_' + n + '.webp'))]));
const js = 'const MAPS=' + JSON.stringify(maps) + ';\n' +
    ['scene.js', 'figure.js', 'picture.js', 'sound.js', 'play.js', 'live.js', 'page.js'].map(c).join('\n');
const script = save('stage.js', js);
const preview = existsSync(J + 'preview.jpg') ? save('preview.jpg', readFileSync(J + 'preview.jpg')) : '';
writeFileSync(
    V + 'stage.html',
    c('page.html')
        .replace('{SCRIPT}', () => script)
        .replace('{PREVIEW}', () => preview ? '{ADDRESS}' + preview : ''));
writeFileSync(
    V + '_headers',
    '/s/*\n  Cache-Control: public, max-age=31536000, immutable\n  X-Content-Type-Options: nosniff\n');
console.log('public/stage.html +', readdirSync(V + 's').length, 'files in s/');
