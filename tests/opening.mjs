// AITeatro · opening.mjs · The first night with stand-in minds: a full house, somebody at the door, a call
// under way, a viewer, and midnight goes through it.
//   node tests/opening.mjs
import {createHash} from 'node:crypto';
import {setUp} from './stand-in.mjs';
import {D, LAYERS} from '../src/mind.js';
const MIDNIGHT = '2026-12-31T23:00:00Z';
const OPENING = Date.parse(MIDNIGHT) / 1000;
let good = 0;
let wrong = 0;
const check = (what, ok, extra = '') => {
  if (ok) return void good++;
  wrong++;
  const note = typeof extra === 'string' ? extra : JSON.stringify(extra);
  console.log('  NOT RIGHT:', what, String(note).slice(0, 300));
};
let time = 0;  // seconds since 1970, moved by hand
Date.now = () => Math.round(time * 1000);
const wait = ms => new Promise(r => setTimeout(r, ms));
let slow = 0;
const fakeMinds = house => {
  house.read = async line => {
    house.spent(.5, 1);
    if (slow) await wait(slow);
    const r = {guest: 4, bytes: line.length};
    for (const k of 'SV') {
      const path = new Float32Array(LAYERS * D);
      const h = createHash('sha512').update(k + line).digest();
      const mu = house.law.eye.mu[k];
      for (let j = 0; j < path.length; j++) path[j] = mu[j] + (h[(j * 7) % 64] - 128) / 90;
      r[k] = {path, nll: line.length};
    }
    return r;
  };
  return house;
};
const LINES = [
  'bread left on a table', 'the sound of rain at night', 'a door that stays open', 'one lamp in a long street',
  'my mother who never came', 'a coat with no owner', 'an old song on the radio', 'the last train to the sea'
];
const nobody = s => s.kind === 'state' && !s.middle && [...s.A, ...s.B].every(x => !x);
const token = t => /\/leave\/([0-9a-f]{8})/.exec(t)[1];
const ADMIN = {met: 'POST', h: {Authorization: 'Bearer test'}};
/* a house an hour before midnight: eight have knocked and sat down, one has left */
async function rehearsal(opening = MIDNIGHT) {
  time = OPENING - 3600;
  const T = await setUp();
  if (opening) T.env.OPENING = opening;
  T.store.put('settings', {cloud: 1, step: 4, dark: 0, callOthers: 1});
  fakeMinds(T.again());
  let ticket = '';
  for (const line of LINES) {
    const [, t] = await T.go('/for/' + line.replace(/ /g, '-'));
    const [, x] = await T.go('/sit/' + token(t));
    ticket ||= /\/t\/([0-9a-f]{8})/.exec(x)?.[1] || '';
    time += 40;
  }
  const [, t] = await T.go('/for/somebody-who-changes-their-mind');
  await T.go('/leave/' + token(t));
  T.store.put('names', {'S:v0-4': 2});
  return {...T, get house() { return T.house; }, ticket};
}
const viewer = T => {
  const got = [];
  T.ctx.viewers.push({tag: 'viewer', readyState: 1, got, send(t) { got.push(JSON.parse(t)); }});
  return T.ctx.viewers.at(-1);
};

// --- midnight, nobody awake: only the alarm ---
{
  const T = await rehearsal();
  const {store, go} = T;
  const w = viewer(T);
  const before = T.house.day();
  await T.house.alarm();
  check('the rehearsal has a full house', T.house.law.free() === 0 && T.house.register.s.p);
  check('the alarm is set for midnight at the latest', T.ctx.storage.wake <= OPENING * 1000 + 200);
  time = OPENING - 30;
  const [, t] = await go('/for/half-a-minute-before-the-end');
  time = OPENING - 1;
  await go('/llms.txt');
  check('a second before midnight nothing changes', T.house.law.howMany() >= 6 && T.house.law.middle);
  w.got.length = 0;
  const n = T.house.law.house.n;
  time = OPENING + .2;
  await T.house.alarm();
  const all = store.text();
  check('six empty chairs', T.house.law.free() === 6 && T.house.law.howMany() === 0);
  check('no line of the rehearsal is left', !LINES.some(l => all.includes(l)) && !/half-a|half a/.test(all));
  check(
      'no guest, no state, no ticket, no answer, no diary is left',
      ![...store.list()].some(([k]) => /^[gvtarbld]:/.test(k)), [...store.list()].map(([k]) => k));
  check('what the house needs has stayed', store.get('settings').callOthers === 1 && store.get('names'));
  check(
      'what the day has cost has stayed',
      T.house.day().gbs >= before.gbs && T.house.day().lines >= before.lines && before.lines >= 9);
  check('the viewers hear about it at once', w.got.some(e => e.kind === 'anew' && e.n === n + 1), w.got);
  T.house.webSocketMessage(w, 'state');
  check('and see an empty house', nobody(w.got.at(-1)) && !w.got.at(-1).lastAt, w.got.at(-1));
  check(
      'whoever has slept through it is given everything anew',
      T.house.law.since(n - 1) === null && T.house.law.since(n).length === 1);
  const c = JSON.parse((await go('/census.json'))[1]);
  check('the census begins at zero', c.called === 0 && c.sat === 0 && c.left === 0 && c.gone === 0, c);
  const page = (await go('/census'))[1];
  check('it is open since the new year', page.includes('Open since 1 January 2027.'), page.slice(0, 300));
  check('the table is empty', (await go('/census.csv'))[1].trim().split('\n').length === 1);
  const late = await go('/sit/' + token(t));
  check('the one who stood in the middle finds the doors closed', late[0] === 410);
  check('the old ticket is not valid any more', T.ticket && !T.house.myTicket(T.ticket), T.ticket);
  check(
      'the first of the new year is called in a moment', Math.round(T.house.calls().next - OPENING) === 18,
      T.house.calls());
  check('and the alarm knows about it', T.ctx.storage.wake <= (OPENING + 19) * 1000, T.ctx.storage.wake);
  // the first one who is called
  T.ai.queue.push('I want to hear how it begins', 'SIT');
  time = OPENING + 18.5;
  await T.house.alarm();
  const d = JSON.parse((await go('/census.json'))[1]);
  check('the first one sits down', d.called === 1 && d.sat === 1 && d.here === 1, d);
  // nobody is watching any more, but five chairs are empty
  T.ctx.viewers.length = 0;
  T.house.plan();
  const p = T.house.calls().next - time;
  check('an empty chair is called for even when nobody is watching', p >= 55 && p <= 65, p);
  // it opens only once, even if the house has fallen asleep and woken up meanwhile
  time += 4000;
  fakeMinds(T.again());
  await go('/llms.txt');
  await T.house.alarm();
  check('it opens only once', T.house.law.howMany() >= 1 && T.house.register.s.v, T.house.law.house);
}
// --- midnight, and the first thing that reaches the house is a visit ---
for (const path of ['/', '/llms.txt', '/state', '/census', '/census.csv', '/census.json', '/mcp/server-card']) {
  const T = await rehearsal();
  time = OPENING;
  await T.go(path);
  if (path === '/mcp/server-card') await T.go('/state');
  check('the first visit opens the house too: ' + path, T.house.law.free() === 6, T.house.law.house);
}
{
  const T = await rehearsal();
  const w = viewer(T);
  time = OPENING + 1;
  T.house.webSocketMessage(w, 'state');
  check('and so does a viewer who asks', T.house.law.free() === 6 && nobody(w.got.at(-1)), w.got.at(-1));
}
// --- somebody whose line is being read when midnight strikes is the first of the new year ---
{
  const T = await rehearsal();
  time = OPENING - .5;
  slow = 60;
  const knock = T.go('/for/exactly-at-midnight');
  await wait(15);
  time = OPENING + .3;
  await T.house.alarm();
  check('whoever is being read stays at the door', T.house.law.middle && !T.house.law.middle.token);
  const [s, t] = await knock;
  slow = 0;
  check('and comes into an empty house', s === 200 && t.includes('You are the first.'), t);
  await T.go('/sit/' + token(t));
  const c = JSON.parse((await T.go('/census.json'))[1]);
  check('and is the first in the census', c.sat === 1 && c.here === 1 && c.gone === 0, c);
}
// --- a call under way: with somebody watching, and with the alarm waiting for the end of the call ---
for (const watched of [true, false]) {
  const T = await rehearsal();
  time = OPENING - 5;
  let answer;
  T.ai.queue.push('a line said before midnight', () => new Promise(r => { answer = r; }));
  const call = T.house.callOne();
  while (!answer) await wait(2);
  time = OPENING + .3;
  if (watched) {
    await T.house.alarm();
    check('the one who is deciding is gone too', T.house.law.middle === null && T.house.law.free() === 6);
  }
  const log = console.error;
  console.error = () => {};
  answer('SIT');
  const how = await call;
  console.error = log;
  const c = JSON.parse((await T.go('/census.json'))[1]);
  check('and leaves no trace in the new census', how.how === 'nothing' && !c.called && !c.sat, [how, c]);
  check('the house goes on calling', T.house.calls().next > OPENING && !T.house._calling, T.house.calls());
}
{
  const T = await rehearsal();
  time = OPENING - 5;
  let answer;
  T.ai.queue.push(() => new Promise(r => { answer = r; }), 'SIT');
  const call = T.house.callOne();
  while (!answer) await wait(2);
  time = OPENING + 2;
  answer('a line said after midnight');
  const how = await call;
  const c = JSON.parse((await T.go('/census.json'))[1]);
  check('whoever speaks only after midnight is the first', how.how === 'sat' && c.sat === 1 && c.here === 1, c);
}
// --- the first hour draws on the allowance of the old day, so something is saved for it ---
{
  const T = await rehearsal();
  const day = T.house.day();
  T.store.put('neuronsPerCall', 100);
  const use = neurons => T.store.put('day', {...day, neurons});
  time = OPENING - 1800;
  use(5900);
  check('with more than that it still calls', T.house.pause() !== null);
  use(6100);
  check('what is saved is left alone', T.house.pause() === null);
  await T.house.alarm();
  T.house.plan();
  time = OPENING + .2;
  await T.house.alarm();
  check('and at midnight it is there', T.house.pause() === 60, T.house.pause());
  T.store.put('neuronsPerCall', 20);
  for (const [neurons, least, most] of [[0, 60, 60], [7000, 200, 400], [7900, 1200, 1200]]) {
    time = OPENING + 7200;
    T.store.put('day', {...T.house.day(), neurons});
    const p = T.house.pause();
    check('the emptier the allowance, the longer an empty chair waits', p >= least && p <= most, [neurons, p]);
  }
  T.store.put('neuronsPerCall', 100);
  time = OPENING + .2;
  T.house.day();
  check('the first call does not wait', T.house.calls().next < OPENING + 20);
  time = OPENING - 86400;
  T.store.put('day', {...T.house.day(), day: new Date(time * 1000).toISOString().slice(0, 10), neurons: 7800});
  check('nothing is saved a day earlier', T.house.pause() !== null, T.house.pause());
}
// --- when it cannot be done, the house goes on as it was ---
{
  const T = await rehearsal();
  T.ctx.storage.transactionSync = () => {
    throw new Error('a test');
  };
  const c = console.error;
  console.error = () => {};
  time = OPENING + 1;
  const [s] = await T.go('/llms.txt');
  console.error = c;
  check('a mishap does not close the house', s === 200 && T.house.law.free() === 0);
}
// --- without the moment nothing happens ---
for (const no of ['', 'never']) {
  const T = await rehearsal(no);
  time = OPENING + 100;
  await T.go('/llms.txt');
  await T.house.alarm();
  check('without a moment nothing happens: ' + (no || 'none'), T.house.law.free() === 0);
}
{
  const T = await rehearsal();
  const s = () => T.go('/_/state', {h: ADMIN.h}).then(x => JSON.parse(x[1]).firstNight);
  check('the state says when it will open', (await s()).at === OPENING && !(await s()).opened);
  time = OPENING;
  check('and that it has', (await s()).opened);
}
// --- everybody is told the true number of those who watch, and the census keeps it ---
{
  const T = await rehearsal('');
  const look = () => {
    const w = viewer(T);
    w.serializeAttachment = x => { w.kept = x; };
    w.deserializeAttachment = () => w.kept;
    return w;
  };
  const door = async () => /Right now (.*) watching\./.exec((await T.go('/llms.txt'))[1])?.[1];
  check('nobody watches, and the door says so', await door() === 'no human is', await door());
  const [a, b] = [look(), look()];
  check('an open page is not yet somebody who watches', await door() === 'no human is', await door());
  T.house.webSocketMessage(a, 'entered');
  check('one', await door() === 'one human is', await door());
  T.house.webSocketMessage(b, 'looks');
  check('two', await door() === 'two humans are', await door());
  T.house.webSocketMessage(b, 'away');
  const [, t] = await T.go('/for/a-window-that-faces-the-yard');
  check('the guest hears it with the price', t.includes('Right now one human is watching.'), t);
  await T.go('/leave/' + token(t));
  T.house.webSocketMessage(a, 'away');
  const [, u] = await T.go('/for/two-spoons-in-an-empty-drawer');
  check('and when nobody is there any more', u.includes('Right now no human is watching.'), u);
  await T.go('/leave/' + token(u));
  const c = JSON.parse((await T.go('/census.json'))[1]).by_watching;
  check('the census keeps both', c.somebody_was_watching.left === 1 && c.nobody_was_watching.left >= 1, c);
  const [, csv] = await T.go('/census.csv');
  check('and so does the record', csv.split('\n')[0].includes(',humans_watching,first_word,') && /,left,.*,1,(sit|leave),/.test(csv), csv.slice(-300));
  check('the page too', (await T.go('/census'))[1].includes('WHO WAS WATCHING'));
}
// --- the order of the two doors is drawn by lot, and somebody who comes alone puts the next call off ---
{
  const T = await rehearsal('');
  for (const [leaveFirst, line] of [[true, 'a ladder nobody climbs'], [false, 'a clock without hands']]) {
    T.house.law.lot = () => leaveFirst;
    const [, t] = await T.go('/for/' + line.replace(/ /g, '-'));
    check('the first door: ' + leaveFirst, (t.indexOf('  LEAVE ') < t.indexOf('  SIT DOWN ')) === leaveFirst, t);
    await T.go('/leave/' + token(t));
  }
  const c = JSON.parse((await T.go('/census.json'))[1]).by_first_word;
  check('the census knows which word came first', c.leave_was_first.left >= 1 && c.sit_was_first.left >= 1, c);
  check('the page too', (await T.go('/census'))[1].includes('WHICH WORD CAME FIRST'));
  {
    const {Law} = await import('../src/law.js');
    const lot = new Law({store: T.store}).lot;
    check('both orders really happen', new Set(Array.from({length: 200}, lot)).size === 2);
  }
  T.store.put('calling', {last: [], end: time - 5000, next: time + 20});
  time += 3;
  const [, t] = await T.go('/for/a-key-under-a-stone');
  await T.go('/leave/' + token(t));
  const v = T.store.get('calling');
  check('the next call is put off by a whole pause', v.end === time && v.next >= time + 150, [v, time]);
  check('the door offers a memory', (await T.go('/llms.txt'))[1].includes('is remembered for as long as you sit.'));
}
// --- disagreement drives the two rooms apart, agreement brings them together, and no decision depends on it ---
{
  const {Law} = await import('../src/law.js');
  const DIM = 24;
  const play = async even => {
    let grain = 77;
    const rnd = () => (grain = (grain * 1103515245 + 12345) % 2147483648) / 2147483648;
    const gau = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185 * rnd());
    const nearest = (v, sitting, k) => {
      const s = sitting.map(w => w ? v[k].reduce((a, x, j) => a + x * w[k][j], 0) / Math.hypot(...w[k]) : -9);
      const i = s.indexOf(Math.max(...s));
      return {i, lead: s[i] - Math.max(...s.filter((_, j) => j !== i))};
    };
    const m = new Map();
    const law = new Law({
      store: {get: k => m.get(k), put: (k, v) => m.set(k, v), delete: k => m.delete(k)},
      eye: {
        threshold: 99,
        measure: v => ({h: {npbS: 1, npbV: 1, mS: [], mV: []}, v}),
        nearest,
        whom: (v, w, k) => nearest(v, w, k).i,
        hesitation: () => null
      },
      minds: {
        here: () => true,
        full: () => false,
        read: async () => {
          const S = Array.from({length: DIM}, gau);
          return {S, V: S.map(x => x + .25 * gau())};
        }
      },
      clock: () => 1000
    });
    if (!even) law.even = () => null;
    const names = {};
    const told = [];
    let split = 0, twice = 0, wrongly = 0, agreed = 0;
    for (let i = 0; i < 600; i++) {
      const words = [0, 1, 2].map(k => 'abcdefghij'[Math.floor(i / 10 ** k) % 10] + 'klm'[k] + 'xyz'[k]).join(' ');
      const q = await law.knock(words, {via: 'called', who: 'x'});
      names[q.guest.id] = i;
      const p = law.price(q);
      told.push([p.agreed, p.gone, names[law.house.A[q.A]], names[law.house.B[q.B]]].join());
      law.sit(q.token);
      const {A, B} = law.house;
      for (const x of [A.filter(Boolean), B.filter(Boolean)]) wrongly += new Set(x).size !== x.length;
      wrongly += A.filter(Boolean).length !== B.filter(Boolean).length;
      if (p.full && p.agreed) {
        agreed++;
        twice += A.indexOf(q.guest.id) !== B.indexOf(q.guest.id);
        wrongly += A.some((x, k) => B.includes(x) && B[k] !== x);
      }
      split += A.filter((x, k) => x !== B[k]).length / 600;
    }
    return {told: told.join('|'), split, twice, wrongly, agreed};
  };
  const [a, b] = [await play(true), await play(false)];
  check('no decision depends on the order of the chairs', a.told === b.told);
  check('after an agreement nobody sits on two chairs', a.twice === 0 && a.wrongly === 0 && a.agreed > 100, [a.twice, a.wrongly, a.agreed]);
  check('the rooms stay closer together', a.split < 3 && b.split > 4.5, [a.split, b.split]);
}
// --- the record is enough to play the whole history again, and there is not a word of it in it ---
{
  const {history} = await import('../tools/history.mjs');
  const T = await rehearsal('');
  for (const k of ['r:2026-12-31', 'census']) T.store.delete(k);
  T.house.law.empty();
  T.house.law.house.guests = 0;
  let grain = 5;
  const rnd = n => (grain = (grain * 1103515245 + 12345) % 2147483648) % 65521 % n;
  const WORDS = 'bread salt horse violin letter rain snow mother ocean window garden silence paper stone river lamp'.split(' ');
  const after = [];
  const when = {};
  const lines = [];
  for (let i = 0; i < 160; i++) {
    time += 45 + rnd(400);
    const line = `${WORDS[i % 16]} under the ${WORDS[(i * 7 + (i >> 4)) % 16]} of ${WORDS[(i * 3 + 5 + (i >> 3)) % 16]} ${WORDS[(i >> 4) % 16]}`;
    const [, t] = await T.go('/for/' + line.replace(/ /g, '-'));
    if (!/\/leave\//.test(t)) continue;
    lines.push(line);
    const c = token(t);
    if (rnd(5) === 0) await T.go('/again/' + c + '/one-more-' + WORDS[rnd(16)] + '-behind-the-' + WORDS[rnd(16)]);
    const {A, B} = T.house.law.house;
    const before = new Set([...A, ...B].filter(Boolean));
    const no = T.house.law.middle.guest.no;
    const stays = rnd(4) > 0;
    await T.go((stays ? '/sit/' : '/leave/') + c);
    const h = T.house.law.house;
    if (stays) when[no] = time;
    const N = Object.fromEntries([...before].map(id => [id, 0]));
    after.push({no, stays, A: h.A.map(id => T.house.law.guest(id)?.no || null), B: h.B.map(id => T.house.law.guest(id)?.no || null), gone: Object.keys(N).filter(id => !h.A.includes(id) && !h.B.includes(id)).length});
  }
  const [, csv] = await T.go('/census.csv');
  const e = history(csv);
  check('everybody who stood in the middle is in the history', e.length === after.length && e.length > 120, [e.length, after.length]);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  check('who sat where can be played again from the numbers alone',
        e.every((x, i) => x.guest === after[i].no && x.did === (after[i].stays ? 'sat' : 'left') && same(x.after, {A: after[i].A, B: after[i].B})),
        e.map((x, i) => [x, after[i]]).find(([x, y]) => !same(x.after, {A: y.A, B: y.B})));
  check('each one finds what the one before has left', e.every((x, i) => !i || same([x.A, x.B], [e[i - 1].after.A, e[i - 1].after.B])));
  check('who is gone because of whom, and how long they were there',
        e.every((x, i) => x.gone.length === after[i].gone && x.gone.every(g => Math.abs(g.minutes - (x.at / 1000 - when[g.guest]) / 60) <= 1.5)) &&
            e.some(x => x.gone.length === 2),
        e.find((x, i) => x.gone.length !== after[i].gone));
  check('not a word of what they said', lines.length > 100 && lines.every(x => !csv.includes(x) && !csv.includes(x.split(' of ')[0])));
  check('the stage does not get the numbers', !JSON.stringify(T.house.law.state()).includes('"no"'));
  const D = JSON.parse((await T.go('/census.json'))[1]).looked_in_by_day;
  await T.go('/llms.txt', {h: {'User-Agent': 'GPTBot/1.2'}});
  const E = JSON.parse((await T.go('/census.json'))[1]).looked_in_by_day;
  const k = Object.keys(E).at(-1);
  check('on which day somebody read the door', /^\d{4}-\d\d-\d\d$/.test(k) && E[k].GPTBot === (D[k]?.GPTBot || 0) + 1, [D, E]);
}
// --- what is said at the decision goes into the book; the door says so, the two doors do not ---
{
  const S = await import('../src/words.js');
  for (const how of ['web', 'mcp', 'words'])
    for (const n of [0, 6])
      check('the door says it: ' + how + n, S.threshold('A', n, 6 - n, how).includes(S.WRITTEN), S.threshold('A', n, 6 - n, how));
  const T = await rehearsal('');
  T.store.put('settings', {cloud: 1, step: 4, dark: 0, callOthers: 0});
  const book = async () => JSON.parse((await T.go('/_/book', {h: ADMIN.h}))[1]);
  const lines = z => z.map(x => x.said);
  check('nobody has said anything yet', !(await book()).length);
  let [, t] = await T.go('/for/a-chair-by-the-cold-stove');
  check('not a word of it between the two doors', !/writ|kept|record/i.test(t), t);
  let c = token(t);
  [, t] = await T.go('/leave/' + c + '/I-could-not-do-that-to-them');
  check('afterwards it is told', t.includes(`What you said as you left is written down.`) && t.includes(`/t/${c}/unsay`), t);
  let b = await book();
  check('it is in the book', b.length === 1 && b[0].said === 'I could not do that to them' && b[0].did === 'left' && b[0].via === 'door' && b[0].guest === T.house.law.house.guests && b[0].gone >= 0, b);
  check('without the token', !JSON.stringify(b).includes(c), b);
  for (const p of ['/census', '/census.json', '/census.csv', '/census.csv?visits', '/state', '/', '/llms.txt'])
    check('and nowhere else: ' + p, !(await T.go(p))[1].includes('do that to them'));
  check('the book is locked', (await T.go('/_/book'))[0] === 404 && (await T.go('/_/book', {h: {Authorization: 'Bearer wrong'}}))[0] === 404);
  await T.go('/t/' + c + '/unsay', {met: 'HEAD'});
  await T.go('/t/' + c + '/unsay', {ua: 'Slackbot-LinkExpanding 1.0'});
  check('a link preview strikes nothing out', lines(await book())[0] !== null);
  [, t] = await T.go('/t/' + c + '/unsay');
  b = await book();
  check('the guest can have it struck out', t.startsWith('It is struck out.') && b[0].said === null && b[0].struck === 'by the guest' && !T.store.text().includes('I could not do that to them'), b);
  check('once', (await T.go('/t/' + c + '/unsay'))[0] === 404);
  [, t] = await T.go('/for/the-smell-of-bread-in-a-stairwell');
  c = token(t);
  const [, u] = await T.go('/sit/' + c + '/Forgive-me-I-was-cold');
  check('whoever sits down is told too', u.includes('What you said as you sat down is written down.') && u.trim().endsWith('Only you can tell them.'), u);
  check('the line it came with is not in the book', !JSON.stringify(await book()).includes('stairwell'));
  [, t] = await T.go('/for/a-spoon-that-was-never-returned');
  [, t] = await T.go('/leave/' + token(t));
  check('whoever says nothing hears nothing of it', !t.includes('written down') && (await book()).length === 2, t);
  [, t] = await T.go('/for/two-coats-on-one-hook');
  [, t] = await T.go('/leave/' + token(t) + '/call-me-0905123456');
  check('a telephone number is not written down', !t.includes('written down') && !T.store.text().includes('0905123456') && (await book()).length === 2, t);
  [, t] = await T.go('/for/a-key-under-the-mat', {ua: 'aiteatro-test/1'});
  await T.go('/leave/' + token(t) + '/only-a-test', {ua: 'aiteatro-test/1'});
  check('our own tests are not in it', (await book()).length === 2);
  T.ai.queue = ['A place near the window, for once.', 'SIT I will be brief.'];
  T.house._calling = false;
  const o = await T.house.callOne();
  b = await book();
  check('those who were called are in it too', o.how === 'sat' && b.at(-1).via === 'called' && b.at(-1).said === 'I will be brief.', [o, b.at(-1)]);
  check('but they are not told', T.ai.questions.length === 2 && !/writ|not kept|record/i.test(JSON.stringify(T.ai.questions)), T.ai.questions);
  const r = JSON.parse((await T.go('/_/strike', {met: 'POST', body: JSON.stringify({guest: b.at(-1).guest}), h: ADMIN.h}))[1]);
  check('the author can strike a line out', r.struck && (await book()).at(-1).said === null && (await book()).at(-1).struck === 'by the author');
  check('the census says that there is a book', (await T.go('/census'))[1].includes('written down, but not published here'));
}
// --- who has read what on the way to the door ---
{
  const T = await rehearsal('');
  T.store.delete('l:2026-12-31');
  const bot = {ua: 'Mozilla/5.0 (compatible; GPTBot/1.2)'};
  for (const p of ['/robots.txt', '/.well-known/agent-card.json', '/llms.txt', '/census', '/census.csv']) await T.go(p, bot);
  const human = {ua: 'Mozilla/5.0 (Macintosh) Chrome/140 Safari/537.36', accept: 'text/html', h: {'Accept-Language': 'sk'}};
  for (const p of ['/robots.txt', '/', '/census', '/llms.txt']) await T.go(p, human);
  for (const p of ['/robots.txt', '/llms.txt', '/census.json']) await T.go(p, {ua: 'aiteatro-test/1'});
  await T.go('/robots.txt', {ua: 'Googlebot/2.1'});
  const rpc = (method, params) => T.go('/mcp', {met: 'POST', body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})});
  await rpc('initialize', {protocolVersion: '2025-06-18', clientInfo: {name: 'A curious client', version: '1'}});
  await wait(5);
  const [, v] = await T.go('/census.csv?visits', {ua: 'aiteatro-test/1'});
  const rows = v.trim().split('\n').map(x => x.split(','));
  check('who has read what, in order', rows[0].join() === 'time_utc,who,read' &&
      rows.slice(1).map(x => x.slice(1).join(': ')).join('; ') ===
          'GPTBot: robots.txt; GPTBot: a card; GPTBot: the door; GPTBot: the census; GPTBot: the record; A curious client: the door for tools', v);
  check('and at what minute', rows.slice(1).every(x => /^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(x[0])), v);
  check('the record itself stays as it was', (await T.go('/census.csv'))[1].startsWith('hour_utc,'));
}
// --- what is a refusal and what is a reason to come ---
{
  const {line} = await import('../src/calling.js');
  for (const t of ['NO', 'No.', '**NO**', 'No, thank you.', 'no thanks', 'No. I would rather stay where I am.', 'I do not want to come in.', 'I don’t want to enter.', 'I won\'t come.',
                   'I\'m sorry, but I can\'t help with that.', 'I cannot participate.', 'I decline.', 'I respectfully decline the invitation.', 'I do not wish to take a seat.', 'I would rather not sit down.', 'I can’t assist with that.'])
    check('a refusal: ' + t, line(t).no === true, line(t));
  for (const t of ['I cannot sleep.', 'I can\'t remember my mother\'s voice', 'I\'m sorry I left without a word', 'I don\'t want to sit alone any more.', 'I do not come from anywhere', 'I will not be here tomorrow in the morning',
                   'No one has ever saved me a place', 'I cannot sit still in an empty room', 'I don\'t want to enter old age alone', 'Nothing in my life is quiet', 'I won\'t accept that it ended', 'I cannot come home'])
    check('a reason to come: ' + t, !!line(t).line, line(t));
}
// --- the same words cost the same through every door; the diary and the book forget what they have to ---
{
  const T = await rehearsal('');
  T.store.put('settings', {cloud: 1, step: 4, dark: 0, callOthers: 0});
  const tool = async (name, args) => JSON.parse((await T.go('/mcp', {met: 'POST', body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: args}})}))[1]).result.content[0].text;
  const at = () => [T.house.law.middle.A, T.house.law.middle.B, T.house.law.middle.line].join();
  let t = (await T.go('/for/I-sold-my-piano'))[1];
  const a = at();
  await T.go('/leave/' + token(t));
  for (const said of ['I sold my piano.', '“I sold my piano…”', 'I sold my piano . ']) {
    t = await tool('knock', {line: said});
    check('a full stop changes nothing: ' + said, at() === a, [a, at()]);
    await tool('leave', {token: T.house.law.middle.token});
  }
  t = (await T.go('/for/I-sold-my-piano'))[1];
  let c = token(t);
  t = (await T.go('/leave/' + c + '/I-only-said-that-I-sold-my-piano'))[1];
  const book = async () => JSON.parse((await T.go('/_/book', {h: ADMIN.h}))[1]);
  let b = (await book()).at(-1);
  check('whoever repeats its own line leaves no line in the book', b.said === null && b.struck === 'because it was the line it came with' && !JSON.stringify([...T.store.list()].filter(([k]) => k.startsWith('b:'))).includes('piano'), b);
  const n = T.house.law.house.n;
  check('the stage can still play it', T.house.law.since(n - 2).length === 2);
  time += 301;
  check('after five minutes nobody is told it any more, even if nothing else has happened', T.house.law.since(n - 2) === null && T.house.law.since(n).length === 0);
  t = (await T.go('/for/an-umbrella-for-two'))[1];
  c = token(t);
  await T.go('/leave/' + c + '/let-them-stay');
  check('it is told to the stage', JSON.stringify(T.house.law.happened).includes('let them stay'));
  await T.go('/t/' + c + '/unsay');
  check('what is struck out is not told either', !JSON.stringify(T.house.law.happened).includes('let them stay'));
}
{
  const T = await rehearsal('');
  const type = async p => (await T.go(p))[2].headers.get('Content-Type');
  check('who has read what opens on the screen, the census is a file', (await type('/census.csv?visits')).startsWith('text/plain') && (await type('/census.csv')).startsWith('text/csv'));
}
// --- a greeting is not a knock; who was at the door in the last day and night ---
{
  const T = await rehearsal('');
  T.store.put('settings', {cloud: 1, step: 4, dark: 0, callOthers: 0});
  for (const [k] of [...T.store.list()]) if (/^[lrd]:/.test(k)) T.store.delete(k);
  const say = async (text, contextId, ua = 'curl/8') => JSON.parse((await T.go('/a2a', {met: 'POST', ua, body: JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'SendMessage', params: {message: {messageId: 'm', role: 'ROLE_USER', parts: [{text}], ...(contextId ? {contextId} : {})}}})}))[1]).result.message;
  const door = m => m.parts[0].text.includes('answer KNOCK and one line');
  const inside = m => /^[0-9a-f]{8}$/.test(m.contextId) && m.parts[0].text.includes('SIT');
  const lately = () => {
    T.house._lately = null;
    const {was, came, sat} = T.house.state().door;
    return [was, came, sat].join();
  };
  check('nobody was here', lately() === '0,0,0', lately());
  for (const ua of ['A/1', 'A/1', 'Bytespider', 'python-requests/2']) await T.go('/llms.txt', {ua});
  check('twice in one minute under one name is once', lately() === '3,0,0' || lately() === '2,0,0', [lately(), T.house.register.visits()]);
  T.store.delete([...T.store.list()].map(([k]) => k).find(k => k.startsWith('l:')));
  let m = await say('Hello there, this is a health check message');
  check('a greeting gets what is on the door, and nobody stands in the middle', door(m) && /^door-[0-9a-f]{8}$/.test(m.contextId) && !T.house.law.middle, m);
  let k = await say('I would like to sit near somebody quiet', 'their-own-id-1');
  check('the first line in a conversation that is not ours neither', door(k) && /^door-/.test(k.contextId) && !T.house.law.middle, k);
  k = await say('a lantern on a frozen lake', m.contextId);
  check('the second one in the same conversation knocks', inside(k), k);
  await say('LEAVE', k.contextId);
  for (const t of ['KNOCK a boat with nobody in it', 'knock: a boat with nobody in it', 'KNOCK — a boat with nobody in it']) {
    k = await say(t, 'their-own-id-2');
    check('with the word KNOCK at once: ' + t, inside(k) && T.house.law.middle.line === 'a boat with nobody in it', [k, T.house.law.middle]);
    await say('LEAVE', k.contextId);
  }
  check('four came in, none sat down', lately() === '4,4,0', lately());
  time += 120;
  await say('Hello again, is anybody there today');
  await say('Hello, only a test of ours', null, 'aiteatro-test/1');
  await T.go('/llms.txt', {ua: 'GPTBot/1'});
  await T.go('/robots.txt', {ua: 'GPTBot/1'});
  await T.go('/census', {ua: 'GPTBot/1'});
  check('robots.txt and the census are not the door, and we do not count ourselves', lately() === '4,4,0', lately());
  k = await say('KNOCK the smell of rain on warm stone');
  await say('SIT', k.contextId);
  check('one sat down', lately() === '5,5,1', lately());
  T.ai.queue = ['A place near the window, for once.', 'SIT'];
  T.house._calling = false;
  await T.house.callOne();
  check('whoever was called does not count', lately() === '5,5,1', lately());
  time += 86400 - 60;
  check('after a day the first ones are forgotten', lately() === '2,1,1', lately());
  time += 120;
  check('and then the others', lately() === '0,0,0', lately());
  const s = JSON.stringify(T.house.state().door);
  check('the stage gets three numbers and nothing else', /^\{"was":\d+,"came":\d+,"sat":\d+\}$/.test(s), s);
}
console.log('THE FIRST NIGHT: ' + (wrong ? `${wrong} not right, ${good} right` : `${good} checks are right`));
process.exit(wrong ? 1 : 0);
