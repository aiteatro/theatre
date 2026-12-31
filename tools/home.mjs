// AITeatro · home.mjs · The minds on this computer. As long as this window runs, the house on the web has its
// two minds here. Needs Node 22+ and about 1.5 GB of free memory.
//     node tools/home.mjs           connects to schism.aiteatro.com  (--local = the house on this computer)
// The computer connects out to the house; nothing on it is opened from outside. The lines are written down
// nowhere.
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
const W = new URL('../', import.meta.url).pathname;
if (!isMainThread) {
  const M = await import('../src/mind.js');
  const parts = await M.inNode(workerData.k, W);
  parentPort.postMessage({up: true});
  parentPort.on('message', async m => {
    try {
      const y = await M.readMind(parts, m.ids, m.guest);
      parentPort.postMessage({
        id: m.id,
        path: Buffer.from(y.path.buffer, y.path.byteOffset, y.path.byteLength).toString('base64'),
        nll: y.nll
      });
    } catch (e) { parentPort.postMessage({id: m.id, error: String(e && e.message)}); }
  });
} else {
  const {ADDRESS, key} = await import('./common.mjs');
  const M = await import('../src/mind.js');
  const b = readFileSync(W + 'public/minds/vocabulary.bin');
  const sl = new M.Words(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const time = () => new Date().toLocaleTimeString('en-GB');
  console.log(time(), 'Waking both minds (about fifteen seconds)…');
  const vl = {};
  const waiting = new Map();
  await Promise.all(['S', 'V'].map(k => new Promise((r, j) => {
                                     const w = vl[k] =
                                         new Worker(new URL(import.meta.url), {workerData: {k}});
                                     w.on('error', j);
                                     w.on('message', m => {
                                       if (m.up) return r();
                                       const c = waiting.get(m.id + k);
                                       if (c) {
                                         waiting.delete(m.id + k);
                                         c(m);
                                       }
                                     });
                                   })));
  const read = async (id, line) => {
    const p = sl.prepare(line);
    const [S, V] = await Promise.all(['S', 'V'].map(k => new Promise(r => {
                                                      waiting.set(id + k, r);
                                                      vl[k].postMessage({id, ids: p.ids, guest: p.guest});
                                                    })));
    if (S.error || V.error) throw new Error(S.error || V.error);
    return {id, guest: p.guest, bytes: p.bytes, S: {path: S.path, nll: S.nll}, V: {path: V.path, nll: V.nll}};
  };
  let attempt = 0, ws;
  const join = () => {
    const w = ws = new WebSocket(
        ADDRESS.replace(/^http/, 'ws') + '/_/home', {headers: {Authorization: 'Bearer ' + key()}});
    let alive = Date.now(), pulse;
    w.onopen = () => {
      attempt = 0;
      console.log(time(), 'The minds are in the house', ADDRESS, '(end: ctrl+C)');
      w.send(JSON.stringify({hello: 1}));
      pulse = setInterval(() => {
        if (Date.now() - alive > 95000) return w.close();
        w.send('ping');
      }, 30000);
    };
    w.onmessage = async e => {
      alive = Date.now();
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      const t = Date.now();
      try {
        w.send(JSON.stringify(await read(m.id, m.line)));
        console.log(time(), 'they have read somebody in', ((Date.now() - t) / 1000).toFixed(1), 's');
      } catch (x) {
        w.send(JSON.stringify({id: m.id, error: String(x && x.message)}));
        console.log(time(), 'could not read:', x && x.message);
      }
    };
    w.onerror = () => {};
    w.onclose = e => {
      clearInterval(pulse);
      if (e.reason === 'others have come') {
        console.log(time(), 'The house already has minds from another window. Ending.');
        process.exit(0);
      }
      const s = Math.min(60, 3 * 2 ** attempt++);
      console.log(time(), `The house has disconnected (${e.code || 'no code'}), trying again in ${s} s.`);
      setTimeout(join, s * 1000);
    };
  };
  join();
  process.on('SIGINT', () => {
    console.log('\nThe minds are leaving.');
    try {
      ws.close(1000);
    } catch {}
    setTimeout(() => process.exit(0), 400);
  });
}
