// AITeatro · pick.mjs · Picks one visit out of a recording, and the state of the room just before it.
//   node pick.mjs <recording.jsonl> [n-th from the end|list] > events.json
import {readFileSync} from 'node:fs';
const L = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(l => JSON.parse(l));
let s = null;
let v = null;
let u = null;
let before = null;
const N = [];
for (const {time, e} of L) {
  if (e.kind === 'state') {
    s = e;
    continue;
  }
  if (!s) continue;
  if (e.kind === 'calls') {
    v = e;
    before = JSON.parse(JSON.stringify({...s, now: e.t, call: 0, middle: null}));
    u = null;
  } else if (e.kind === 'point' || e.kind === 'again') {
    u = e;
  } else if ((e.kind === 'sat' || e.kind === 'left') && u) {
    if (v && before)
      N.push({
        time,
        state: before,
        calls: v,
        point: u,
        end: {kind: e.kind, thought: e.thought, gone: e.gone, said: null}
      });
    if (e.kind === 'sat') {
      const h = {...u.guest, since: Math.round(e.t)};
      s.A[u.A] = h;
      s.B[u.B] = h;
    }
    s.lastAt = e.t;
    v = null;
    u = null;
  }
}
const who = n => new Set([...n.state.A, ...n.state.B].filter(Boolean).map(h => h.id)).size;
if (process.argv[3] === 'list')
  N.forEach(
      (n, i) => console.log(
          i, new Date(n.time).toTimeString().slice(0, 8), n.calls.town, 'here', who(n), 'free',
          n.state.A.filter(x => !x).length, n.end.kind, 'agreed',
          (n.state.A[n.point.A] || {}).id === (n.state.B[n.point.B] || {}).id, 'gone',
          JSON.stringify((n.end.gone || n.point.gone || []).map(Number))));
else console.log(JSON.stringify(N[process.argv[3] === undefined ? N.length - 1 : +process.argv[3]]));
