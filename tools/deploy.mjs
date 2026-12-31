// AITeatro · deploy.mjs · Deploys the house to https://schism.aiteatro.com. The front page of aiteatro.com is
// not touched.
// Steps: tests on this computer → upload → key → waiting for the address → a test of the minds in the cloud →
// if it passes, the lights go on.
import {spawnSync} from 'node:child_process';
import {existsSync, writeFileSync, readFileSync, readdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {W, ADDRESS, api} from './common.mjs';
const rl = createInterface({input: process.stdin, output: process.stdout});
const question = async q => (await rl.question(q)).trim().toLowerCase();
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
const count =
    ['S', 'V'].map(k => readdirSync(W + 'public/minds/' + k).filter(f => f.endsWith('.bin')).length);
if (count.some(n => n !== 37))
  end('The mind is not complete (' + count + ' files of 37). Run: node tools/pack.mjs');
if (!process.argv.includes('--yes') &&
    await question(
        '\nAbout 1.2 GB will be uploaded (tens of minutes the first time; if it is interrupted, it goes on where it stopped).\nThis creates the address schism.aiteatro.com. Write YES: ') !==
        'yes')
  end('Nothing happened.', 0);
// immediate: the house has to change together with its entrance, otherwise for minutes they do not understand
// each other
if (!run('wrangler', ['deploy', '--durable-objects-code-update-mode', 'immediate']))
  end('The upload did not work. Run it again, files that are done are not uploaded twice.');
if (!existsSync(W + '.key')) writeFileSync(W + '.key', randomBytes(32).toString('hex') + '\n', {mode: 0o600});
if (!run(
        'wrangler', ['secret', 'put', 'KEY'],
        {input: readFileSync(W + '.key'), stdio: ['pipe', 'inherit', 'inherit']}))
  end('The key of the house could not be stored. Run it again.');
process.stdout.write('\nWaiting for the address to answer (a new certificate may take a few minutes) ');
let ok = false;
for (let i = 0; i < 90 && !ok; i++) {
  try {
    await api('state', null, 8000);
    ok = true;
  } catch {
    process.stdout.write('.');
    await new Promise(r => setTimeout(r, 7000));
  }
}
if (!ok) end('The address does not answer yet. Try in a while: node tools/manage.mjs state');
console.log('\nThe house stands and it is dark inside. Testing the minds in the cloud…');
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
process.exit(0);
