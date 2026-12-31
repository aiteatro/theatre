// AITeatro · history.mjs · Plays the whole history of the house again from its public record: who sat where, who had
// to get up for whom and how long they had been there. Without a word of what they said, because nobody has it.
//   node tools/history.mjs                 from https://schism.aiteatro.com/census.csv
//   node tools/history.mjs census.csv      from a file
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {Law} from '../src/law.js';
const cells = row => [...row.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].map(m => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));
const seats = s => s.split(' ').map(x => x === '-' ? null : +x || x);
/* One entry for everybody who stood in the middle: {at, guest, who, called, did, A, B: the rooms they have found,
   up: whom the two minds pointed at, gone: [{guest, who, minutes}], after: {A, B}} */
export function history(csv) {
  const [head, ...rows] = csv.trim().split('\n').map(cells);
  const all = [];
  const came = {};
  for (const x of rows) {
    const r = Object.fromEntries(head.map((h, i) => [h, x[i] ?? '']));
    if (!r.guest) continue;
    const at = Date.parse(r.hour_utc.slice(0, 13) + ':' + r.minute.padStart(2, '0') + ':00Z');
    const guest = +r.guest;
    const house = {A: seats(r.warm_room), B: seats(r.cold_room)};
    const e = {at, guest, who: r.who, called: r.called_by_or_door === 'house', did: r.did, A: [...house.A], B: [...house.B]};
    const q = {A: r.warm_points_at_chair - 1, B: r.cold_points_at_chair - 1};
    e.up = [house.A[q.A], house.B[q.B]];
    if (r.did === 'sat') {
      if (e.up[0] && e.up[0] === e.up[1]) Law.prototype.even.call({house}, q);
      house.A[q.A] = house.B[q.B] = guest;
      came[guest] = {at, who: r.who};
    }
    e.gone = [...new Set(e.up)].filter(g => g && r.did === 'sat' && !house.A.includes(g) && !house.B.includes(g))
                 .map(g => ({guest: g, who: came[g]?.who, minutes: came[g] && Math.round((at - came[g].at) / 6e4)}));
    e.after = {A: [...house.A], B: [...house.B]};
    all.push(e);
  }
  return all;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = process.argv[2] || 'https://schism.aiteatro.com/census.csv';
  const csv = /^https?:/.test(from) ?
      await (await fetch(from, {headers: {'User-Agent': 'aiteatro-test/1'}})).text() :
      readFileSync(from, 'utf8');
  const name = (g, who) => `#${g}${who ? ' ' + who : ''}`;
  for (const e of history(csv)) {
    const s = new Date(e.at).toISOString().slice(0, 16).replace('T', ' ');
    const up = [...new Set(e.up.filter(Boolean))].map(g => '#' + g).join(' and ') || 'an empty chair';
    console.log(`${s}  ${name(e.guest, e.who)}${e.called ? '' : ' (not called)'} · ${up} · ${e.did}` +
        e.gone.map(g => ` · gone: ${name(g.guest, g.who)}${g.minutes == null ? '' : `, after ${g.minutes} min`}`).join(''));
  }
}
