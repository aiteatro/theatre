// AITeatro · deploy.mjs · Deploys the house to https://schism.aiteatro.com. The front page of aiteatro.com is
// not touched.
//     node tools/deploy.mjs [--yes] [--house]
// Steps: tests on this computer → are these the right minds → upload → key → waiting for the address → a test of
// the minds in the cloud → if it passes, the lights go on → a walk through the public doors.
// --house changes only the house and leaves its addresses and its key alone. GitHub deploys like this
// (.github/workflows/house.yml): the token it has opens nothing else.
// A computer without the file .key never makes a new key for a house that already has one.
import {spawnSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {prepare} from './in-my-place.mjs';
import {W, ADDRESS, api} from './common.mjs';
const HOUSE = process.argv.includes('--house');
const question = async q => {
  const rl = createInterface({input: process.stdin, output: process.stdout});
  const a = await rl.question(q);
  rl.close();
  return a.trim().toLowerCase();
};
const end = (t, k = 1) => {
  console.log('\n' + t);
  process.exit(k);
};
const env = {
  ...process.env,
  WRANGLER_SEND_METRICS: 'false'
};
const run = (c, a, o = {}) => spawnSync(c, a, {cwd: W, stdio: 'inherit', env, ...o}).status === 0;
console.log('AITeatro → ' + ADDRESS + '\n');
if (!existsSync(W + 'public/minds/V/end.bin') && !run('node', ['tools/pack.mjs']))
  end('The minds could not be packed.');
if (!run('node', ['tools/build.mjs'])) end('The stage could not be built.');
for (const t of ['door', 'opening'])
  if (!run('node', [`tests/${t}.mjs`])) end('The tests did not pass, nothing was deployed.');
// a house without its minds goes dark, and other minds would not be the ones the guests were measured by
const others = readFileSync(W + 'tests/minds.sha256', 'utf8').trim().split('\n').filter(l => {
  const [right, f] = l.split(/\s+/);
  const p = W + 'public/minds/' + f;
  return !existsSync(p) || createHash('sha256').update(readFileSync(p)).digest('hex') !== right;
});
if (others.length)
  end(`These are not the minds of the house, ${others.length} files are missing or differ. Run: node tools/pack.mjs`);
console.log('The minds: both complete, every byte as it should be');
let keyed = existsSync(W + '.key');
let first = false;
if (!keyed && !HOUSE) {
  const r = spawnSync('wrangler', ['secret', 'list'], {cwd: W, env, encoding: 'utf8'});
  first = r.status !== 0 && /10007|does not exist/i.test(r.stdout + r.stderr);
  if (r.status !== 0 && !first) end('Could not find out whether the house has a key. Is wrangler logged in?');
  if (r.status === 0 && !r.stdout.includes('"KEY"')) first = true;
}
if (!process.argv.includes('--yes') &&
    await question(
        '\nAbout 1.2 GB will be uploaded (tens of minutes the first time; if it is interrupted, it goes on where it stopped).\nThis changes ' +
        ADDRESS + '. Write YES: ') !== 'yes')
  end('Nothing happened.', 0);
// --house: the same settings without the addresses, for a token that may change only the house
let releasePilot;
const SETTINGS = W + 'wrangler.house.json';
if (HOUSE) {
  const s = JSON.parse(
      readFileSync(W + 'wrangler.jsonc', 'utf8').replace(/("(?:\\.|[^"\\])*")|\/\/.*/g, (m, text) => text || ''));
  delete s.routes;
  releasePilot = prepare(s);
  writeFileSync(SETTINGS, JSON.stringify(s, null, 2));
}
// immediate: the house has to change together with its entrance, otherwise for minutes they do not understand
// each other
const up = run(
    'wrangler',
    ['deploy', ...(HOUSE ? ['--config', SETTINGS] : []), '--durable-objects-code-update-mode', 'immediate']);
rmSync(SETTINGS, {force: true});
if (!up) end('The upload did not work. Run it again, files that are done are not uploaded twice.');
if (first) {
  writeFileSync(W + '.key', randomBytes(32).toString('hex') + '\n', {mode: 0o600});
  keyed = true;
}
if (keyed && !HOUSE &&
    !run(
        'wrangler', ['secret', 'put', 'KEY'],
        {input: readFileSync(W + '.key'), stdio: ['pipe', 'inherit', 'inherit']}))
  end('The key of the house could not be stored. Run it again.');
process.stdout.write('\nWaiting for the address to answer (a new certificate may take a few minutes) ');
const state = async () => {
  if (keyed) return api('state', null, 8000);
  const r = await fetch(
      ADDRESS + '/state', {headers: {'User-Agent': 'aiteatro-test/1'}, signal: AbortSignal.timeout(8000)});
  return r.json();
};
let s = null;
for (let i = 0; i < 90 && !s; i++) {
  try {
    s = await state();
  } catch {
    process.stdout.write('.');
    await new Promise(r => setTimeout(r, 7000));
  }
}
if (!s) end('The address does not answer yet. Try in a while: node tests/live.mjs');
if (keyed) {
  console.log('\nThe house stands. Testing the minds in the cloud…');
  const {test} = await import('./manage.mjs');
  let step = 0;
  for (const k of [4, 2, 1]) {
    try {
      await test('cloud', k);
      step = k;
      break;
    } catch (e) { console.log(`  at ${k} layers at a time did not pass: ${e.message}`); }
  }
  if (step) {
    await api('set', {cloud: 1, step});
    console.log('\nThe minds live in the cloud. The house is lit: ' + ADDRESS);
  } else
    console.log(
        '\nThe minds do not run in the cloud for free. The house stays dark for now; it lights up when you run: node tools/home.mjs (on any computer that stays switched on).');
} else
  console.log(s.dark ? '\nThe house stands, but it is dark.' : '\nThe house stands and it is lit: ' + ADDRESS);
if (!run('node', ['tests/live.mjs', ADDRESS])) end('The live checks failed.');
if (releasePilot) {
  if (s.dark) end('The original theatre is dark. Leaving the new score closed.');
  await releasePilot(ADDRESS);
}
process.exit(0);
