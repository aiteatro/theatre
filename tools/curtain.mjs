// AITeatro · curtain.mjs · The curtain in front of aiteatro.com: at a set moment it shows this play on the
// front page.
//     node tools/curtain.mjs raise now | midnight | "2027-01-20 19:00"      (local time of this computer)
//     node tools/curtain.mjs back         everything back, as if there had never been a curtain
//     node tools/curtain.mjs state        what is on the front page now
//     node tools/curtain.mjs rehearse     while the timer runs: walks through aiteatro.com as it will look
//                                         afterwards (with a rehearsal ticket; nobody else sees it)
// With --dry it only says what it would do.
import {spawnSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
const O = new URL('../curtain/', import.meta.url).pathname;
const TICKET = new URL('../.ticket', import.meta.url).pathname;
const DRY = process.argv.includes('--dry');
const env = {
  ...process.env,
  WRANGLER_SEND_METRICS: 'false'
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
export function when(s, now = new Date()) {
  if (s === 'now') return 'now';
  if (s === 'midnight') s = '2027-01-01 00:00';
  if (s === '13january') s = '2027-01-13 00:00';
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)$/.exec(s || '');
  if (!m) throw new Error('This time makes no sense to me. Write it like this: 2027-01-20 19:00');
  const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  if (d.getMonth() !== m[2] - 1 || d.getDate() !== +m[3]) throw new Error('There is no such day.');
  if (d <= now) throw new Error('That time has passed. If it should be at once, write: now');
  return d.toISOString().replace('.000', '');
}
const wrangler = a => {
  console.log('  $ wrangler ' + a.join(' ').replace(/REHEARSAL:\w+/, 'REHEARSAL:…'));
  if (DRY) return true;
  return spawnSync('wrangler', a, {cwd: O, stdio: 'inherit', env}).status === 0;
};
// the public page as a browser sees it
const browser =
    async (p, ticket = '', ua = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/140 Safari/537.36') => {
  const r =
      await fetch('https://aiteatro.com' + p + (p.includes('?') ? '&' : '?') + 'curtain=' + Date.now(), {
        headers: {
          'User-Agent': ua,
          Accept: ua.startsWith('Mozilla') ? 'text/html' : '*/*',
          'Accept-Language': 'sk',
          ...(ticket ? {Cookie: 'curtain=' + ticket} : {})
        },
        signal: AbortSignal.timeout(20000)
      });
  const t = await r.text();
  return {
    t,
    st: r.status,
    schism: /<title>AITeatro, a theatre for artificial/.test(t),
    babylon: /Babylon Protocol/.test(t),
    fingerprint: createHash('sha256').update(t).digest('hex').slice(0, 12)
  };
};
const back = () => wrangler(['delete', '--name', 'aiteatro-curtain', '--force']);
async function verified(what, f, attempts = 12) {
  for (let i = 0; i < attempts; i++) {
    try {
      if (await f()) return true;
    } catch {}
    await sleep(5000);
  }
  console.log('  not right: ' + what);
  return false;
}
// walks through the whole future front page with the rehearsal ticket; returns a list of what is not right
export async function test() {
  if (!existsSync(TICKET)) return ['there is no rehearsal ticket: first “raise midnight”'];
  const l = readFileSync(TICKET, 'utf8').trim();
  const wrong = [];
  const check = (what, ok) => {
    if (!ok) wrong.push(what);
  };
  const robot = 'aiteatro-test/1';
  await Promise.all([
    browser('/').then(
        x => check(
            'without the ticket Babylon has to be on the front page',
            x.st === 200 && x.babylon && !x.schism)),
    browser('/', l).then(async x => {
      check(
          'with the ticket this play has to be on the front page',
          x.st === 200 && x.schism && x.t.includes('"address":"https://aiteatro.com"'));
      const s = /src="(\/s\/stage[^"]+)"/.exec(x.t);
      check('the script of the stage', !!s && (await browser(s[1])).st === 200);
      const n = /og:image" content="([^"]+)"/.exec(x.t);
      check('the picture for sharing', !!n && (await fetch(n[1])).status === 200);
    }),
    browser('/babylon', l).then(x => check('Babylon at /babylon', x.st === 200 && x.babylon && !x.schism)),
    browser('/codex/', l).then(x => check('the other pages of Babylon stay', x.st === 200 && !x.schism)),
    browser('/', l, robot)
        .then(
            x => check(
                'a robot gets the door',
                x.st === 200 && x.t.startsWith('AITEATRO') && x.t.includes('https://aiteatro.com/for/'))),
    browser('/llms.txt', l, robot).then(x => check('llms.txt', x.t.startsWith('AITEATRO'))),
    browser('/sitemap.xml', l, robot)
        .then(
            x => check(
                'the site map has both works',
                x.st === 200 &&
                    ['/codex/', '/llms.txt', '/census', '/babylon'].every(
                        p => x.t.includes('https://aiteatro.com' + p + '<')))),
    browser('/sitemap.xml')
        .then(
            x =>
                check('without the ticket the map is as it was', x.st === 200 && !x.t.includes('/babylon<'))),
    browser('/robots.txt', l, robot)
        .then(
            x => check(
                'robots.txt invites',
                x.t.includes('Here you may go everywhere') &&
                    x.t.includes('Sitemap: https://aiteatro.com/sitemap.xml'))),
    browser('/census', l).then(x => check('the census', x.st === 200 && x.t.includes('The two minds'))),
    browser('/mcp/server-card', l, robot)
        .then(x => check('the card for tools', x.t.includes('https://aiteatro.com/mcp'))),
    fetch('https://aiteatro.com/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'User-Agent': robot,
        Cookie: 'curtain=' + l
      },
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/list', params: {}})
    })
        .then(r => r.json())
        .then(j => check('the tools (mcp)', j.result && j.result.tools.length === 5)),
    new Promise(r => {
      const w = new WebSocket('wss://aiteatro.com/live', {headers: {Cookie: 'curtain=' + l}});
      const c = setTimeout(() => {
        check('the live connection of the stage', false);
        r();
      }, 15000);
      w.onmessage = m => {
        clearTimeout(c);
        check('the live connection of the stage', JSON.parse(m.data).kind === 'state');
        w.close();
        r();
      };
      w.onerror = () => {
        clearTimeout(c);
        check('the live connection of the stage', false);
        r();
      };
    }),
  ].map(p => Promise.resolve(p).catch(e => wrong.push(String(e && e.message)))));
  return wrong;
}
async function main() {
  const [what, time] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  if (what === 'state') {
    const t = await browser('/');
    const b = await browser('/babylon');
    console.log(`aiteatro.com: ${
        t.schism      ? 'Schism' :
            t.babylon ? 'Babylon Protocol' :
                        'something else'} (${t.st}) | /babylon: ${
        b.st === 200 && b.babylon ? 'Babylon Protocol' : 'does not exist yet'}`);
    return;
  }
  if (what === 'back') {
    if (!back()) process.exit(1);
    if (DRY) return;
    const ok = await verified('Babylon has to be on the front page', async () => {
      const t = await browser('/');
      return t.babylon && !t.schism;
    });
    console.log(
        ok ?
            '\nDone. aiteatro.com is exactly as it was.' :
            '\nThe curtain is gone, but the page does not show Babylon yet. Check in a minute: node tools/curtain.mjs state');
    return;
  }
  if (what === 'rehearse') {
    const z = await test();
    console.log(
        z.length ?
            'Not right:\n  ' + z.join('\n  ') :
            'Everything is right: this is how aiteatro.com will look when the curtain goes up. Everybody else still sees Babylon Protocol.');
    process.exit(z.length ? 1 : 0);
  }
  if (what !== 'raise')
    throw new Error('Write: raise now | midnight | 13january | "2027-01-20 19:00", or: back, or: state');
  const k = when(time);
  const before = await browser('/');
  console.log(`On the front page now: ${
      before.schism      ? 'Schism' :
          before.babylon ? 'Babylon Protocol' :
                           'something else'}.`);
  const house = await fetch(
                    'https://schism.aiteatro.com/door',
                    {headers: {'User-Agent': 'aiteatro-test/1'}, signal: AbortSignal.timeout(20000)})
                    .then(async r => r.ok && /^AITEATRO/.test(await r.text()))
                    .catch(() => false);
  if (!house && !DRY) throw new Error('schism.aiteatro.com does not answer. First: node tools/deploy.mjs');
  console.log(
      k === 'now' ? 'The curtain is going up.' :
                    'The curtain goes up ' +
              new Date(k).toLocaleString('en-GB', {dateStyle: 'full', timeStyle: 'short'}) +
              '. Until then nothing changes.');
  const l = k === 'now' ? '' : randomBytes(12).toString('hex');
  if (l && !DRY) writeFileSync(TICKET, l + '\n', {mode: 0o600});
  if (!wrangler(['deploy', '--var', 'WHEN:' + k, ...(l ? ['--var', 'REHEARSAL:' + (DRY ? '…' : l)] : [])]))
    process.exit(1);
  if (DRY) return;
  await sleep(4000);
  const ok = k === 'now' ?
      await verified(
          'this play has to be on the front page, and Babylon at /babylon',
          async () => {
            const [a, b, c] = await Promise.all([browser('/'), browser('/babylon'), browser('/codex/')]);
            return a.st === 200 && a.schism && b.st === 200 && b.babylon && c.st === 200;
          }) :
      await verified('the front page must not change', async () => {
        const z = await test();
        if (z.length) console.log('  not right yet: ' + z.join(', '));
        return !z.length;
      });
  if (ok)
    console.log(
        k === 'now' ?
            '\nDone. This play is at aiteatro.com, Babylon Protocol is at aiteatro.com/babylon. Back: node tools/curtain.mjs back' :
            '\nRehearsed with a ticket at the real address: the front page, the door, the tools, the census and the live connection are right. Everybody else sees Babylon Protocol.\nThe timer runs in the cloud, this computer may be switched off. To call it off: node tools/curtain.mjs back');
  else {
    console.log('\nSomething was not right, putting everything back.');
    back();
    process.exit(1);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(e => {
    console.log(e.message);
    process.exit(1);
  });
