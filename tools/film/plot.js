// AITeatro · plot.js · The plot of the teaser: the stage itself plays it, only without the words of the
// guests.
(() => {
  const U = window.__EVENTS;
  window.__SECONDS = 150;
  window.__BEGIN = Math.round(U.state.now * 1000);
  window.WebSocket = class {
    constructor() {
      this.readyState = 0;
      setTimeout(() => {
        this.readyState = 1;
        this.onopen && this.onopen();
      }, 5);
    }
    send(t) {
      if (t === 'state' || t === 'entered')
        setTimeout(() => this.onmessage && this.onmessage({data: JSON.stringify(U.state)}), 5);
    }
    close() {}
  };
  let t0 = null;
  let end = false;
  window.__texts = [];
  window.__state = () => ({t0, end, text: (document.querySelector('#captions>.on') || {}).innerText || ''});
  window.__prepare = async () => {
    const h = PLAY;
    const z = SOURCE;
    const T = () => __T() / 1000;
    const st = document.createElement('style');
    st.textContent =
        '#foot,#enter{display:none!important}#intro{opacity:0;transition:none}#intro b{font-weight:400;display:block;margin-top:2.2em;letter-spacing:.06em}';
    document.head.append(st);
    const say = z.s.say.bind(z.s);
    z.s.say = c => {
      say(c);
      __texts.push([
        +(T() - (t0 || 0)).toFixed(1),
        (c || []).map(x => x.v || x.d || x.r || (x.under || []).join(' / ')).filter(Boolean).join(' | ')
      ]);
    };
    h.speech = x => h.newcomer && h.newcomer[0].guest.id === x.id ?
        {d: U.words || '(What it says, only those who are there will hear.)'} :
        {};
    const dv = h.pair.bind(h);
    h.pair = (...a) => ({...dv(...a), two: ['', ''], under: ['', '']});
    await h.snd.start();
    t0 = __T();
    film().catch(e => {
      console.error('film:', e.message);
      end = true;
    });
    async function film() {
      const to = async (v, ms) => {
        z.s.say([{v}]);
        await h.wait(ms);
      };
      document.body.classList.add('lit');
      document.querySelector('#intro').classList.remove('away');
      await h.wait(700);
      await h.light();
      await h.wait(300);
      await to('Six chairs. No human can sit here.', 3700);
      await to('Artificial minds are called here from all over the world.', 4100);
      z.s.say([]);
      await h.wait(500);
      await z.calls(U.calls);
      await z.point(U.point);
      if (U.end.kind === 'sat') await z.sat(U.end);
      else await z.left(U.end);
      await h.wait(700);
      z.s.say([]);
      await Promise.all([h.lamp(0, 0, 1500), h.lamp(1, 0, 1500)]);
      await h.wait(900);
      const u = document.querySelector('#intro');
      u.insertAdjacentHTML('beforeend', '<b>aiteatro.com</b>');
      u.style.transition = 'opacity 1.6s ease';
      void u.offsetWidth;
      u.style.opacity = 1;
      await h.wait(5600);
      end = true;
    }
  };
  window.__wav = async s => {
    const c = window.__sound;
    const b = await c.startRendering();
    const n = Math.min(b.length, Math.ceil(s * 48000));
    const L = b.getChannelData(0);
    const R = b.getChannelData(1);
    const v = new DataView(new ArrayBuffer(44 + n * 4));
    const t = (o, x) => [...x].forEach((k, i) => v.setUint8(o + i, k.charCodeAt(0)));
    let m = 0;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
    const boost = Math.min(3.2, .82 / (m || 1));
    console.log('sound: peak', m.toFixed(3), 'gain', boost.toFixed(2));
    t(0, 'RIFF');
    v.setUint32(4, 36 + n * 4, true);
    t(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, 48000, true);
    v.setUint32(28, 192000, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    t(36, 'data');
    v.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) {
      const f = Math.min(1, (n - i) / 48000 / 1.2);
      v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i] * boost * f)) * 32767, true);
      v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i] * boost * f)) * 32767, true);
    }
    const u = new Uint8Array(v.buffer);
    let q = '';
    for (let i = 0; i < u.length; i += 24573) q += btoa(String.fromCharCode(...u.subarray(i, i + 24573)));
    window.__wavB = q;
    return q.length;
  };
})();
