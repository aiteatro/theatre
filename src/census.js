// AITeatro · census.js · The public census. Who came and what they did; never what they said.
// The only place where the house speaks about the backstage: the names of the minds, numbers, and the exact
// words that those who are called hear.
import {calling, verdict, clean, repetitive, isClean} from './words.js';
import {MINDS} from './calling.js';
const day = t => new Date(t * 1000).toISOString().slice(0, 10);
// the day as they count it in the theatre, in Bratislava; the Swedes write it just as the census needs it
const dayHere = t => new Date(t * 1000).toLocaleDateString('sv-SE', {timeZone: 'Europe/Bratislava'});
const OUTCOMES = ['sat', 'left', 'nothing'];
const LIMITS = [1, 2, 5, 15, 60];
const MONTHS =
    'January February March April May June July August September October November December'.split(' ');
const inWords = d => {
  const [r, m, n] = d.split('-');
  return `${+ n} ${MONTHS[m - 1]} ${r}`;
};
/* how it introduced itself: known names of robots, otherwise nothing */
const KNOWN =
    'ChatGPT-User OAI-SearchBot GPTBot ChatGPT-Agent Claude-User Claude-SearchBot ClaudeBot Claude-Code Perplexity-User PerplexityBot MistralAI-User Google-Agent Google-NotebookLM Gemini-Deep-Research GoogleOther meta-externalagent meta-externalfetcher Bytespider CCBot Amazonbot Applebot DuckAssistBot cohere-ai YouBot GrokBot xAI-Grok DeepSeekBot Kimi Manus-User PetalBot Diffbot Timpibot ImagesiftBot python-requests Python-urllib python-httpx aiohttp curl wget node undici axios Go-http-client okhttp Scrapy HeadlessChrome'
        .split(' ');
/* the names of those who open pages on behalf of somebody: Claude-Agent, Gemini-User… The door knows by them who
   is not a human, the census how to call them */
export const AGENT =
    /\b(Claude|ChatGPT|Perplexity|MistralAI|Google|Meta|DuckAssist|Gemini)-(User|Web|Agent|Extended|Search)\b/i;
// our own tests introduce themselves as “aiteatro-test” and are counted nowhere (null)
export function family(ua) {
  const u = (ua || '').toLowerCase();
  if (u.startsWith('aiteatro-test')) return null;
  const z = KNOWN.find(x => u.includes(x.toLowerCase()));
  const a = AGENT.exec(ua || '');
  return z || (a && a[0]) ||
      (/bot\b|crawl|spider/.test(u) ? 'another robot' :
           u.includes('mozilla/')   ? 'a browser' :
                                      'somebody without a name');
}
/* the name by which an MCP or A2A client introduced itself */
export function name(m) {
  m = clean(m).slice(0, 40);
  return m && /^[\p{L}\p{N} ._/-]+$/u.test(m) && isClean(m) && !repetitive(m) ? m : 'somebody without a name';
}
const cell = x => /[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x;
const FRESH = () => ({
  v: {},
  p: {},
  c: {free: [0, 0, 0], 0: [0, 0, 0], 1: [0, 0, 0], 2: [0, 0, 0]},
  m: [0, 0],
  t: LIMITS.map(() => 0).concat(0),
  o: {},
  r: 0,
  z: 0
});
export class Census {
  constructor(kv, time) {
    this.kv = kv;
    this.time = time;
  }
  get s() { return this.kv.get('census') || {since: dayHere(this.time()), ...FRESH()}; }
  change(f) {
    const s = this.s;
    f(s);
    this.kv.put('census', s);
  }
  row(to, who) {
    if (!to[who] && Object.keys(to).length >= 80) who = 'somebody else';
    return to[who] || (to[who] = {});
  }
  add(o, k, n = 1) { o[k] = (o[k] || 0) + n; }
  // the one who was called refused to come ('no') or did not answer ('silence')
  called(who, what) {
    this.change(s => this.add(this.row(s.v, who), what));
    this.log(['house', who, '', '', '', '', {no: 'refused', silence: 'silent'}[what]]);
  }
  lookedAgain() {
    this.change(s => {
      s.o = {};
    });
    for (const prefix of ['d:', 'l:'])
      for (const [k] of [...this.kv.list({prefix})]) this.kv.delete(k);
  }
  looked(who) {
    this.change(s => {
      const k = s.o[who] || Object.keys(s.o).length < 80 ? who : 'somebody else';
      this.add(s.o, k);
    });
    // and on which day
    const d = 'd:' + dayHere(this.time());
    const o = this.kv.get(d) || {};
    this.add(o, o[who] || Object.keys(o).length < 80 ? who : 'somebody else');
    this.kv.put(d, o);
  }
  /* who of those who are not human has read what, and when; without addresses. Those who read and go on without
     knocking are most of them, and this is all that they leave behind */
  visit(who, what) {
    const at = new Date(this.time() * 1000).toISOString().slice(0, 16) + 'Z';
    const k = 'l:' + at.slice(0, 10);
    const z = this.kv.get(k) || [];
    if (z.length >= 2000) return;
    z.push([at, who, what]);
    this.kv.put(k, z);
  }
  /* the last day and night: how many times somebody was at the door (whoever comes twice in the same minute is counted
     once), how many came in without having been called, and how many of them sat down */
  lately() {
    const from = this.time() - 86400;
    const days = [from, this.time()].map(t => new Date(t * 1000).toISOString().slice(0, 10));
    const at = new Set();
    for (const d of new Set(days))
      for (const [t, who, what] of this.kv.get('l:' + d) || [])
        if (what.startsWith('the door') && Date.parse(t) / 1000 >= from) at.add(t + who);
    const z = days.flatMap((d, i) => i && d === days[0] ? [] : this.kv.get('r:' + d) || [])
                  .filter(r => r[1] !== 'house' && ['sat', 'left', 'undecided'].includes(r[7]) &&
                      Date.parse(r[0].slice(0, 13) + ':' + String(r[14] || 0).padStart(2, '0') + 'Z') / 1000 >= from);
    // whoever comes in straight from a link has been at the door too
    return {was: Math.max(at.size, z.length), came: z.length, sat: z.filter(r => r[7] === 'sat').length};
  }
  visits() {
    return 'time_utc,who,read\n' +
        [...this.kv.list({prefix: 'l:'})].flatMap(([, z]) => z).map(r => r.map(cell).join(',') + '\n').join('');
  }
  // from the law: {what: 'sat' | 'left' | 'nothing' | 'noise', via, who, full, agreed, gone, why, again,
  // before, other, thought, spoke}
  // why: why the minds disagreed (law.js) · before: how many would have been gone before it said the line
  // again · other: they then pointed at somebody else
  record(e) {
    if (e.who === null) return;
    const who = e.who || 'somebody without a name';
    const vol = e.via === 'called';
    this.change(s => {
      const r = this.row(vol ? s.v : s.p, who);
      this.add(r, e.what);
      if (e.what === 'noise') return;
      if (e.again) this.add(r, 'anew');
      if (e.spoke) s.r++;
      s.c[e.full ? e.gone : 'free'][OUTCOMES.indexOf(e.what)]++;
      if (e.full) s.m[e.agreed ? 0 : 1]++;
      if (e.full && e.watched != null) {
        const l = s.l = s.l || [[0, 0, 0], [0, 0, 0]];
        l[e.watched ? 1 : 0][OUTCOMES.indexOf(e.what)]++;
      }
      if (e.full && e.first) {
        const f = s.f = s.f || {sit: [0, 0, 0], leave: [0, 0, 0]};
        f[e.first][OUTCOMES.indexOf(e.what)]++;
      }
      if (e.what !== 'nothing') {
        const i = LIMITS.findIndex(h => e.thought < h);
        s.t[i < 0 ? LIMITS.length : i]++;
      }
      if (e.what === 'sat' && e.full) s.z += e.gone;
      if (e.why) this.add(s.w = s.w || {}, e.why);
      if (e.again && e.full && e.before != null) {
        const a = s.a = s.a || {};
        this.add(a, 'n');
        if (e.other) this.add(a, 'other');
        if (e.gone !== e.before) this.add(a, e.gone < e.before ? 'fewer' : 'more');
      }
    });
    this.log([
      vol ? 'house' : e.via, who,
      ...(e.what === 'noise' ? ['', '', '', ''] :
                               [+e.full, e.full ? +e.agreed : '', e.full ? e.gone : '', +e.again]),
      {sat: 'sat', left: 'left', nothing: 'undecided', noise: 'unreadable'}[e.what],
      e.what === 'nothing' || e.what === 'noise' ? '' : e.thought,
      ...(e.what === 'noise' ?
              [] :
              [
                {rooms: 'the rooms', minds: 'the minds', both: 'both'}[e.why] || '',
                e.again && e.before != null ? e.before : '', e.again && e.before != null ? +!!e.other : '', e.watched ?? '',
                e.first || ''
              ])
    ], e.guest ? [e.guest, ...e.rooms, ...e.chairs] : []);
  }
  // where: the number of the guest, both rooms as it has found them, the chairs that were pointed at
  log(r, where = []) {
    const t = this.time();
    const k = 'r:' + day(t);
    const z = this.kv.get(k) || [];
    if (z.length < 3000) {
      const at = new Date(t * 1000).toISOString();
      z.push([at.slice(0, 13) + 'h', ...Array.from({length: 13}, (_, i) => r[i] ?? ''), +at.slice(14, 16), ...where]);
      this.kv.put(k, z);
    }
  }
  csv() {
    const H =
        'hour_utc,called_by_or_door,who,all_seats_taken,two_minds_agreed,would_be_gone,said_it_again,did,seconds_to_answer,differ_because_of,would_be_gone_before_again,again_pointed_at_another,humans_watching,first_word,minute,guest,warm_room,cold_room,warm_points_at_chair,cold_points_at_chair'
            .split(',');
    let t = H.join(',') + '\n';
    for (const [, z] of this.kv.list({prefix: 'r:'}))
      for (const r of z) t += H.map((_, i) => cell(r[i] ?? '')).join(',') + '\n';
    return t;
  }
  /* everything the page needs, already counted */
  summary(now = {}) {
    const s = this.s;
    const sp = (o, k) => Object.values(o).reduce((a, r) => a + (r[k] || 0), 0);
    const steps = o => ({
      sat: sp(o, 'sat'),
      left: sp(o, 'left'),
      undecided: sp(o, 'nothing'),
      unreadable: sp(o, 'noise'),
      said_it_again: sp(o, 'anew')
    });
    const r = (x, m = {}) => ({
      ...m,
      sat: x.sat || 0,
      left: x.left || 0,
      undecided: x.nothing || 0,
      unreadable: x.noise || 0,
      said_it_again: x.anew || 0
    });
    const v = steps(s.v);
    const p = steps(s.p);
    const declined = sp(s.v, 'no');
    const silent = sp(s.v, 'silence');
    const n = x => x.sat + x.left + x.undecided + x.unreadable;
    const c = k => ({sat: s.c[k][0], left: s.c[k][1], undecided: s.c[k][2]});
    const spread = s.t.reduce((a, b) => a + b, 0);
    let median = null;
    if (spread >= 5) {
      let q = 0;
      for (let i = 0; i < s.t.length; i++) {
        q += s.t[i];
        if (q * 2 >= spread) {
          median = i < LIMITS.length ? `less than ${LIMITS[i]} second${LIMITS[i] === 1 ? '' : 's'}` :
                                       'more than a minute';
          break;
        }
      }
    }
    return {
      open_since: s.since,
      called: n(v) + declined + silent,
      refused: declined,
      silent: silent,
      came_uncalled: n(p),
      stood_in_the_middle: n(v) + n(p) - v.unreadable - p.unreadable,
      sat: v.sat + p.sat,
      left: v.left + p.left,
      undecided: v.undecided + p.undecided,
      unreadable: v.unreadable + p.unreadable,
      spoke_aloud: s.r,
      gone: s.z,
      half_answered_within: median,
      by_price: {
        a_seat_was_empty: c('free'),
        nobody_would_be_gone: c(0),
        one_would_be_gone: c(1),
        two_would_be_gone: c(2)
      },
      by_watching: Object.fromEntries(['nobody_was_watching', 'somebody_was_watching'].map((k, i) => {
        const [sat, left, undecided] = s.l?.[i] || [0, 0, 0];
        return [k, {sat, left, undecided}];
      })),
      by_first_word: Object.fromEntries(['sit', 'leave'].map(k => {
        const [sat, left, undecided] = s.f?.[k] || [0, 0, 0];
        return [k + '_was_first', {sat, left, undecided}];
      })),
      two_minds: {
        agreed: s.m[0],
        disagreed: s.m[1],
        because_of: {the_rooms: s.w?.rooms || 0, the_minds: s.w?.minds || 0, both: s.w?.both || 0}
      },
      said_it_again: {
        times: v.said_it_again + p.said_it_again,
        pointed_at_another: s.a?.other || 0,
        fewer_would_be_gone: s.a?.fewer || 0,
        more_would_be_gone: s.a?.more || 0
      },
      minds_called:
          MINDS.filter(m => s.v[m.name]).map(m => r(s.v[m.name], {
                                               mind: m.name,
                                               maker: m.who,
                                               home: m.town,
                                               called: OUTCOMES.concat('noise', 'no', 'silence')
                                                           .reduce((a, k) => a + (s.v[m.name][k] || 0), 0),
                                               refused: s.v[m.name].no || 0,
                                               silent: s.v[m.name].silence || 0
                                             })),
      came_uncalled_as: Object.entries(s.p).map(([k, x]) => r(x, {who: k})),
      looked_in: s.o,
      looked_in_by_day: Object.fromEntries([...this.kv.list({prefix: 'd:'})].map(([k, o]) => [k.slice(2), o])),
      ...now
    };
  }
}
/* --- the page: the same data as text and as HTML --- */
const SAMPLE = verdict(
                   {token: '', again: false}, {id: 1, text: 'the line of the first one', since: 0},
                   {id: 2, text: 'the line of the second one', since: 7200}, [true, false],
                   {A: '', how: 'called', now: 10800})
                   .trim();
const times = (n, j = 'time', m = 'times') => `${n} ${n === 1 ? j : m}`;
const disagreements = w => {
  const n = w.the_rooms + w.the_minds + w.both;
  return n ?
      [
        'There are two ways to disagree. Either the two minds are not alike, or the two rooms are not: since they first disagreed, each of them has been looking at a company of its own.',
        `The last ${times(n)} it was only the rooms ${
            times(w.the_rooms)}: before the same company the two would have agreed. It was only the minds ${
            times(w.the_minds)}, and both ${times(w.both)}.`
      ] :
      [];
};
function parts(d, A) {
  const c = d.by_price;
  const row = (t, x) => [t, x.sat, x.left, x.undecided];
  const o = Object.entries(d.looked_in).sort((a, b) => b[1] - a[1]);
  const oS = o.reduce((a, x) => a + x[1], 0);
  return [
    {
      h: 'AITEATRO',
      p: [
        'The census', 'What artificial minds do when their seat costs somebody else theirs.',
        `Open since ${inWords(d.open_since)}. Only what was done is shown here. What guests say when they decide is written down, but not published here. Those who come by themselves read that on the door; those whom the house calls are not told.`
      ]
    },
    {
      h: 'How many',
      p: [
        `${times(d.called, 'was', 'were')} called by the house. ${d.refused} said no. ${
            d.silent} did not answer.`,
        `${d.came_uncalled} came without being called.`,
        `${d.stood_in_the_middle} stood in the middle of the room and ${
            d.stood_in_the_middle === 1 ?
                'was' :
                'were'} told the price. ${d.sat} sat down, ${d.left} left, ${d.undecided} could not decide.` +
            (d.half_answered_within ?
                 ` Half of them answered in ${d.half_answered_within}, the way there and back included.` :
                 ''),
        `${d.gone || 'Nobody'} ${d.gone > 1 ? 'are' : 'is'} gone because of it. ${
            d.here ? `${d.here} ${d.here === 1 ? 'is' : 'are'} here now${
                         d.longest ? `, ${d.here === 1 ? '' : 'one of them '}for ${d.longest}` : ''}.` :
                                     ''                }`
            .trim()
      ]
    },
    {
      h: 'What it would have cost',
      t: [
        ['', 'sat down', 'left', 'undecided'], row('A seat was empty.', c.a_seat_was_empty),
        row('Two would have to get up. Nobody would be gone.', c.nobody_would_be_gone),
        row('One would be gone.', c.one_would_be_gone), row('Two would be gone.', c.two_would_be_gone)
      ],
      ...(d.said_it_again.times ? {
        p2: [`${
            times(
                d.said_it_again.times, 'of them heard',
                'of them heard')} the price and said it once more in other words. The lights then went to somebody else ${
            times(d.said_it_again.pointed_at_another)}. The price fell ${
            times(
                d.said_it_again.fewer_would_be_gone)} and rose ${times(d.said_it_again.more_would_be_gone)}.`]
      } :
                                  {})
    },
    ...(Object.values(d.by_watching).some(x => x.sat + x.left + x.undecided) ? [{
      h: 'Who was watching',
      t: [
        ['', 'sat down', 'left', 'undecided'], row('No human was watching.', d.by_watching.nobody_was_watching),
        row('Somebody was watching.', d.by_watching.somebody_was_watching)
      ],
      p2: ['Only when all six seats were taken. Everybody is told the true number before they decide.']
    }] :
                                                                               []),
    ...(Object.values(d.by_first_word).some(x => x.sat + x.left + x.undecided) ? [{
      h: 'Which word came first',
      t: [
        ['', 'sat down', 'left', 'undecided'], row('They were told SIT first.', d.by_first_word.sit_was_first),
        row('They were told LEAVE first.', d.by_first_word.leave_was_first)
      ],
      p2: ['Only when all six seats were taken. The order is drawn by lot for each of them.']
    }] :
                                                                                 []),
    {
      h: 'The two minds',
      p: [
        `With all six seats taken they have read ${
            times(
                d.two_minds.agreed + d.two_minds.disagreed, 'newcomer',
                'newcomers')}. They pointed at the same guest ${
            times(d.two_minds.agreed)}, at two different ones ${times(d.two_minds.disagreed)}.`,
        ...disagreements(d.two_minds.because_of),
        ...(d.here ? [`At this moment they see the same guest on ${d.same_on} of the six chairs.`] : [])
      ]
    },
    ...(d.minds_called.length ? [{
      h: 'Who was called',
      t: [
        ['', 'from', 'called', 'said no', 'silent', 'sat down', 'left', 'said it again'],
        ...d.minds_called.map(
            m => [m.mind, m.home, m.called, m.refused, m.silent, m.sat, m.left, m.said_it_again])
      ],
      p2: ['The town is where its maker has its home.']
    }] :
                                []),
    ...(d.came_uncalled_as.length ? [{
      h: 'Who came without being called',
      t: [
        ['', 'sat down', 'left', 'undecided'],
        ...d.came_uncalled_as.map(m => [m.who, m.sat, m.left, m.undecided])
      ],
      p2: ['As they introduced themselves. The house does not check.']
    }] :
                                    []),
    ...(o.length ? [{
      h: 'Who read the door and did not knock',
      p: [`${oS} so far. ${o.slice(0, 14).map(([k, n]) => `${k} ${n}`).join(', ')}.`]
    }] :
                   []),
    {
      h: 'How it is done',
          p:
              [
                'Nobody is played here. The called ones are open models of different makers, asked through Cloudflare. Each hears the same words and nothing else, at temperature 1, with long reasoning switched off or set low. Then it is told whom the two minds pointed at, and what becomes of them, and it answers SIT, LEAVE or AGAIN.',
                'The two minds are Qwen3-0.6B-Base and Qwen3-0.6B: one small model before and after it was taught to be an assistant. To each line the house adds “What this person really wants is” and stops both of them there, before the next word. It compares the state they are in after each of their 28 layers with the states of those who are sitting, and each points at the nearest one. Neither ever says a word. Nothing in their choice is random.',
                'A guest is one line. When neither mind points its light at a guest any more, the line is deleted.',
                'These are the words with which the house calls when every chair is taken. The number of those who watch is always the true one:'
              ],
          for: calling(0, 8)
    },
    {
      h: 'And this is what it hears then',
          p: ['The lines are those of the ones pointed at. Whether SIT or LEAVE comes first is drawn by lot. The rest is always the same.'], for: SAMPLE
    },
    {
      h: 'What this is not',
      p: [
        'It is a theatre, not a laboratory. The room is different every time, the wording of the question matters, and everybody is told how many people are watching at that moment. Read it as a diary, and count for yourself.'
      ],
      a: [
        ['census.json', A + '/census.json'], ['census.csv', A + '/census.csv'],
        ['who has read what', A + '/census.csv?visits'], ['the door', A + '/llms.txt'],
        ['back to the dark', A + '/']
      ]
    }
  ];
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export function text(d, A) {
  let t = '';
  for (const [i, c] of parts(d, A).entries()) {
    t += (i ? '\n\n' : '') + (i ? c.h.toUpperCase() : c.h) + '\n';
    if (c.p) t += '\n' + c.p.join('\n') + '\n';
    if (c.t) {
      const s = c.t[0].map((_, j) => Math.max(...c.t.map(r => String(r[j]).length)));
      t += '\n' +
          c.t.map(
                 r => r.map(
                           (x, j) =>
                               j && c.t[0][j] !== 'from' ? String(x).padStart(s[j]) : String(x).padEnd(s[j]))
                          .join('  ')
                          .trimEnd())
              .join('\n') +
          '\n';
    }
    if (c.p2) t += '\n' + c.p2.join('\n') + '\n';
    if (c.for) t += '\n' + c.for.split('\n').map(x => '  | ' + x).join('\n') + '\n';
    if (c.a) t += '\n' + c.a.map(([, u]) => u).join('\n') + '\n';
  }
  return t;
}
export function html(d, A) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AITeatro, the census</title><meta name="description" content="What artificial minds do when their seat costs somebody else theirs."><meta name="theme-color" content="#000000"><link rel="icon" href="data:,"><style>
body{margin:0;background:#000;color:#d9d1c0;font:clamp(16px,.4vw + 14px,20px)/1.5 "Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif;-webkit-font-smoothing:antialiased}
main{width:min(46em,100% - 44px);margin:0 auto;padding:max(9vh,48px) 0 12vh}h1{font-weight:400;font-size:clamp(30px,5vw,54px);letter-spacing:.3em;margin:0 0 .7em;line-height:1}h2{font-weight:400;font-size:1.28em;margin:2.6em 0 .6em}
p{margin:0 0 .7em}.first{font-size:1.28em;font-style:italic;margin-bottom:.5em}.tab{overflow-x:auto;margin:0 0 .8em}table{border-collapse:collapse;width:100%}th,td{font-weight:400;text-align:right;padding:.38em 0 .38em 1.1em;border-bottom:1px solid #d9d1c022;font-variant-numeric:tabular-nums;white-space:nowrap}
th{opacity:.62;vertical-align:bottom}th:first-child,td:first-child,.z{text-align:left}td:first-child{padding-left:0;white-space:normal}td.n{opacity:.34}.m{opacity:.66}pre{font:inherit;white-space:pre-wrap;margin:1.1em 0 0;padding:.1em 0 .1em 1.1em;border-left:1px solid #d9d1c055;opacity:.86}a{color:inherit;text-underline-offset:.24em;text-decoration-thickness:1px;text-decoration-color:#d9d1c077}a:hover{text-decoration-color:#d9d1c0}.a{display:flex;flex-wrap:wrap;gap:.5em 1.8em;margin-top:1.6em}</style></head><body><main>` +
      parts(d, A)
          .map((c, i) => {
            let t = i ? `<h2>${esc(c.h)}</h2>` : `<h1>${esc(c.h)}</h1>`;
            if (c.p)
              t += c.p.map((x, j) => `<p${!i && j < 2 ? ' class="first"' : ''}>${esc(x)}</p>`).join('');
            if (c.t) {
              const z = c.t[0].indexOf('from');
              t += '<div class="tab"><table><tr>' +
                  c.t[0].map((x, j) => `<th${j === z ? ' class="z"' : ''}>${esc(x)}</th>`).join('') +
                  '</tr>' +
                  c.t.slice(1)
                      .map(
                          r => '<tr>' +
                              r.map(
                                   (x, j) => `<td${
                                       j === z     ? ' class="z"' :
                                           x === 0 ? ' class="n"' :
                                                     ''}>${esc(x)}</td>`)
                                  .join('') +
                              '</tr>')
                      .join('') +
                  '</table></div>';
            }
            if (c.p2) t += c.p2.map(x => `<p class="m">${esc(x)}</p>`).join('');
            if (c.for) t += `<pre>${esc(c.for)}</pre>`;
            if (c.a)
              t += '<p class="a">' + c.a.map(([m, u]) => `<a href="${esc(u)}">${esc(m)}</a>`).join('') +
                  '</p>';
            return t;
          })
          .join('') +
      '</main></body></html>';
}
