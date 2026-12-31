// AITeatro · film.mjs · The teaser: a real visit from the live house, played frame by frame by the code of
// the stage. The words of the guests are not in it (the law of the house).
//   node film.mjs <events.json> <output without extension> <W> <H> <fps> [scale 1.5] [end in seconds, for a trial]
import http from 'node:http';
import {readFileSync, writeFileSync, mkdirSync, rmSync, existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
const [, , EVENTS_FILE, OUT, W0, H0, F0, MEASURES = '1', STOP] = process.argv;
const W = +W0;
const H = +H0;
const FPS = +F0;
const D = new URL('.', import.meta.url).pathname;
const V = new URL('../../public/', import.meta.url).pathname;
const frames = OUT + '_frames/';
rmSync(frames, {recursive: true, force: true});
mkdirSync(frames, {recursive: true});
const data = readFileSync(EVENTS_FILE, 'utf8');
const html =
    readFileSync(V + 'stage.html', 'utf8')
        .replace('{DOOR}', '')
        .replaceAll('{ADDRESS}', 'https://aiteatro.com')
        .replace('{DATA}', () => JSON.stringify({address: 'https://aiteatro.com'}))
        .replace(
            '<script type="application/json"',
            '<script src="/time.js"></script><script src="/plot.js"></script><script type="application/json"');
const server = http.createServer((q, r) => {
                     const u = q.url.split('?')[0];
                     try {
                       if (u === '/') {
                         r.setHeader('Content-Type', 'text/html; charset=utf-8');
                         return r.end(html);
                       }
                       if (u === '/time.js' || u === '/plot.js') {
                         r.setHeader('Content-Type', 'text/javascript');
                         return r.end(
                             (u === '/plot.js' ? 'window.__EVENTS=' + data + ';\n' : '') +
                             readFileSync(D + u.slice(1), 'utf8'));
                       }
                       if (u.startsWith('/s/')) {
                         let b = readFileSync(V + u.slice(1));
                         if (u.endsWith('.js')) {
                           b = b.toString().replace('cap = 1.05e6', 'cap = 4e6');
                           r.setHeader('Content-Type', 'text/javascript');
                         }
                         return r.end(b);
                       }
                     } catch {}
                     r.statusCode = 404;
                     r.end();
                   })
                   .listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r));
const PAGE = 'http://127.0.0.1:' + server.address().port + '/';
const profile = D + 'profile_' + W;
rmSync(profile, {recursive: true, force: true});
const ch = spawn(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    [
      '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, `--window-size=${W},${H}`,
      '--hide-scrollbars', '--force-device-scale-factor=1', '--mute-audio', '--use-mock-keychain',
      '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--disable-background-networking', '--disable-component-update', '--disable-sync', 'about:blank'
    ],
    {stdio: ['ignore', 'ignore', 'pipe']});
const wsU = await new Promise((r, j) => {
  let t = '';
  const c = setTimeout(() => j(new Error('Chrome did not answer: ' + t.slice(0, 400))), 30000);
  ch.stderr.on('data', d => {
    t += d;
    const m = /ws:\/\/[^\s]+/.exec(t);
    if (m) {
      clearTimeout(c);
      r(m[0]);
    }
  });
});
const port = new URL(wsU).port;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const w = new WebSocket(targets.find(c => c.type === 'page').webSocketDebuggerUrl);
await new Promise(r => w.onopen = r);
let id = 0;
const queue = new Map();
w.onmessage = m => {
  const o = JSON.parse(m.data);
  if (o.id) {
    const c = queue.get(o.id);
    queue.delete(o.id);
    o.error ? c.j(new Error(JSON.stringify(o.error))) : c.r(o.result);
  } else if (o.method === 'Runtime.exceptionThrown')
    console.log('ERROR IN THE PAGE', o.params.exceptionDetails.exception?.description?.slice(0, 400));
  else if (o.method === 'Runtime.consoleAPICalled')
    console.log('page:', o.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300));
};
const cdp = (method, params = {}) => new Promise((r, j) => {
  queue.set(++id, {r, j});
  w.send(JSON.stringify({id, method, params}));
});
const js = async (e, p = true) => {
  const o = await cdp('Runtime.evaluate', {expression: e, awaitPromise: p, returnByValue: true});
  if (o.exceptionDetails)
    throw new Error(o.exceptionDetails.exception?.description || o.exceptionDetails.text);
  return o.result.value;
};
try {
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  await cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: W, height: H, deviceScaleFactor: +MEASURES, mobile: false});
  await cdp('Page.navigate', {url: PAGE});
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 250));
    if (await js(
            'typeof __step==="function"&&!!window.SOURCE&&(__step(20),!document.querySelector("#enter").disabled)')
            .catch(() => false))
      break;
  }
  await js('__prepare()');
  const t0 = Date.now();
  let n = 0;
  const end = STOP ? +STOP : 1e9;
  for (;;) {
    await js(`__step(${1000 / FPS})`);
    const k = await js('__state()');
    if (k.t0 === null) continue;
    const s = await cdp('Page.captureScreenshot', {format: 'jpeg', quality: 94});
    writeFileSync(frames + String(n).padStart(5, '0') + '.jpg', Buffer.from(s.data, 'base64'));
    n++;
    if (n % 100 === 0)
      console.log(`frame ${n}, film ${(n / FPS).toFixed(1)} s, work ${
          ((Date.now() - t0) / 1000).toFixed(0)} s, “${k.text}”`);
    if (k.end || n / FPS >= end) break;
  }
  const snd = await js(`__wav(${n / FPS})`);
  let b = '';
  for (let i = 0; i < snd; i += 4e6) b += await js(`__wavB.slice(${i},${i + 4e6})`);
  writeFileSync(OUT + '.wav', Buffer.from(b, 'base64'));
  writeFileSync(OUT + '.txt', JSON.stringify(await js('__texts'), null, 1));
  console.log(`done: ${n} frames, ${(n / FPS).toFixed(1)} s, sound ${
      Math.round(b.length * .75 / 1e6)} MB, work ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} finally {
  try {
    w.close();
  } catch {}
  ch.kill();
  server.close();
  setTimeout(() => {
    rmSync(profile, {recursive: true, force: true});
    process.exit(0);
  }, 1500);
}
