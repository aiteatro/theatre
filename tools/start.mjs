// AITeatro · start.mjs · Opens the whole house on this computer: http://localhost:8791. Nothing is published.
//   node tools/start.mjs            (needs wrangler, the tool of Cloudflare; no account is needed)
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, writeFileSync} from 'node:fs';
const W = new URL('../', import.meta.url).pathname;
const HOME = 'http://localhost:8791';
const run = tool => spawnSync(process.execPath, [tool], {cwd: W, stdio: 'inherit'}).status === 0;
if (!existsSync(W + '.dev.vars')) writeFileSync(W + '.dev.vars', 'LOCAL=1\nKEY=local\n');
if (!existsSync(W + 'public/minds/V/end.bin') && !run('tools/pack.mjs')) process.exit(1);
if (!run('tools/build.mjs')) process.exit(1);
const house = spawn(
    'wrangler',
    [
      'dev', '--local', '--port', '8791', '--ip', '127.0.0.1', '--host', 'localhost:8791',
      '--show-interactive-dev-session=false'
    ],
    {cwd: W, stdio: 'inherit', env: {...process.env, WRANGLER_SEND_METRICS: 'false'}});
house.on('error', () => {
  console.log('wrangler is missing. It is installed by: npm install --global wrangler');
  process.exit(1);
});
house.on('exit', k => process.exit(k ?? 0));
let open = false;
for (let i = 0; i < 90 && !open; i++) {
  try {
    open = (await fetch(HOME + '/robots.txt', {signal: AbortSignal.timeout(1000)})).ok;
  } catch {}
  if (!open) await new Promise(r => setTimeout(r, 1000));
}
await fetch(HOME + '/_/set', {method: 'POST', headers: {Authorization: 'Bearer local'}, body: '{"cloud":1}'});
console.log(`\nThe house is open: ${HOME}\nInvented guests, in another window: node tools/seat.mjs\nEnd: ctrl+C\n`);
