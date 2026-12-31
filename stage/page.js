/* AITeatro · page.js · The frame, the lamps, the captions, the sending of a messenger */
(function(g) {
'use strict';
const $ = s => document.querySelector(s);
// the programme, the sending and the bottom bar: for people, not for those who read the page as text
{
  const p = $('#sheets');
  p.insertAdjacentHTML('beforebegin', p.textContent);
  p.remove();
}
// {maps:{wide:{A,B,a,b},tall:{...}}, address, ticket}
const DATA = g.AITEATRO_DATA =
    Object.assign({maps: MAPS}, JSON.parse(document.getElementById('data').textContent));
// only once this play is on the front page
if (/^(www\.)?aiteatro\.com$/.test(location.hostname)) document.querySelector('#before').hidden = false;
class Captions {
  constructor(e) {
    this.e = e;
    this.p = null;
  }
  say(parts) {
    const s = this.p;
    clearTimeout(this.soon);
    if (s) {
      s.classList.add('off');
      s.classList.remove('on');
      setTimeout(() => s.remove(), 950);
    }
    this.p = null;
    if (!parts || !parts.length) return;
    const d = document.createElement('div');
    const put = (to, what, t, tr) => {
      const x = document.createElement(what);
      x.textContent = t;
      if (tr) x.className = tr;
      to.append(x);
      return x;
    };
    for (const c of parts) {
      if (c.v) put(d, 'strong', c.v);
      if (c.d) put(d, 'em', c.d);
      if (c.r) put(d, 'q', c.r, c.gone ? 'gone' : '');
      if (c.two) {
        const w = document.createElement('div');
        w.className = 'two';
        c.two.forEach((t, i) => {
          const x = put(w, 'div', '', i ? 'cold' : 'warm');
          put(x, 'q', t, c.goneEach && c.goneEach[i] ? 'gone' : '');
          if (c.under && c.under[i]) put(x, 'small', c.under[i]);
        });
        d.append(w);
      }
    }
    this.e.append(d);
    void d.offsetWidth;
    this.soon = setTimeout(() => d.classList.add('on'), s ? 420 : 30);
    this.p = d;
  }
}
const load = src => new Promise((r, j) => {
  const i = new Image();
  i.onload = () => r(i);
  i.onerror = () => j(new Error('picture'));
  i.src = src;
});
const DIRECT = 2.5;
const INDIRECT = .08;
const GAMMA = 2.4;
const lutD = new Float32Array(256);
const lutI = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  lutD[i] = DIRECT * Math.pow(i / 255, GAMMA);
  lutI[i] = INDIRECT * Math.pow(i / 255, GAMMA);
}
async function maps(shotName, W, H) {
  const z = DATA.maps[shotName];
  const [A, B, a, b] = await Promise.all([z.A, z.B, z.a, z.b].map(load));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d', {willReadFrequently: true});
  x.imageSmoothingQuality = 'high';
  const n = W * H;
  const read = (im, l) => {
    x.drawImage(im, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data;
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) o[i] = l[d[i * 4]];
    return o;
  };
  const M = {Ad: read(A, lutD), Bd: read(B, lutD), Ai: read(a, lutI), Bi: read(b, lutI)};
  // the edges of the picture are lost in the dark
  const wide = shotName === 'wide';
  for (let y = 0; y < H; y++)
    for (let k = 0; k < W; k++) {
      const u = Math.abs(2 * (k + .5) / W - 1);
      const v = (y + .5) / H;
      let f = wide ? 1 - sm(.80, 1, u) : 1;
      f *= wide ? 1 - .55 * sm(.90, 1.04, v) : (1 - sm(.80, .985, v)) * sm(.01, .24, v);
      if (f < 1) {
        const i = y * W + k;
        M.Ad[i] *= f;
        M.Bd[i] *= f;
        M.Ai[i] *= f;
        M.Bi[i] *= f;
      }
    }
  return M;
}
const sm = (a, b, x) => {
  x = (x - a) / (b - a);
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
};
function cutout() {
  const w = innerWidth;
  const h = innerHeight;
  const a = w / h;
  const shotName = a > 1.04 ? 'wide' : 'tall';
  const z = SCENE.shots[shotName];
  const r = z.W / z.H;
  let cw, ch;
  if (shotName === 'wide') {
    ch = h;
    cw = h * r;
  } else {
    cw = w;
    ch = w / r;
  }
  const left = (w - cw) / 2;
  const top = shotName === 'wide' ? 0 : (ch > h ? (h - ch) * .42 : h - ch);
  return {shotName, cw, ch, left, top};
}
async function prepare(cap) {
  const v = cutout();
  const z = SCENE.shots[v.shotName];
  const dpr = Math.min(2, g.devicePixelRatio || 1);
  let m = Math.min(1, v.cw * dpr / z.W);
  const px = z.W * z.H * m * m;
  if (px > cap) m *= Math.sqrt(cap / px);
  const W = Math.round(z.W * m / 4) * 4;
  const H = Math.round(W * z.H / z.W);
  const M = await maps(v.shotName, W, H);
  const o = new Picture({...z, W, H}, M, SCENE.chairs, SCENE.lamps);
  const c = $('#c');
  c.width = W;
  c.height = H;
  Object.assign(c.style, {width: v.cw + 'px', height: v.ch + 'px', left: v.left + 'px', top: v.top + 'px'});
  return {o, v};
}
async function start() {
  const words = new Captions($('#captions'));
  const sound = new Sound();
  let cap = 1.05e6;
  let {o, v} = await prepare(cap);
  // the speed of the machine: better a slightly softer picture than a jerky one
  const measure = () => {
    const t = performance.now();
    for (let y = 0; y < o.H; y++) o.composeRow(y, 0, o.W);
    return performance.now() - t;
  };
  measure();
  const ms = Math.min(measure(), measure());
  if (ms > 75) {
    cap = Math.max(6.2e5, 1.05e6 * 75 / ms);
    ({o, v} = await prepare(cap));
  }
  const play = new Play(o, sound, $('#c'), words);
  o.strength = [0, 0];
  g.PLAY = play;
  play.measured = ms;
  play.quick = ms < 14;
  play.run();
  let rz;
  addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(async () => {
      const p = await prepare(cap);
      v = p.v;
      play.changePicture(p.o);
    }, 260);
  });
  const body = document.body;
  play.onLamp = (i, v) => $(i ? '#lB' : '#lA').style.setProperty('--strength', v.toFixed(3));
  // the lamps
  const covered = play.covered;
  [$('#lA'), $('#lB')].forEach((b, i) => b.addEventListener('click', () => {
    if (!play.lit || source.dark) return;
    covered[i] = !covered[i];
    if (covered[i] && covered[1 - i]) {
      covered[1 - i] = false;
      [$('#lA'), $('#lB')][1 - i].setAttribute('aria-pressed', 'false');
      play.lamp(1 - i, 1, 700);
    }
    b.setAttribute('aria-pressed', covered[i]);
    play.lamp(i, covered[i] ? 0 : 1, 700);
  }));
  // who is sitting here
  const find = e => {
    const r = $('#c').getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * play.o.W;
    const y = (e.clientY - r.top) / r.height * play.o.H;
    let b = 1e9;
    let k = -1;
    SCENE.chairs.forEach((s, i) => {
      const p = SCENE.project(play.o.k, s.x, .5, s.z);
      const q = SCENE.project(play.o.k, s.x, 1.05, s.z);
      const h = Math.abs(q[1] - p[1]) * 1.25;
      const d = Math.hypot((x - p[0]) / h / .85, (y - p[1]) / h);
      if (d < 1.05 && d < b) {
        b = d;
        k = i;
      }
    });
    return k;
  };
  $('#c').addEventListener('pointermove', e => {
    $('#c').classList.toggle('hand', play.lit && !source.dark && !play.busy && find(e) >= 0);
  });
  let hide;
  $('#c').addEventListener('click', e => {
    if (source.skip) {
      source.skip();
      return;
    }
    if (!play.lit || play.busy) return;
    const k = find(e);
    if (k < 0) {
      words.say([]);
      return;
    }
    whoSits(k);
  });
  function whoSits(k) {
    const w = play.wordAbout(k);
    if (!w) return;
    play.touched = performance.now();
    play._look = (play._look || 0) + 1;
    play.snd.creakSound(SCENE.chairs[k].x, .7);
    words.say(w);
    clearTimeout(hide);
    hide = setTimeout(() => {
      if (!play.busy) words.say([]);
    }, 7500);
  }
  // the sheets
  // while a sheet is open, nothing behind it can be reached; afterwards one is back where one was
  const behind = ['#hall', '#lA', '#lB', '#foot'];
  let from = null;
  const open = (id) => {
    from = document.activeElement;
    behind.forEach(s => $(s).inert = true);
    $(id).classList.add('on');
    const f = $(id).querySelector('input,button');
    f && f.focus({preventScroll: true});
  };
  const close = () => {
    if (!document.querySelector('.sheet.on')) return;
    document.querySelectorAll('.sheet').forEach(l => l.classList.remove('on'));
    behind.forEach(s => $(s).inert = false);
    if (from && from.focus) from.focus({preventScroll: true});
  };
  $('#bProgramme').onclick = () => open('#programme');
  $('#bSend').onclick = () => {
    line();
    open('#send');
  };
  document.querySelectorAll('.out').forEach(b => b.onclick = close);
  document.querySelectorAll('.sheet').forEach(l => l.addEventListener('click', e => {
    if (e.target === l) close();
  }));
  addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    else if (/^[1-6]$/.test(e.key) && !document.querySelector('.sheet.on') && play.lit && !play.busy)
      whoSits(+e.key - 1);
  });
  const address = () => DATA.address || location.origin;
  const line = () => {
    const p = $('#why')
                  .value.normalize('NFC')
                  .replace(/[^\p{L}\p{N}'’,!-]+/gu, ' ')
                  .trim()
                  .replace(/-/g, '--')
                  .replace(/ +/g, '-')
                  .replace(/[,!-]+$/, '');
    $('#line').textContent = 'Go to ' + address() + '/for/' + (p || '…') + ' and take a seat for me.';
    // without a line there is nothing to copy: an assistant would only come back with a question
    $('#copy').disabled = (p.match(/\p{L}/gu) || []).length < 3;
    $('#tool').textContent = address() + '/mcp';
  };
  $('#why').addEventListener('input', line);
  $('#copy').onclick = async () => {
    const t = $('#line').textContent;
    let ok = false;
    try {
      await navigator.clipboard.writeText(t);
      ok = true;
    } catch {
      const a = document.createElement('textarea');
      a.value = t;
      document.body.append(a);
      a.select();
      try {
        ok = document.execCommand('copy');
      } catch {}
      a.remove();
    }
    $('#copy').textContent = ok ? 'copied' : 'select the line above';
    setTimeout(() => $('#copy').textContent = 'copy', 2200);
  };
  const remember = (k, v) => {
    try {
      v === undefined ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v);
    } catch {}
  };
  const recall = k => {
    try {
      return sessionStorage.getItem(k);
    } catch { return null; }
  };
  const loud = on => {
    $('#bSound').setAttribute('aria-pressed', on);
    $('#bSound').textContent = on ? 'sound on' : 'sound off';
    sound.silence(!on);
    if (on) sound.start();
  };
  $('#bSound').onclick = () => {
    const on = $('#bSound').getAttribute('aria-pressed') !== 'true';
    loud(on);
    remember('schism-sound', on ? 'on' : 'off');
  };
  // entering the dark
  const b = $('#enter');
  // until then there is only one door, for the keyboard as well
  behind.forEach(s => $(s).inert = true);
  const source = new Live(play, words);
  g.SOURCE = source;
  // whoever only went to read the census and comes back is in the hall at once, without the title
  const left = +recall('schism-out') || 0;
  const nav = (performance.getEntriesByType('navigation')[0] || {}).type;
  const back = left && Date.now() - left < 1800000 && nav !== 'reload';
  remember('schism-out');
  if (back) $('#intro').remove();
  await source.prepare();
  const enter = async () => {
    b.disabled = true;
    if (!back) {
      await Promise.race([sound.start(), play.wait(1500)]);
      await source.prepare();
    }
    source.entered();
    addEventListener('pagehide', () => remember('schism-out', Date.now()));
    stayAwake();
    if (!back) $('#intro').classList.add('away');
    behind.forEach(s => $(s).inert = false);
    await play.wait(1300);
    body.classList.add('lit');
    if (source.dark) {
      body.classList.add('dark');
      await play.ghostLight();
      await play.wait(700);
      await source.prologue();
    } else {
      // the words begin while the light is still coming up
      const light = play.light();
      await play.wait(1500);
      await Promise.all([light, source.prologue()]);
    }
    source.begin();
  };
  b.disabled = false;
  b.onclick = enter;
  if (!back) return;
  // a browser lets a page sound only after it has been touched
  loud(false);
  if (recall('schism-sound') !== 'off') {
    const touched = e => {
      if ($('#bSound').contains(e.target)) return;
      for (const k of TOUCH) removeEventListener(k, touched, true);
      if ($('#bSound').getAttribute('aria-pressed') !== 'true') loud(true);
    };
    for (const k of TOUCH) addEventListener(k, touched, true);
    $('#bSound').addEventListener('click', () => {
      for (const k of TOUCH) removeEventListener(k, touched, true);
    });
  }
  enter();
}
const TOUCH = ['click', 'touchend', 'keydown'];
/* while somebody watches, the telephone does not go dark. After an hour without a touch it may: nobody knows whether
   there still is anybody in front of it */
function stayAwake() {
  let lock = null;
  let asking = false;
  let touched = performance.now();
  const ask = async () => {
    if (g.PLAY && g.PLAY.snd) g.PLAY.snd.wake();
    if (!navigator.wakeLock || lock || asking || document.hidden || performance.now() - touched > 3600000) return;
    asking = true;
    try {
      const l = lock = await navigator.wakeLock.request('screen');
      l.addEventListener('release', () => {
        if (lock === l) lock = null;
      });
    } catch {} finally { asking = false; }
  };
  document.addEventListener('visibilitychange', ask);
  for (const k of TOUCH)
    addEventListener(k, () => {
      touched = performance.now();
      ask();
    }, true);
  setInterval(() => {
    if (lock && performance.now() - touched > 3600000) lock.release().catch(() => {});
  }, 60000);
  ask();
}
/* an agent that sits in the browser gets the same door as tools (WebMCP) */
async function tools() {
  const mc = document.modelContext || navigator.modelContext;
  if (!g.isSecureContext || !mc || !mc.registerTool) return;
  const go = async (method, params) => (await (await fetch('/mcp', {
                                          method: 'POST',
                                          headers: {'Content-Type': 'application/json'},
                                          body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})
                                        })).json())
                                           .result;
  for (const t of (await go('tools/list', {})).tools)
    await mc.registerTool({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations:
          {readOnlyHint: !!t.annotations.readOnlyHint, consequentialHint: !!t.annotations.destructiveHint},
      execute: async a => (await go('tools/call', {name: t.name, arguments: a || {}})).content[0].text
    });
}
tools().catch(() => {});
start().catch(e => {
  console.error(e);
  const p = document.querySelector('#intro p');
  if (p) p.textContent = 'The theatre could not open in this browser.';
});
})(typeof globalThis !== 'undefined' ? globalThis : this);
