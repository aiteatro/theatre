// AITeatro · house.js · The house on the web: one object that holds the law, the memory, the door and the
// viewers. It wakes the minds when somebody knocks, and when nobody knocks, it calls one of the intelligences
// it can reach (calling.js).
import {DurableObject} from 'cloudflare:workers';
import eye from './eye.bin';
import {D, LAYERS} from './mind.js';
import {Eye} from './eye.js';
import {Law} from './law.js';
import {Cloud} from './minds.js';
import {door, steps, answers, text} from './door.js';
import * as S from './words.js';
import {MINDS, pick, ask, line, decision} from './calling.js';
import {Census, family, name} from './census.js';
import {Book} from './book.js';
import {mcp, a2a} from './mcp.js';
import {Cues, CUE, page} from './cues.js';
import {enabled, route, interfaceFor, http} from '../chorus/door.js';
import {windowFor, checkStorage, release, stop} from '../chorus/release.js';
import {endOf, sweep, LAST, removeLine} from '../chorus/play.js';
const now = () => Date.now() / 1000;
const today = () => new Date().toISOString().slice(0, 10);
// of the 13,000 GB·s a day that the account has for free, the house takes at most this much
const CAP = 11500;
// GB·s, the least that the house counts for one reading. Cloudflare bills 0.3 to 3.1 (measured on 31 December
// 2026); the reserve also guards the 100,000 object calls a day, one reading makes 43 of them
const COST = 8;
// of its daily allowance the house may spend at most three quarters on calling others; the rest belongs to
// those who come by themselves
const CALLING = .75;
// of the 10,000 neurons a day that the account has for free: there must never be a bill
const NEURONS = 8000;
// what one call costs, until the house has measured an average of its own
const NEURONS_PER_CALL = 20;
// between two calls: 2.5 to 20 minutes with viewers (depending on what is left of the allowance), two hours
// without viewers
const PAUSE = [150, 1200];
const ALONE = 7200;
// while a chair is empty nobody has to get up, and the play has not really begun: the house calls six times as
// often, at most once a minute. If nobody wants to sit down, the pauses grow as the allowance shrinks
const EMPTY_CHAIR = [60, 1200];
// so many calls are saved for the opening: its first hour still draws on the allowance of the old day
const FIRST_HOUR = 20;
const KNOCKS = [15, 600];  // at most fifteen lines read from one address in ten minutes
// what stays when the house opens: how it is set up, what the day has already cost, where the minds live
const STAYS = new Set(['settings', 'day', 'neuronsPerCall', 'names', 'lastReading', 'outage']);
const b64 = s => {
  const b = atob(s);
  const u = new Uint8Array(b.length);
  for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i);
  return u.buffer;
};
export class House extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const kv = this.kv = ctx.storage.kv;
    this.cloud = new Cloud(env, kv);
    this.brake = new Map();
    this.waiting = new Map();
    const wake = t => this.wake(t);
    this.law = new Law({
      store: kv,
      eye: new Eye(eye),
      minds: this,
      clock: now,
      wake,
      tell: e => this.tell(JSON.stringify(e)),
      record: e => {
        this.register.record(e);
        if (e.via !== 'called' && ['sat', 'left'].includes(e.what)) this.cameAlone();
      },
      heard: e => this.book.write(e),
      watched: () => this.watching()
    });
    this.register = new Census(kv, now);
    this.book = new Book(kv, now, said => this.law.unsay(said));
    this.key = answers(kv, now, wake);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.firstNight = Date.parse(env.OPENING) / 1000 || 0;
    if (this.firstNight > now()) this.wake(this.firstNight);
  }
  // --- the first night ---
  // At the moment OPENING (wrangler.jsonc) the house starts from nothing, once: everybody from the rehearsals
  // is gone, their lines are deleted and the census begins at zero. Nobody has to be awake for it: it happens
  // with the first thing that reaches the house after that moment, and the alarm is set for it. Only somebody
  // whose line is just being read stays at the door, and will be the first
  opening() {
    const at = this.firstNight;
    if (!at || this._open || now() < at) return;
    this._open = true;
    if (this.kv.get('opened') === at) return;
    try {
      this.ctx.storage.transactionSync(() => {
        const q = this.law.middle;
        for (const k of [...this.kv.list()].map(([k]) => k))
          if (!STAYS.has(k)) this.kv.delete(k);
        if (q && !q.token) this.kv.put('middle', q);
        this.kv.put('opened', at);
      });
      this.law.empty();
      this.plan();
    } catch (e) { console.error('opening:', e && e.message); }
  }
  // --- the minds: either in the cloud (the setting “cloud” is switched on by the test), or at home on some
  // computer that signs in here with the key ---
  settings() { return this.kv.get('settings') || {cloud: 0, step: 4, dark: 0, callOthers: 0}; }
  home() { return this.ctx.getWebSockets('home').find(w => w.readyState === 1) || null; }
  here() {
    const n = this.settings();
    return !n.dark && ((n.cloud && !(this.kv.get('outage') > now())) || !!this.home());
  }
  day() {
    const d = this.kv.get('day');
    return {calling: 0, neurons: 0, ...(d && d.day === today() ? d : {day: today(), gbs: 0, lines: 0})};
  }
  full() { return !this.home() && this.day().gbs > CAP; }
  // only the time when a part of a mind really computes is billed; should a reading get stuck, every second
  // is counted as if eight of them were computing at once
  spent(s, lines) {
    const d = this.day();
    const g = Math.max(COST, s);
    d.gbs += g;
    if (this._calling) d.calling += g;
    d.lines += lines;
    this.kv.put('day', d);
  }
  neurons(n) {
    const d = this.day();
    d.neurons += n;
    this.kv.put('day', d);
  }
  async read(line) {
    const n = this.settings();
    if (n.cloud && !(this.kv.get('outage') > now())) {
      const t = now();
      try {
        const r = await this.cloud.read(line, n.step);
        this.spent(now() - t, 1);
        this.kv.put('lastReading', Math.round((now() - t) * 100) / 100);
        return r;
      } catch (e) {
        this.spent(now() - t, 0);
        this.kv.put('error', {t: now(), what: String(e && e.message).slice(0, 300)});
        if (!this.home()) {
          this.kv.put('outage', now() + 120);
          throw e;
        }
      }
    }
    return this._atHome(line);
  }
  _atHome(line) {
    const w = this.home();
    if (!w) throw new Error('the minds are not at home');
    const id = crypto.randomUUID();
    return new Promise((r, j) => {
      const c = setTimeout(() => {
        this.waiting.delete(id);
        j(new Error('the minds at home did not answer'));
      }, 60000);
      this.waiting.set(id, {r, j, c});
      w.send(JSON.stringify({id, line}));
    });
  }
  // --- the house calls ---
  calls() { return {last: [], end: 0, next: 0, ...this.kv.get('calling')}; }
  viewers() { return this.ctx.getWebSockets('viewer').length; }
  // how many people really look: they have gone in, and the page is not hidden behind another one
  watching() { return this.ctx.getWebSockets('viewer').filter(w => w.deserializeAttachment?.()?.looks).length; }
  // how long the silence between two calls should be; null = not today any more. What is left of both
  // allowances is spread over the rest of the day: even if somebody leaves the page open from the morning on,
  // there will still be someone to come in the evening. An empty chair is called for soon, even when nobody is
  // watching
  pause() {
    const d = this.day();
    const t = now();
    const end = (Math.floor(t / 86400) + 1) * 86400 - t;
    let more = Math.min(
        (CAP * CALLING - d.calling) / COST,
        (NEURONS - d.neurons) / Math.max(5, this.kv.get('neuronsPerCall') || NEURONS_PER_CALL));
    if (this.firstNight > t && this.firstNight < t + end) more -= FIRST_HOUR;
    if (more < 1 || d.gbs > CAP) return null;
    if (this.law.free()) return Math.min(EMPTY_CHAIR[1], Math.max(EMPTY_CHAIR[0], end / more / 6));
    return this.viewers() ? Math.min(PAUSE[1], Math.max(PAUSE[0], end / more)) : ALONE;
  }
  // Calling is a crutch. Whoever comes without being called puts the next call off by a whole pause: the more of
  // them come, the less the house calls. As long as a chair is empty, it goes on calling
  cameAlone() {
    if (this._calling || this.law.free()) return;
    this.kv.put('calling', {...this.calls(), end: now()});
    this.plan();
  }
  plan(viewerCame = false) {
    const v = this.calls();
    const t = now();
    let d = 0;
    if (this.settings().callOthers && this.env.AI) {
      const p = this.pause();
      d = p === null   ? (Math.floor(t / 86400) + 1) * 86400 + 60 :
          !this.here() ? t + 600 :
                         Math.max(t + 18, v.end + p);
      if (viewerCame && v.next > t && v.next <= d) return;
    }
    if (d === v.next) return;
    this.kv.put('calling', {...v, next: d});
    if (d) this.wake(d);
    this.tell(JSON.stringify({kind: 'waiting', call: Math.round(d)}));
  }
  /* Calls one of the intelligences. What it says and how it decides is its own affair; the house only
     listens. Nothing of what it said is kept, except for the line on the chair. */
  async callOne(which) {
    const z = this.law;
    if (this._calling || z.middle || !this.here() || this.full() || !this.env.AI)
      return {how: 'not possible now'};
    this._calling = true;
    const t0 = now();
    const v = this.calls();
    const m = which ? MINDS.find(x => x.name === which) : pick(v.last);
    if (!m) {
      this._calling = false;
      return {how: 'I do not know that one'};
    }
    this.kv.put('calling', {...v, last: [...v.last, m.name].slice(-4)});
    const K = steps(z, 'https://schism.aiteatro.com', 'called');
    const end = how => ({who: m.name, how});
    let q = null;
    let recorded = false;
    let spent = 0;
    const silence = how => {
      recorded = true;
      this.register.called(m.name, how);
      z.event(how === 'no' ? 'declined' : 'silent', {town: m.town});
      return end(how);
    };
    try {
      z.event('calls', {town: m.town});
      const speech = [{role: 'user', content: S.calling(z.free(), z.howMany(), z.called(), this.watching())}];
      const question = async () => {
        const o = await ask(this.env.AI, m, speech);
        const n = o.neurons || 12;
        spent += n;
        this.neurons(n);
        this.opening();
        return o.text;
      };
      const o = line(await question());
      if (!o.line) return silence(o.no ? 'no' : 'silence');
      // busy: somebody else has come in meanwhile, and they go first
      try {
        q = await K.knock(o.line, {via: 'called', who: m.name, town: m.town});
      } catch (e) {
        if (!(e instanceof S.Refused)) throw e;
        recorded = true;
        return ['empty', 'long', 'same'].includes(e.why) ? silence('silence') : end(e.why);
      }
      speech.push({role: 'assistant', content: q.line}, {role: 'user', content: q.text});
      for (let again = q.mayAgain;;) {
        const t = await question();
        const d = decision(t);
        if (d.what === 'sit') {
          K.sit(q.token, d.speech);
          return end('sat');
        }
        if (d.what === 'leave') {
          K.leave(q.token, d.speech);
          return end('left');
        }
        if (d.what !== 'again' || again || !d.speech) break;
        again = true;
        const n = await K.again(q.token, d.speech);
        speech.push({role: 'assistant', content: t}, {role: 'user', content: n.text});
      }
      z.close();
      return end('nothing');
    } catch (e) {
      const what = String(e && e.message).slice(0, 200);
      console.error('calling:', m.name, what);
      if (/neuron|daily free|4006|3036/i.test(what)) this.neurons(NEURONS);
      const s = z.middle;
      if (q) {
        if (s && s.token === q.token) z.close();
        return end('nothing');
      }
      if (!recorded) silence('silence');
      return {...end('silence'), error: what};
    } finally {
      const d = this.day();
      d.gbs += (now() - t0) * .128;
      this.kv.put('day', d);
      if (spent)
        this.kv.put(
            'neuronsPerCall', (this.kv.get('neuronsPerCall') || NEURONS_PER_CALL) * .95 + spent * .05);
      this._calling = false;
      this.kv.put('calling', {...this.calls(), end: now()});
      this.plan();
    }
  }
  // --- viewers ---
  tell(t) {
    for (const w of this.ctx.getWebSockets('viewer')) try {
        w.send(t);
      } catch {}
  }
  wake(t) {
    const ms = Math.ceil(t * 1000) + 200;
    this.ctx.storage.getAlarm().then(a => {
      if (!a || a > ms || a < Date.now()) return this.ctx.storage.setAlarm(ms);
    });
  }
  async alarm() {
    try {
      this.opening();
      this.law.closeOld();
      for (const [k, o] of this.kv.list({prefix: 'a:'}))
        if (o.until <= now()) this.kv.delete(k);
      const d = this.calls().next;
      if (d && d <= now() + .5 && !this._calling) {
        const r = this.law.middle ? null : await this.callOne();
        if (!r || r.how === 'not possible now') this.kv.put('calling', {...this.calls(), next: now() + 60});
      }
    } catch (e) { console.error('alarm:', e && e.message); } finally {
      const when = [...this.kv.list({prefix: 'a:'})].map(([, o]) => o.until);
      const chorusWake = sweep(this.kv, endOf(windowFor(this)), now());
      if (chorusWake) when.push(chorusWake);
      const q = this.law.middle;
      const d = this.calls().next;
      if (q) when.push(q.until);
      if (d) when.push(d);
      if (this.firstNight && !this._open) when.push(this.firstNight);
      if (when.length)
        await this.ctx.storage.setAlarm(
            Math.max(Date.now() + 500, Math.ceil(Math.min(...when) * 1000) + 200));
    }
  }
  // somebody reads the door and does not knock: the stage may know it, and so may the census
  doorNow(who) {
    this.opening();
    if (who) {
      this.register.looked(who);
      this.register.visit(who, 'the door');
      if (!this.law.middle && !this._calling && this.viewers() && now() - (this._looked || 0) > 100) {
        this._looked = now();
        this.law.event('looked');
      }
    }
    return {chorus:this.chorusOpen(), dark: !this.here(), n: this.law.free(), m: this.law.howMany(), v: this.law.called(), w: this.watching()};
  }
  // somebody who is not a human has read something else: robots.txt, a card, the census
  visited(who, what) {
    this.opening();
    this.register.visit(who, what);
  }
  census(who = null) {
    this.opening();
    if (who) this.register.visit(who, 'the census');
    const z = this.law;
    const since =
        [...new Set([...z.house.A, ...z.house.B])].map(i => z.guest(i)).filter(Boolean).map(h => h.since);
    return this.register.summary({
      here: z.howMany(),
      same_on: z.house.A.filter((x, i) => x && x === z.house.B[i]).length,
      longest: since.length ? S.long(now() - Math.min(...since)) : null
    });
  }
  records(who = null, visits = false, cues = false) {
    this.opening();
    if (who) this.register.visit(who, 'the record');
    if (cues) return new Cues(this.kv, now).csv();
    return visits ? this.register.visits() : this.register.csv();
  }
  state() {
    // who was at the door in the last day and night; counted again at most once a minute
    const t = now();
    if (!this._lately || t - this._lately.t > 60) this._lately = {t, ...this.register.lately()};
    const {t: _, ...door} = this._lately;
    return {...this.law.state(), call: Math.round(this.calls().next) || 0, door};
  }
  myTicket(code) {
    this.opening();
    return this.law.ticket(code);
  }
  rehearseChorus() { return checkStorage(this); }
  chorusOpen() { return enabled(windowFor(this)); }
  async fetch(r) {
    this.opening();
    const u = new URL(r.url);
    if (u.pathname === '/live') {
      if (r.headers.get('Upgrade') !== 'websocket') return text('This is for the stage.\n', 426);
      const [a, b] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(b, ['viewer']);
      this._greeted(b, u.searchParams.get('since'));
      return new Response(null, {status: 101, webSocket: a});
    }
    if (u.pathname === '/_/chorus-release') return release(this,r);
    if (u.pathname.startsWith('/_/')) return this.manage(r, u);
    if (u.pathname === '/state')
      return new Response(JSON.stringify(this.state()), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex'
        }
      });
    const ip = r.headers.get('CF-Connecting-IP') || '';
    const ua = family(r.headers.get('User-Agent'));
    const A = u.origin;
    if (route.test(u.pathname)) {
      if (!this.chorusOpen()) return text('There is nothing here.\n', 404);
      return http(r, interfaceFor(this, r, ua, ip));
    }
    if (CUE.test(u.pathname)) return page(new Cues(this.kv, now).step(u.pathname, ua, A));
    if (u.pathname === '/mcp' || u.pathname === '/a2a') {
      const how = u.pathname === '/mcp' ? 'mcp' : 'words';
      const K = steps(this.law, A, how);
      const o = {
        A,
        key: this.key,
        steps: K,
        chorus: this.chorusOpen() ? interfaceFor(this, r, ua, ip) : null,
        who: m => m ? name(m) : ua,
        looked: who => ua && this.doorNow(who),
        visited: (m, what = 'the door for tools') => ua && this.visited(m ? name(m) : ua, what),
        threshold: () => this.here() ?
            S.threshold(A, this.law.free(), this.law.howMany(), how, this.law.called(), this.watching()) :
            S.DARK,
        knock: (t, since) => this.mayKnock(ip, () => K.knock(t, since)),
        standing: c => {
          const q = this.law.middle;
          return q && q.token === c ? q : null;
        }
      };
      return (how === 'mcp' ? mcp : a2a)(r, o);
    }
    if (/^\/for(\/|$)/.test(u.pathname)) try {
        return await this.mayKnock(ip, () => door(r, this.law, this.key, ua));
      } catch (e) {
        if (e instanceof S.Refused) return text(S.ERRORS[e.why][1], S.ERRORS[e.why][0]);
        throw e;
      }
    return door(r, this.law, this.key, ua, this.book);
  }
  // only what the minds have really read is counted: nobody is punished for a mistake in the address
  async mayKnock(ip, f) {
    if (!ip || this.env.LOCAL) return f();
    const t = now();
    const z = (this.brake.get(ip) || []).filter(x => t - x < KNOCKS[1]);
    if (z.length >= KNOCKS[0]) throw new S.Refused('often');
    const n = this.day().lines;
    try {
      return await f();
    } finally {
      if (this.day().lines > n) {
        if (this.brake.size > 2000) this.brake.clear();
        this.brake.set(ip, [...z, now()]);
      }
    }
  }
  _greeted(w, since) {
    const e = since !== null && since !== '' ? this.law.since(+since) : null;
    if (e)
      for (const x of e) w.send(JSON.stringify(x));
    else w.send(JSON.stringify(this.state()));
    if (e) w.send(JSON.stringify({kind: 'waiting', call: Math.round(this.calls().next) || 0}));
  }
  // clicked “you may watch”: they should not wait long
  webSocketMessage(w, m) {
    this.opening();
    if (this.ctx.getTags(w).includes('home')) return this._fromHome(m);
    if (m === 'state') w.send(JSON.stringify(this.state()));
    else if (m === 'entered' || m === 'looks' || m === 'away') {
      w.serializeAttachment?.({looks: m !== 'away'});
      if (m === 'entered') this.plan(true);
    }
  }
  webSocketClose(w, code) {
    const d = this.ctx.getTags(w).includes('home');
    try {
      w.close(code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000);
    } catch {}
    if (d) {
      for (const c of this.waiting.values()) {
        clearTimeout(c.c);
        c.j(new Error('the minds have gone home'));
      }
      this.waiting.clear();
      if (!this.settings().cloud && this.ctx.getWebSockets('home').filter(x => x !== w).length === 0)
        this.tell('{"kind":"goDark"}');
    }
  }
  webSocketError(w) { this.webSocketClose(w, 1011); }
  _fromHome(m) {
    let v;
    try {
      v = JSON.parse(m);
    } catch { return; }
    if (v.hello) {
      this.tell(JSON.stringify({kind: 'dawn'}));
      return;
    }
    const c = this.waiting.get(v.id);
    if (!c) return;
    this.waiting.delete(v.id);
    clearTimeout(c.c);
    if (v.error) return c.j(new Error(v.error));
    const r = {guest: v.guest, bytes: v.bytes};
    for (const k of 'SV') {
      const f = new Float32Array(b64(v[k].path));
      if (f.length !== LAYERS * D || !f.every(Number.isFinite))
        return c.j(new Error('a mind at home returned something that is not a number'));
      r[k] = {path: f, nll: +v[k].nll};
    }
    c.r(r);
  }
  // --- managing the house: only with the key (tools/manage.mjs) ---
  async allowed(r) {
    const k = this.env.KEY;
    const h = (r.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!k || !h) return false;
    const e = new TextEncoder();
    const [a, b] = await Promise.all([k, h].map(x => crypto.subtle.digest('SHA-256', e.encode(x))));
    const p = new Uint8Array(a);
    const q = new Uint8Array(b);
    let d = 0;
    for (let i = 0; i < 32; i++) d |= p[i] ^ q[i];
    return !d;
  }
  async manage(r, u) {
    if (!await this.allowed(r)) return text('There is nothing here.\n', 404);
    const what = u.pathname.slice(3);
    const js = (o, st = 200) => new Response(JSON.stringify(o), {
      status: st,
      headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}
    });
    const settings = z => {
      const n = {...this.settings(), ...z};
      this.kv.put('settings', n);
      this.plan();
      this.tell(JSON.stringify(this.here() ? {kind: 'dawn'} : {kind: 'goDark'}));
      return n;
    };
    if (what === 'home') {
      if (r.headers.get('Upgrade') !== 'websocket') return js({error: 'websocket'}, 426);
      for (const w of this.ctx.getWebSockets('home')) try {
          w.close(1000, 'others have come');
        } catch {}
      const [a, b] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(b, ['home']);
      return new Response(null, {status: 101, webSocket: a});
    }
    if (what === 'state')
      return js({
        ...this.law.state(),
        here: this.here(),
        home: !!this.home(),
        settings: this.settings(),
        day: this.day(),
        names: this.kv.get('names') || {},
        lastReading: this.kv.get('lastReading') || null,
        neuronsPerCall: this.kv.get('neuronsPerCall') || null,
        firstNight: this.firstNight ?
            {at: this.firstNight, opened: this.kv.get('opened') === this.firstNight} :
            null,
        error: this.kv.get('error') || null,
        viewers: this.viewers(),
        arrived: this.law.house.arrived,
        calls: this.calls(),
        census: this.census()
      });
    if (what === 'chorus-last') return js(this.kv.get(LAST) || null);
    if (what === 'book') return js(this.book.read());
    if (r.method !== 'POST') return js({error: 'POST'}, 405);
    const v = await r.json().catch(() => ({}));
    if (what === 'chorus-stop') return js({closed:stop(this)});
    if (what === 'chorus-remove') return js({removed:removeLine(this.kv, v?.target)});
    if (what === 'read') {
      const t = now();
      try {
        if (v.where === 'home') {
          const x = await this._atHome(String(v.line));
          return js(this._out(x, t));
        }
        const x = await this.cloud.read(String(v.line), v.step || 4);
        this.spent(now() - t, 1);
        return js(this._out(x, t));
      } catch (e) {
        this.spent(now() - t, 0);
        return js({error: String(e && e.message), s: now() - t}, 500);
      }
    }
    if (what === 'set') {
      const z = {};
      for (const k of ['cloud', 'step', 'dark', 'callOthers'])
        if (k in v) z[k] = +v[k];
      this.kv.delete('outage');
      if (v.addUp) {
        const d = this.day();
        for (const k of ['gbs', 'neurons', 'calling']) d[k] += +v.addUp[k] || 0;
        this.kv.put('day', d);
      }
      if (v.lookedAgain) this.register.lookedAgain();
      return js(settings(z));
    }
    if (what === 'call') return js(await this.callOne(v.name ? String(v.name) : undefined));
    if (what === 'strike') return js({struck: this.book.strike({guest: +v.guest})});
    if (what === 'out') return js({shownOut: this.law.showOut(String(v.id))});
    return js({error: 'I do not know ' + what}, 404);
  }
  _out(x, t) {
    const f = a => {
      const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
      let s = '';
      for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
      return btoa(s);
    };
    return {
      s: Math.round((now() - t) * 100) / 100,
      guest: x.guest,
      bytes: x.bytes,
      S: {path: f(x.S.path), nll: x.S.nll},
      V: {path: f(x.V.path), nll: x.V.nll}
    };
  }
}
