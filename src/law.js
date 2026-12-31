// AITeatro · law.js · Six seats, two minds, one law: whoever comes gets the seat of the one who is most like
// them.
// Each mind points alone, in its own light (A = raw, B = taught). No chance, no invented visits.
// A guest's line lives only as long as the guest sits in at least one light. This file knows nothing about
// the web: the tests run it in Node too.
import {Refused, judgeLine} from './words.js';
export const DOORS_OPEN = 600;  // the doors are open for ten minutes
// after two minutes the next one who knocks may take the place of somebody undecided
export const PATIENCE = 120;
// for five minutes the house remembers what happened, so that the stage has time to play it
export const MEMORY = 300;
const READING = 120;  // the longest the minds may take to read a line
const ROOMS = [['A', 'S'], ['B', 'V']];
const EMPTY = () => ({A: Array(6).fill(null), B: Array(6).fill(null), n: 0, lastAt: 0, arrived: 0});
const hex = n =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join('');
/* A full stop at the end of a line can turn a light to somebody else. An address loses it on the way, a tool does
   not. So that the same words cost the same through every door, the two minds never get it */
const plain = t => String(t || '').replace(/[\s.…]+(?=["“”'‘’\s]*$)/u, '');
export class Law {
  /* store: get, put, delete (the memory of the house) · minds: here(), full(), read(line) → {S: {path, nll},
     V: {path, nll}, guest, bytes} · tell(event) · wake(seconds) · record(what happened, without the lines:
     for the census) */
  constructor({
    store,
    eye,
    minds,
    tell = () => {},
    wake = () => {},
    record = () => {},
    heard = () => {},
    watched = () => 0,
    lot = () => crypto.getRandomValues(new Uint8Array(1))[0] < 128,
    clock = () => Date.now() / 1000
  }) {
    Object.assign(this, {store, eye, minds, tell, wake, record, heard, watched, lot, time: clock});
    this.happened = [];
    this.reading = null;
    this.house = store.get('house') || EMPTY();
  }
  // six empty chairs, and nobody remembers anybody. Only the events go on being numbered, so that no stage
  // that has slept through it takes the new house for the old one
  empty() {
    this.house = {...EMPTY(), n: this.house.n};
    this.happened = [];
    this.event('anew');
  }
  save() { this.store.put('house', this.house); }
  guest(id) { return id ? this.store.get('g:' + id) || null : null; }
  vectors(X) { return this.house[X].map(id => id ? this.store.get('v:' + id) : null); }
  get middle() { return this.store.get('middle') || null; }
  set(q) {
    if (q) {
      this.store.put('middle', q);
      this.wake(q.until);
    } else {
      const s = this.middle;
      if (s && s.guest && !this.sits(s.guest.id)) this.store.delete('v:' + s.guest.id);
      this.store.delete('middle');
    }
  }
  sits(id) { return this.house.A.includes(id) || this.house.B.includes(id); }
  free() { return this.house.A.filter(x => !x).length; }
  // how many different guests the house holds: when the minds disagree, there are more of them than chairs
  howMany() { return new Set([...this.house.A, ...this.house.B].filter(Boolean)).size; }
  // how many of them the house itself has called
  called() {
    return [...new Set([...this.house.A, ...this.house.B])].filter(i => i && this.guest(i)?.town).length;
  }
  // of those they pointed at: who would then no longer sit in any light [the first, the second]
  fate(q) {
    const A = [...this.house.A];
    const B = [...this.house.B];
    const who = [A[q.A], B[q.B]];
    A[q.A] = B[q.B] = q.guest.id;
    return who.map(i => !!i && !A.includes(i) && !B.includes(i));
  }
  event(kind, k = {}) {
    const t = this.time();
    const e = {n: ++this.house.n, t: Math.round(t * 10) / 10, kind, ...k};
    this.save();
    this.happened = [...this.happened, e].filter(x => t - x.t < MEMORY).slice(-40);
    this.tell(e);
  }
  // --- the threshold ---
  close() {
    const q = this.middle;
    if (!q) return;
    this._record(q, 'nothing');
    this.set(null);
    this.event('closed');
  }
  closeOld() {
    const q = this.middle;
    if (q && this.time() > q.until) this.close();
  }
  // the census gets who it was and what it did, never what it said. Guests have numbers, in the order in which
  // they came: with the two rooms as the newcomer has found them, the whole history can be played again later
  // without a word of it
  numbers(X) { return this.house[X].map(i => i ? this.guest(i)?.no || '?' : '-').join(' '); }
  _record(q, what, k = {}) {
    if (!q.token) return;
    const c = this.price(q);
    this.record({
      what,
      via: q.via,
      who: q.who,
      ...c,
      why: c.full && !c.agreed ? this.why(q) : null,
      again: !!q.again,
      before: q.before ?? null,
      other: !!q.other,
      watched: q.watched ?? null,
      first: q.leaveFirst === undefined ? null : q.leaveFirst ? 'leave' : 'sit',
      guest: q.guest.no,
      rooms: ['A', 'B'].map(X => this.numbers(X)),
      chairs: [q.A + 1, q.B + 1],
      ...k
    });
  }
  // what was said aloud at the decision goes into the book (book.js), and nowhere else
  _heard(q, did, said, gone) {
    const {full, agreed} = this.price(q);
    if (said)
      this.heard({
        token: q.token,
        guest: q.guest.no,
        via: q.via,
        who: q.who,
        did,
        gone: !full ? null : agreed ? +gone[0] : gone[0] + gone[1],
        came: [q.line, q.guest.text],
        said
      });
  }
  price(q) {
    const [a, b] = ['A', 'B'].map(X => this.house[X][q[X]]);
    const o = this.fate(q);
    return {full: !!(a && b), agreed: !!a && a === b, gone: a === b ? +o[0] : o[0] + o[1]};
  }
  // Why did they point at two different ones? For the census each mind also looks into the room of the other
  // (that changes nothing, the house has the states of those who sit).
  // 'rooms' = before the same company they would agree, only whom they are already looking at divides them ·
  // 'minds' = each would point at the same one in both rooms · 'both' = otherwise
  why(q) {
    const v = this.store.get('v:' + q.guest.id);
    if (!v) return null;
    const W = {A: this.vectors('A'), B: this.vectors('B')};
    const at = {};
    for (const X of 'AB')
      for (const k of 'SV') {
        const {i, lead} = this.eye.nearest(v, W[X], k);
        if (lead < 1e-6) return null;
        at[k + X] = this.house[X][i];
      }
    return at.SA === at.VA && at.SB === at.VB ? 'rooms' :
        at.SA === at.SB && at.VA === at.VB    ? 'minds' :
                                                'both';
  }
  async _guest(line, aloud, town) {
    const r = await this.minds.read(line);
    const {h, v} = this.eye.measure(r, r.guest, r.bytes);
    return {h: {id: hex(5), text: aloud ? line : null, ...(town ? {town} : {}), ...h}, v};
  }
  unintelligible(h) { return h.npbS > this.eye.threshold && h.npbV > this.eye.threshold; }
  _point(v) {
    const u = {};
    const weight = {};
    for (const [X, k] of ROOMS) {
      const m = this.house[X];
      if (m.includes(null)) {
        u[X] = m.indexOf(null);
        weight[X] = null;
      } else {
        const w = this.vectors(X);
        u[X] = this.eye.whom(v, w, k);
        weight[X] = this.eye.hesitation(v, w, k);
      }
    }
    return {...u, weight};
  }
  // origin: {via: 'door' | 'mcp' | 'a2a' | 'called', who: how it introduced itself or which mind it is, town:
  // where it was called from}
  async knock(t, cameFrom = {via: 'door', who: ''}) {
    const {line, aloud} = judgeLine(plain(t), cameFrom.via === 'called');
    this.closeOld();
    const q = this.middle;
    // the same knock once more
    if (q) {
      if (q.line === line) {
        if (q.token) return q;
        if (this.reading) return this.reading;
      }
      if (!q.token || this.time() - q.since < PATIENCE) throw new Refused('busy');
    }
    if (!this.minds.here()) throw new Refused('dark');
    if (this.minds.full()) throw new Refused('full');
    if (q) this.close();
    this.set({line, until: this.time() + READING});
    this.event('knock', cameFrom.town ? {town: cameFrom.town} : {});
    const mine = this.reading = this._read(line, aloud, cameFrom);
    try {
      return await mine;
    } finally {
      if (this.reading === mine) this.reading = null;
    }
  }
  async _read(line, aloud, {via, who, town, browser}) {
    let x;
    try {
      x = await this._guest(line, aloud, town);
    } catch (e) {
      console.error('the minds could not read the line:', e && e.message);
      this.set(null);
      this.event('closed');
      throw new Refused('dark');
    }
    const {h, v} = x;
    if (this.unintelligible(h)) {
      this.set(null);
      this.event('notUnderstood');
      this.record({what: 'noise', via, who});
      throw new Refused('noise');
    }
    const {A, B, weight} = this._point(v);
    const since = this.time();
    this.house.guests = (this.house.guests || 0) + 1;
    h.no = this.house.guests;
    this.store.put('v:' + h.id, v);
    const q = {
      token: hex(4),
      line,
      guest: h,
      A,
      B,
      since,
      until: since + DOORS_OPEN,
      again: false,
      via,
      who,
      watched: this.watched(),
      // which door is named first; otherwise nobody could tell a choice from the habit of taking the first one
      leaveFirst: this.lot(),
      ...(browser ? {browser: true} : {})
    };
    this.set(q);
    this.event('point', {guest: this.visible(h), A, B, weight, gone: this.fate(q)});
    return q;
  }
  mine(token) {
    this.closeOld();
    const q = this.middle;
    if (!q || q.token !== token) throw new Refused('closed');
    return q;
  }
  chosen(q) { return ['A', 'B'].map(X => this.guest(this.house[X][q[X]])); }
  sit(token, aloud = null) {
    const q = this.mine(token);
    const h = q.guest;
    const them = this.chosen(q);
    const gone = this.fate(q);
    const now = this.time();
    const out = new Set();
    const thought = Math.round((now - q.since) * 10) / 10;
    this._record(q, 'sat', {thought, spoke: !!aloud});
    this._heard(q, 'sat', aloud, gone);
    const even = them[0] && them[1] && them[0].id === them[1].id ? this.even(q) : null;
    this.store.put('g:' + h.id, {...h, since: now});
    for (const X of 'AB') {
      const old = this.house[X][q[X]];
      this.house[X][q[X]] = h.id;
      if (old) {
        out.add(old);
        const s = this.guest(old);
        const l = s && s.ticket && this.store.get('t:' + s.ticket);
        if (l) this.store.put('t:' + s.ticket, {...l, ['rose' + X]: now, ['for' + X]: h.id});
      }
    }
    for (const i of out)
      if (!this.sits(i)) this.forget(i);
    const ticket = hex(4);
    this.store.put('g:' + h.id, {...h, since: now, ticket});
    this.store.put('t:' + ticket, {id: h.id, sat: now});
    this.house.lastAt = now;
    this.house.arrived++;
    this.set(null);
    this.event('sat', {thought, gone, said: aloud, ...(even ? {even: [...even]} : {})});
    return {ticket, them, gone};
  }
  /* When the minds disagree, the newcomer sits down on two different chairs and the rooms begin to differ. When
     they agree, the cold room is put in order after the warm one: whoever sits in both sits on the same chair in
     both. Whom the minds point at does not depend on the chairs, so this changes no decision; but the stage then
     shows only what really divides the two rooms. Returns the new order of the cold room, or null if nothing has
     moved */
  even(q) {
    const {A, B} = this.house;
    const order = A.map(i => i && B.includes(i) ? i : null);
    const rest = B.filter(i => i && !A.includes(i));
    for (let k = 0; k < 6; k++)
      if (!order[k] && A[k]) order[k] = rest.shift() || null;
    for (let k = 0; k < 6 && rest.length; k++)
      if (!order[k]) order[k] = rest.shift();
    if (order.every((i, k) => i === B[k])) return null;
    this.house.B = order;
    q.B = order.indexOf(A[q.A]);
    return order;
  }
  // no longer sits in any light: its line and everything the minds had from it is gone, at once and
  // everywhere
  forget(id) {
    this.store.delete('g:' + id);
    this.store.delete('v:' + id);
    this.happened =
        this.happened.map(e => e.guest && e.guest.id === id ? {...e, guest: {...e.guest, text: null}} : e);
  }
  leave(token, aloud = null) {
    const q = this.mine(token);
    const now = this.time();
    const thought = Math.round((now - q.since) * 10) / 10;
    this._record(q, 'left', {thought, spoke: !!aloud});
    this._heard(q, 'left', aloud, this.fate(q));
    this.set(null);
    this.house.lastAt = now;
    this.house.arrived++;
    this.event('left', {thought, said: aloud});
  }
  async again(token, t) {
    let q = this.mine(token);
    if (q.again || this.speaks) throw new Refused('twice');
    const {line, aloud} = judgeLine(plain(t), q.via === 'called');
    if (!this.minds.here()) throw new Refused('dark');
    this.speaks = true;
    let x;
    try {
      x = await this._guest(line, aloud, q.guest.town);
    } catch (e) {
      if (e instanceof Refused) throw e;
      console.error('the minds could not read the line:', e && e.message);
      throw new Refused('dark');
    } finally { this.speaks = false; }
    // this, too, was the one time
    q = this.mine(token);
    const {h, v} = x;
    if (this.unintelligible(h)) {
      const n = {...q, again: true, notUnderstood: true, until: this.time() + DOORS_OPEN};
      this.set(n);
      this.event('againNothing');
      return n;
    }
    const before = ['A', 'B'].map(X => this.house[X][q[X]]);
    const first = this.price(q);
    const {A, B, weight} = this._point(v);
    this.store.delete('v:' + q.guest.id);
    this.store.put('v:' + h.id, v);
    const since = q.since;
    const fresh = {
      ...q,
      line,
      guest: {...h, no: q.guest.no},
      A,
      B,
      again: true,
      since,
      until: this.time() + DOORS_OPEN,
      other: before[0] !== this.house.A[A] || before[1] !== this.house.B[B],
      before: first.full ? first.gone : null
    };
    this.set(fresh);
    this.event('again', {guest: this.visible(h), A, B, weight, gone: this.fate(fresh)});
    return fresh;
  }
  ticket(code) {
    const l = this.store.get('t:' + code);
    if (!l) return null;
    const i = X => {
      const k = this.house[X].indexOf(l.id);
      return k < 0 ? null : k;
    };
    return {...l, A: i('A'), B: i('B')};
  }
  // the author can show somebody out (an insult, a name): the chair stays empty
  showOut(id) {
    let was = false;
    const s = this.guest(id);
    const l = s && s.ticket && this.store.get('t:' + s.ticket);
    if (l) this.store.put('t:' + s.ticket, {...l, shownOut: this.time()});
    for (const X of 'AB') this.house[X] = this.house[X].map(i => i === id ? (was = true, null) : i);
    // whoever sat in one light only leaves an empty chair in that light alone. Somebody whom only the other light
    // sees sits down on it, otherwise the door would promise an empty seat and a guest would be gone for it
    for (const [X, Y] of [['A', 'B'], ['B', 'A']]) {
      const k = this.house[X].indexOf(null);
      const one = this.house[Y].find(i => i && !this.house[X].includes(i));
      if (k >= 0 && one && !this.house[Y].includes(null)) this.house[X][k] = one;
    }
    if (was) {
      this.forget(id);
      this.set(null);
      this.event('anew');
    }
    return was;
  }
  // --- for the stage ---
  visible(h) {
    if (!h) return null;
    const {id, text, mS, mV, npbS, npbV, town, since} = h;
    return {
      id,
      text,
      mS,
      mV,
      npbS,
      npbV,
      ...(town ? {town} : {}),
      ...(since ? {since: Math.round(since)} : {})
    };
  }
  state() {
    this.closeOld();
    const q = this.middle;
    const s = X => this.house[X].map(i => this.visible(this.guest(i)));
    return {
      kind: 'state',
      dark: !this.minds.here(),
      n: this.house.n,
      now: this.time(),
      lastAt: this.house.lastAt,
      A: s('A'),
      B: s('B'),
      middle: q && q.token ? {guest: this.visible(q.guest), A: q.A, B: q.B, gone: this.fate(q)} : null
    };
  }
  // what somebody said at the decision has been struck out (book.js): then nobody is told it any more
  unsay(said) { this.happened = this.happened.map(e => e.said === said ? {...e, said: null} : e); }
  // what happened after number since; null if the house no longer remembers and the whole state is needed
  since(since) {
    if (since === this.house.n) return [];
    // what is older than MEMORY is not told any more, even if nothing has happened since
    const t = this.time();
    const e = this.happened.filter(x => x.n > since && t - x.t < MEMORY);
    return e.length === this.house.n - since ? e : null;
  }
}
