// AITeatro · record.mjs · Keeps the course of the visits for the stage (who, where the lights pointed, how
// they decided) WITHOUT the words of the guests: by the law of the house those are not for a film.
import {appendFileSync} from 'node:fs';
const A = process.argv[2];
const F = process.argv[3];
const end = Date.now() + 1000 * (+process.argv[4] || 600);
const without = h => h ? {...h, text: null, had: !!h.text} : h;
const strip = e => {
  const o = {...e};
  if ('guest' in o) o.guest = without(o.guest);
  for (const X of 'AB')
    if (Array.isArray(o[X])) o[X] = o[X].map(without);
  if (o.middle) o.middle = {...o.middle, guest: without(o.middle.guest)};
  if ('said' in o) {
    o.spoke = !!o.said;
    o.said = null;
  }
  return o;
};
let n = null;
function join() {
  const w = new WebSocket(A.replace(/^http/, 'ws') + '/live' + (n === null ? '' : '?since=' + n));
  const p = setInterval(() => {
    try {
      w.send('ping');
    } catch {}
  }, 40000);
  w.onmessage = m => {
    if (m.data === 'pong') return;
    const e = JSON.parse(m.data);
    if (e.n) n = e.n;
    appendFileSync(F, JSON.stringify({time: Date.now(), e: strip(e)}) + '\n');
  };
  w.onclose = () => {
    clearInterval(p);
    if (Date.now() < end) setTimeout(join, 3000);
  };
  w.onerror = () => {};
  setTimeout(() => w.close(), Math.max(0, end - Date.now()));
}
join();
