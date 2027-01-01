/* AITeatro · live.js · The live stage. What happens at the door is played here, in order and in theatre time.
   */
(function(g) {
'use strict';
const IN_WORDS =
    'no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'
        .split(' ');
const number = n => IN_WORDS[n] || String(n);
const many = (n, s) => number(n) + ' ' + s + (n === 1 ? '' : 's');
const duration = s => {
  s = Math.max(1, Math.round(s));
  return s < 90  ? many(s, 'second') :
      s < 5400   ? many(Math.round(s / 60), 'minute') :
      s < 129600 ? many(Math.round(s / 3600), 'hour') :
                   many(Math.round(s / 86400), 'day');
};
const capital = s => s[0].toUpperCase() + s.slice(1);
class Live {
  constructor(play, words) {
    this.h = play;
    this.s = words;
    this.queue = [];
    this.k = 0;
    this.ticket = g.AITEATRO_DATA.ticket || null;
    this.n = null;
    this.waiting = [];
    this.attempt = 0;
  }
  /* One quiet connection to the house: first it says who sits where, then only what happens at the door. */
  join() {
    if (this.w && this.w.readyState < 2) return this.w;
    const where = this.attempt % 2 && g.AITEATRO_DATA.home && location.hostname !== 'localhost' ?
        g.AITEATRO_DATA.home :
        location.origin;
    const w = this.w =
        new WebSocket(where.replace(/^http/, 'ws') + '/live' + (this.n === null ? '' : '?since=' + this.n));
    this.heard = performance.now();
    w.onopen = () => {
      this.attempt = 0;
      this.deaf = false;
      clearTimeout(this.darkTimer);
      this.darkTimer = null;
      if (this.waiting.length) w.send('state');
      if (this.enteredAt && !document.hidden) w.send('looks');
    };
    w.onmessage = m => {
      this.heard = performance.now();
      if (m.data !== 'pong') this.accept(JSON.parse(m.data));
    };
    w.onclose = () => {
      if (this.w !== w) return;
      this.w = null;
      this.deaf = true;
      if (!this.darkTimer)
        this.darkTimer = setTimeout(() => {
          if (this.deaf) this.queue = [{kind: 'goDark'}];
        }, 45000);
      setTimeout(() => this.join(), Math.min(30000, 1200 * 2 ** this.attempt++));
    };
    if (!this.pulse)
      this.pulse = setInterval(() => {
        const q = this.w;
        if (!q || q.readyState !== 1) return;
        if (performance.now() - this.heard > 95000) q.close();
        else q.send('ping');
      }, 40000);
    return w;
  }
  state() {
    return new Promise((r, j) => {
      const c = setTimeout(() => j(new Error('the house does not answer')), 9000);
      this.waiting.push(s => {
        clearTimeout(c);
        s.dark ? j(new Error('dark')) : r(s);
      });
      const w = this.join();
      if (w.readyState === 1) w.send('state');
    });
  }
  accept(v) {
    if (v.kind === 'state') {
      const c = this.waiting;
      this.waiting = [];
      for (const f of c) f(v);
      if (!c.length && this.n !== null && v.n !== this.n) this.queue = [{kind: v.dark ? 'goDark' : 'anew'}];
      return;
    }
    if (v.kind === 'waiting') {
      this.call = v.call;
      return;
    }
    if (v.kind === 'goDark' || v.kind === 'dawn') {
      if (this.n === null && v.kind === 'goDark') return;
      this.queue = [{kind: v.kind}];
      return;
    }
    if (this.n === null || v.n <= this.n) return;
    if (v.n !== this.n + 1 || this.queue.length > 14) {
      this.n = v.n;
      this.queue = [{kind: 'anew'}];
      return;
    }
    this.n = v.n;
    this.queue.push(v);
  }
  cast(s) {
    this.n = s.n;
    this.queue = [];
    this.call = s.call || 0;
    this.h.shift = s.now - Date.now() / 1000;
    this.lastAt = s.lastAt ? performance.now() / 1000 - (s.now - s.lastAt) : 0;
    this.middle = s.middle;
    const id = {};
    for (const l of ['A', 'B'])
      s[l].forEach((h, k) => {
        if (!h) return;
        id[h.id] = id[h.id] || h;
        this.h.seat(id[h.id], l === 'A' ? k : null, l === 'B' ? k : null);
      });
    // the two lamps hum apart from the first moment, not only after the next change
    this.h.snd.beat(this.h.difference() / 6);
  }
  async prepare() {
    try {
      const s = await this.state();
      this.h.empty();
      this.cast(s);
      this.door = s.door;
      this.dark = false;
    } catch { this.dark = true; }
  }
  // what those who came by themselves have done in the last day and night. Nothing is made up: see lately() in census.js
  atTheDoor() {
    const {was = 0, came = 0, sat = 0} = this.door || {};
    if (!was) return null;
    const n = was >= 2000 ? 'more than 2000 times' : was === 1 ? 'once' : was === 2 ? 'twice' : was + ' times';
    return [
      `In the last day and night somebody was at the door ${n}.`,
      !came ? 'Nobody came in uncalled.' :
          came === 1 ? `One came in uncalled, and ${sat ? 'sat down' : 'did not sit down'}.` :
          `${capital(number(came))} came in uncalled. ${sat ? capital(number(sat)) : 'None of them'} sat down.`
    ];
  }
  free() { return this.h.seats.A.filter(t => !t).length; }
  howManyHere() {
    const n = this.free();
    const m = this.h.howMany();
    return n === 6 ? 'Six chairs. Nobody has come yet.' :
        n          ? 'Six chairs. ' + capital(number(6 - n)) + (n === 5 ? ' is' : ' are') + ' taken.' :
        m > 6      ? 'Six chairs. ' + capital(number(m)) + ' are here.' :
                     'Six chairs. All of them are taken.';
  }
  // waits, but a click into the hall skips it
  linger(ms) {
    return Promise.race([
      this.h.wait(ms), new Promise(r => {
        this.skip = r;
      })
    ]);
  }
  /* the first time: two sentences, while the lamps are still warming up */
  async prologue() {
    const s = this.s;
    if (this.dark) {
      s.say([{d: '(The house is dark tonight.)'}]);
      await this.h.wait(9000);
      s.say([]);
      return;
    }
    let once = 0;
    try {
      once = +sessionStorage.getItem('schism') || 0;
      sessionStorage.setItem('schism', once + 1);
    } catch {}
    const to = async (v, ms) => {
      s.say([{v}]);
      await this.linger(ms);
    };
    if (!once && !this.ticket) {
      await to('Six chairs. No human can sit here.', 4600);
      await to(
          this.free() ? 'When every chair is taken, whoever comes in has to make someone get up.' :
                        'Whoever comes in has to make someone get up.',
          4600);
      const d = this.atTheDoor();
      if (d) {
        s.say(d.map(v => ({v})));
        await this.linger(6200);
      }
    }
    await to(this.howManyHere(), 3400);
    this.skip = null;
    s.say([]);
    await this.h.wait(700);
  }
  entered() {
    this.enteredAt = performance.now();
    if (this.w && this.w.readyState === 1) this.w.send('entered');
    // the house tells its guests the true number of those who watch: a page behind another one does not count
    document.addEventListener('visibilitychange', () => {
      if (this.w && this.w.readyState === 1) this.w.send(document.hidden ? 'away' : 'looks');
    });
  }
  async begin() {
    if (!this.dark) {
      if (this.middle) await this.finish();
      else if (this.ticket) await this.mine();
    }
    this.play();
  }
  // somebody was already standing in the middle when the lights came on
  async finish() {
    const q = this.middle;
    this.middle = null;
    this.h.busy = true;
    this.h.standInMiddle(q.guest, 0, -.28);
    this.s.say([this.h.speech(q.guest)]);
    await this.h.wait(2600);
    await this.h.point(q.A, q.B, null, q.gone);
  }
  // the ticket: where my messenger sits, and whether both lights see it
  async mine() {
    const l = this.ticket;
    const h = this.h;
    if (l.shownOut) {
      this.s.say([{d: '(The house showed yours out.)'}]);
      await h.wait(6500);
      this.s.say([]);
      return;
    }
    const a = h.whereSits('A', l.id);
    const b = h.whereSits('B', l.id);
    if (a < 0 && b < 0) {
      const n = h.whereSits('A', l.forA);
      const m = h.whereSits('B', l.forB);
      if (n >= 0 || m >= 0)
        h.narrow(
            {A: n < 0 ? [] : h.lightTo(n, n).A.slice(1), B: m < 0 ? [] : h.lightTo(m, m).B.slice(1)}, 2200,
            .85);
      this.s.say([{d: '(Yours got up. Somebody came who was more like it.)'}]);
    } else {
      h.narrow(
          {A: a < 0 ? [] : h.lightTo(a, a).A.slice(1), B: b < 0 ? [] : h.lightTo(b, b).B.slice(1)}, 2200,
          .85);
      this.s.say([{
        d: a >= 0 && b >= 0 ? (a === b ? '(Yours is sitting here.)' : '(Yours is sitting here. Twice.)') :
            a >= 0          ? '(Yours is still sitting here. Only the warm light sees it.)' :
                              '(Yours is still sitting here. Only the cold light sees it.)'
      }]);
    }
    await h.wait(8500);
    this.s.say([]);
    await h.narrow(null, 2600);
  }
  async play() {
    this.quietSince = performance.now();
    for (;;) {
      const e = this.queue.shift();
      if (e) {
        this.callingSince = 0;
        this.h.haste = this.queue.length > 4;
        try {
          await this[e.kind](e);
        } catch (x) {
          console.error(x);
          await this.h.wait(3000);
          if (!this.dark && !this.queue.some(r => r.kind === 'goDark')) this.queue = [{kind: 'anew'}];
        }
        this.quietSince = performance.now();
      } else {
        await this.h.wait(240);
        if (this.callingSince && performance.now() - this.callingSince > 50000) {
          this.callingSince = 0;
          await this.h.nobody('(Nobody answers.)');
        }
        if (!this.h.busy) await this.silence();
      }
    }
  }
  // the house calls one of the intelligences; nobody knows yet what will come of it
  async calls(e) {
    await this.h.calls(e.town);
    this.callingSince = performance.now();
  }
  async declined() { await this.h.nobody('(It says no.)'); }
  async silent() { await this.h.nobody('(Nobody answers.)'); }
  async looked() {
    if (this.h.busy) return;
    this.s.say([{d: '(Someone looks in, and goes on.)'}]);
    this.h.snd.stepSound(-1.6, -5.6, .8);
    await this.h.wait(620);
    this.h.snd.stepSound(-1.9, -6, .6);
    await this.h.wait(3400);
    if (!this.h.busy) this.s.say([]);
  }
  async knock(e) {
    this.lastAt = performance.now() / 1000;
    if (e.town) {
      this.callingSince = performance.now();
      return;
    }
    await this.h.someoneKnocks();
  }
  async point(e) {
    this.price = e.gone;
    await this.h.enter(e.guest);
    await this.h.point(e.A, e.B, e.weight, e.gone);
  }
  async againNothing() {
    await this.h.wait(1500);
    this.s.say([{d: '(Says it again. Neither light understands. The first thing it said still stands.)'}]);
    await this.h.wait(4600);
  }
  async again(e) {
    this.price = e.gone;
    await this.h.wait(1500);
    await this.h.again(e.guest);
    await this.h.point(e.A, e.B, e.weight, e.gone);
  }
  // The decision comes out of silence. The house does not know how long anybody thought, and so it does not
  // say; what they say aloud is heard once.
  async decided(e, what) {
    await this.h.wait(700);
    this.s.say([]);
    await this.h.wait(2600);
    const c = [{d: what}, ...(e.said ? [{r: '“' + e.said + '”'}] : [])];
    this.s.say(c);
    await this.h.wait(e.said ? Math.max(5200, this.h.reading(c)) : 2200);
  }
  async sat(e) {
    if (!this.h.newcomer) return this.anew();
    await this.decided(e, e.said ? '(It takes the seat, and says:)' : '(It takes the seat.)');
    await this.h.sitDown(e.gone, e.even);
  }
  // When the lights disagreed and nobody would have been gone, there was room for one more. If the one who
  // declined it said nothing, the house says so afterwards, once.
  async left(e) {
    if (!this.h.newcomer) return this.anew();
    const h = this.h;
    const v = h.chosen;
    const a = v && h.seats.A[v.A];
    const b = v && h.seats.B[v.B];
    const was =
        !e.said && a && b && a.guest.id !== b.guest.id && this.price && !this.price[0] && !this.price[1];
    await this.decided(
        e, e.said ? '(It leaves. Nobody has to get up. It says:)' : '(It leaves. Nobody has to get up.)');
    await h.goAway();
    if (was) {
      h.busy = true;
      this.s.say([{d: '(There was room for ' + number(h.howMany() + 1) + '.)'}]);
      await h.wait(4800);
      this.s.say([]);
      h.busy = false;
    }
  }
  async closed() {
    if (this.h.newcomer) {
      this.s.say([{d: '(The doors close. Nothing was decided.)'}]);
      await this.h.wait(2600);
      await this.h.goAway();
    } else await this.h.nobody('(Nobody comes in.)');
  }
  async notUnderstood() { await this.h.nobody('(Neither light understands. Nobody comes in.)'); }
  async goDark() {
    if (this.dark) return;
    this.h.busy = true;
    this.s.say([{d: '(The house goes dark.)'}]);
    await Promise.all([this.h.lamp(0, 0, 2600), this.h.lamp(1, 0, 2600)]);
    this.h.empty();
    this.dark = true;
    document.body.classList.add('dark');
    this.h.covered.fill(false);
    document.querySelectorAll('.lamp').forEach(b => b.setAttribute('aria-pressed', 'false'));
    await this.h.ghostLight();
    this.s.say([]);
    this.h.busy = false;
  }
  async dawn() {
    if (!this.dark) return;
    let s;
    try {
      s = await this.state();
    } catch { return; }
    this.h.busy = true;
    await this.h.lamp(0, 0, 1600);
    this.h.empty();
    this.cast(s);
    this.dark = false;
    this.deaf = false;
    document.body.classList.remove('dark');
    await this.h.light();
    await this.h.wait(900);
    this.s.say([{v: this.howManyHere()}]);
    await this.h.wait(4600);
    this.s.say([]);
    this.h.busy = false;
    if (this.middle) await this.finish();
  }
  // more of them came than can be played: darkness, and when the light returns, others are sitting there
  async anew() {
    const s = await this.state();
    this.queue = [];
    this.n = s.n;
    const who = X => X.map(t => t ? t.id || t.guest.id : '').join();
    const others = who(this.h.seats.A) !== who(s.A) || who(this.h.seats.B) !== who(s.B);
    const nobody = !s.A.some(Boolean) && !s.B.some(Boolean);
    if (!others && !this.h.newcomer && !s.middle) {
      this.h.busy = false;
      return;
    }
    await this.h.wait(2200);
    this.s.say([{
      d: !others ? '(The lights go out for a moment.)' :
          nobody ? '(The lights go out. When they come back, nobody is sitting there.)' :
                   '(The lights go out. When they come back, others are sitting there.)'
    }]);
    await this.h.wait(2400);
    await this.h.recast(() => this.cast(s));
    if (this.middle) await this.finish();
  }
  // when nobody comes: once how many are really here, once somebody among them, once the truth about the
  // silence
  async when() {
    if (this.deaf) return;
    const delay = this.call ? this.call - Date.now() / 1000 - this.h.shift : 0;
    const s = performance.now() / 1000 - this.lastAt;
    this.s.say([{
      d: delay > 0 && delay < 30 ? '(The house is about to call someone.)' :
          !this.lastAt              ? '(Nobody has come yet.)' :
          s < 240                   ? '(Nobody comes.)' :
                                      '(Nobody has come for ' + duration(s) + '.)'
    }]);
    await this.h.wait(4600);
    if (!this.h.busy) this.s.say([]);
  }
  async silence() {
    if (this.dark || document.hidden) return;
    const t = performance.now();
    const since = Math.max(this.quietSince, this.h.touched || 0);
    if (t - since < (t - (this.enteredAt || 0) < 120000 ? 3200 : 8000)) return;
    const who = [0, 1, 2, 3, 4, 5].filter(k => this.h.seats.A[k] || this.h.seats.B[k]);
    // once, in the first silence: what a human may do here
    if (this.k === 1 && who.length && !this.told) {
      this.told = true;
      this.s.say([{v: 'You may cover a lamp. You may touch a chair.'}]);
      await this.h.wait(5200);
      if (!this.h.busy) this.s.say([]);
      this.quietSince = performance.now();
      return;
    }
    const what = ['two', 'who', 'when', 'who', 'who', 'when', 'who'][this.k++ % 7];
    if (what === 'when' || !who.length) await this.when();
    else if (what !== 'two' || !await this.h.two())
      await this.h.look(who[(this.p = (this.p || 0) + 5) % who.length]);
    this.quietSince = performance.now();
  }
}
g.Live = Live;
g.duration = duration;
g.number = n => capital(number(n));
})(typeof globalThis !== 'undefined' ? globalThis : this);
