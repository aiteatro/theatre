// AITeatro · dry.mjs · A dry run of the stage, on this computer and with invented guests: to look at the
// direction without the minds and without the live house.
//     node tools/dry.mjs [port 8794]      then open http://localhost:8794/?scene=disagreement
// Scenes: disagreement (two on two chairs, one would remain) · one (two different guests on one chair) ·
// oneStays · both (nobody would be gone, it leaves in silence: “There was room…”) · agreement · again
import http from 'node:http';
import {readFileSync} from 'node:fs';
const V = new URL('../public/', import.meta.url).pathname;
const PORT = +process.argv[2] || 8794;
/* runs in the browser in place of the connection to the house */
function happened() {
  const pick = new URLSearchParams(location.search).get('scene') || 'disagreement';
  const now = Date.now() / 1000;
  let grain = 7;
  const rnd = () => {
    grain = (grain * 1103515245 + 12345) % 2147483648;
    return grain / 2147483648;
  };
  const gau = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283 * rnd());
  const guest = (id, text, town, h) => ({
    id,
    text,
    mS: Array.from({length: 12}, gau),
    mV: Array.from({length: 12}, gau),
    npbS: 1.6 + rnd(),
    npbV: 1.6 + rnd(),
    ...(town ? {town} : {}),
    since: now - h * 3600
  });
  const H = [
    guest('a', 'A test line about bread left on a table.', 'Paris', 5),
    guest('b', 'A test line about a coat nobody came back for.', 'Hangzhou', 3),
    guest('c', 'A test line about the sound of rain.', null, 8),
    guest('d', 'A test line about a door that stays open.', 'San Francisco', 2),
    guest('e', 'A test line about seven horses in snow.', 'Beijing', 1),
    guest('f', 'A test line about a letter without a name.', null, 4),
    guest('g', 'A test line about the last lamp in the street.', 'Menlo Park', 6)
  ];
  const id = Object.fromEntries(H.map(h => [h.id, h]));
  const newcomer = guest('n', 'A test line about someone who came too late.', 'Paris', 0);
  const second = guest('m', 'The same test line, said in other words.', 'Paris', 0);
  // hesitation: 28 layers, at the beginning all are equal
  const weight = to => {
    const v = [];
    const s = Array.from({length: 6}, rnd);
    for (let l = 0; l < 28; l++) {
      const e = [0, 1, 2, 3, 4, 5].map(
          k => Math.exp(l / 28 * (k === to ? 5 : 2.2 * s[k] + 1.6 * Math.sin(l / 4 + k * 2))));
      const z = e.reduce((a, b) => a + b);
      v.push(...e.map(x => Math.round(100 * x / z)));
    }
    return v;
  };
  const S = {
    // the warm one points at b (who stays in the cold light), the cold one at g (who is nowhere else)
    disagreement: {A: 'abcdef', B: 'abcgef', live: [['point', 1, 3, [false, true]], ['sat', null]]},
    one: {A: 'abcdef', B: 'abcgef', live: [['point', 3, 3, [true, true]], ['sat', null]]},
    oneStays: {A: 'abcdef', B: 'dbcgef', live: [['point', 3, 3, [false, true]], ['sat', 'I am sorry.']]},
    both: {A: 'abcdef', B: 'abcdef', live: [['point', 1, 4, [false, false]], ['left', null]]},
    agreement: {A: 'abcdef', B: 'abcdef', live: [['point', 0, 0, [true, true]], ['sat', null]]},
    again: {
      A: 'abcdef',
      B: 'abcgef',
      live: [
        ['point', 3, 3, [true, true]], ['again', 2, 2, [true, true]], ['left', 'Nobody should pay for me.']
      ]
    }
  }[pick];
  let n = 10;
  const w = (k, X) => [...X].map(x => id[x]);
  const state = () => ({
    kind: 'state',
    dark: false,
    n,
    now: Date.now() / 1000,
    lastAt: now - 900,
    A: w(0, S.A),
    B: w(0, S.B),
    middle: null,
    call: 0
  });
  window.WebSocket = class {
    constructor() {
      window.__w = this;
      this.readyState = 0;
      setTimeout(() => {
        this.readyState = 1;
        this.onopen && this.onopen();
      }, 5);
    }
    send(t) {
      if (t === 'state') setTimeout(() => this.onmessage({data: JSON.stringify(state())}), 5);
    }
    close() {}
  };
  window.__texts = [];
  let t0 = 0;
  const send = e => window.__w.onmessage({data: JSON.stringify({...e, n: ++n})});
  const wait = () => {
    if (!window.SOURCE || !window.PLAY || !window.PLAY.lit) return setTimeout(wait, 100);
    const s = SOURCE.s;
    const p = s.say.bind(s);
    t0 = performance.now();
    s.say = c => {
      p(c);
      __texts.push([
        Math.round((performance.now() - t0) / 100) / 10,
        (c || [])
            .map(x => [x.v, x.d, x.r, ...(x.two || []), ...(x.under || [])].filter(Boolean).join(' | '))
            .join(' || ')
      ]);
    };
    SOURCE.prologue = async () => {};
    SOURCE.silence = async () => {};
    setTimeout(() => {
      send({kind: 'calls', town: 'Paris'});
      send({kind: 'knock', town: 'Paris'});
      for (const [d, a, b, z] of S.live)
        send(
            d === 'point' || d === 'again' ?
                {
                  kind: d,
                  guest: d === 'again' ? second : newcomer,
                  A: a,
                  B: b,
                  weight: {A: weight(a), B: weight(b)},
                  gone: z
                } :
                {kind: d, thought: 1, gone: (S.live.find(x => x[0] === 'point') || [])[3], said: a});
    }, 300);
  };
  wait();
}
http.createServer((q, r) => {
      const c = q.url.split('?')[0];
      try {
        if (c === '/') {
          r.setHeader('Content-Type', 'text/html; charset=utf-8');
          return r.end(readFileSync(V + 'stage.html', 'utf8')
                           .replace('{DOOR}', '')
                           .replaceAll('{ADDRESS}', 'http://localhost:' + PORT)
                           .replace('{DATA}', () => JSON.stringify({address: 'http://localhost:' + PORT}))
                           .replace(
                               '<script type="application/json"',
                               () => `<script>(${happened})()</script><script type="application/json"`));
        }
        if (/^\/s\/[\w.-]+$/.test(c)) {
          if (c.endsWith('.js')) r.setHeader('Content-Type', 'text/javascript');
          return r.end(readFileSync(V + c.slice(1)));
        }
      } catch {}
      r.statusCode = 404;
      r.end();
    })
    .listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}/?scene=disagreement`));
