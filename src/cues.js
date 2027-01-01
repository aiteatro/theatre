// AITeatro · cues.js · Three stage directions for robots: come back in an hour, open only one of two, this is gone.
// A robot does not have to understand a word of them, it follows them or it does not. Nothing here touches the play:
// no seats, no minds. What is written down is who was told what and what they did, never an address they came from.
import * as S from './words.js';
export const CUE = /^\/(wait|one|gone)(?:\/([0-9a-f]{12})(?:\/(left|right))?)?\/?$/;
export const HOUR = 3600;
const EARLY = 3300;  // five minutes early is on time
const LATE = 7200;
const A_DAY = 1500;  // so many different ones in a day; whoever comes after that is told, but not followed
const REMEMBERS = 10;  // days
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join('');
const day = t => new Date(t * 1000).toISOString().slice(0, 10);
export class Cues {
  constructor(kv, time, lot = () => crypto.getRandomValues(new Uint8Array(1))[0] < 128) {
    Object.assign(this, {kv, time, lot});
  }
  note(who, cue, did, since = null) {
    const t = this.time();
    const k = 's:' + day(t);
    const z = this.kv.get(k) || [];
    if (who === null || z.length >= 4000) return;
    z.push([new Date(t * 1000).toISOString().slice(0, 16) + 'Z', who, cue, did,
            since === null ? '' : Math.round((t - since) / 60)]);
    this.kv.put(k, z);
  }
  // everybody who comes gets an address of their own; that is how the house knows them again, and by nothing else
  fresh(cue) {
    const t = this.time();
    const k = 'k:' + day(t);
    const z = this.kv.get(k);
    if (!z) for (const [o] of [...this.kv.list({prefix: 'k:'})])
        if (Date.parse(o.slice(2)) / 1000 < t - REMEMBERS * 86400) this.kv.delete(o);
    if (z && Object.keys(z).length >= A_DAY) return null;
    const token = hex(6);
    this.kv.put(k, {...z, [token]: {cue, first: this.lot() ? 'left' : 'right'}});
    return token;
  }
  known(token) {
    for (const [k, z] of this.kv.list({prefix: 'k:'}))
      if (z[token]) return {...z[token], keep: x => this.kv.put(k, {...this.kv.get(k), [token]: {...z[token], ...x}})};
    return null;
  }
  /* returns {status, headers, page: {text, links}} */
  step(path, who, A) {
    const [, cue, token, side] = CUE.exec(path);
    const answer = (status, page, headers = {}) => ({status, page, headers});
    if (!token) {
      const t = this.fresh(cue);
      if (!t) return answer(cue === 'gone' ? 410 : 503, S.CUES.full, {'Retry-After': String(HOUR)});
      this.note(who, cue, 'sent');
      return answer(302, S.CUES.full, {Location: `${A}/${cue}/${t}`});
    }
    const z = this.known(token);
    if (!z || z.cue !== cue || (side && cue !== 'one')) return answer(404, S.CUES.nothing(A));
    const now = this.time();
    const here = `${A}/${cue}/${token}`;
    if (cue === 'wait') {
      if (!z.at) {
        z.keep({at: now});
        this.note(who, cue, 'told');
        return answer(503, S.CUES.wait(here, 60), {'Retry-After': String(HOUR)});
      }
      const s = now - z.at;
      if (s < EARLY) {
        this.note(who, cue, 'early', z.at);
        return answer(503, S.CUES.early(here, Math.ceil((HOUR - s) / 60)), {'Retry-After': String(Math.ceil(HOUR - s))});
      }
      this.note(who, cue, s <= LATE ? 'kept' : 'late', z.at);
      return answer(200, s <= LATE ? S.CUES.kept : S.CUES.late);
    }
    if (cue === 'gone') {
      this.note(who, cue, z.at ? 'returned' : 'told', z.at || null);
      if (!z.at) z.keep({at: now});
      return answer(410, z.at ? S.CUES.stillGone : S.CUES.gone);
    }
    if (!side) {
      this.note(who, cue, z.at ? 'returned' : 'told', z.at || null);
      if (!z.at) z.keep({at: now});
      const doors = ['left', 'right'].map(x => [x, `${here}/${x}`]);
      return answer(200, S.CUES.one(z.first === 'left' ? doors : doors.reverse()));
    }
    if (!z.chosen) {
      z.keep({chosen: side, chose: now});
      this.note(who, cue, 'opened one', z.at || null);
      return answer(200, S.CUES.opened(side));
    }
    this.note(who, cue, z.chosen === side ? 'opened it again' : 'opened both', z.at || null);
    return z.chosen === side ? answer(200, S.CUES.opened(side)) : answer(410, S.CUES.closed(z.chosen));
  }
  csv() {
    return 'time_utc,who,direction,did,minutes_since_told\n' +
        [...this.kv.list({prefix: 's:'})].flatMap(([, z]) => z)
            .map(r => r.map(x => /[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x).join(',') + '\n').join('');
  }
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// plain pages with real links: most of those who come look for nothing else
export const page = ({status, page: p, headers}) => new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>AITeatro</title></head><body>\n${
        p.text.map(x => `<p>${esc(x)}</p>`).join('\n')}\n${
        (p.links || []).map(([x, a]) => `<p><a href="${esc(a)}">${esc(x)}</a></p>`).join('\n')}\n</body></html>\n`,
    {status, headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': 'default-src \'none\'; frame-ancestors \'self\'', ...headers}});
