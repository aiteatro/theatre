// AITeatro · time.js · Virtual time for the film: the stage runs exactly frame by frame, however slow the
// computer is.
(() => {
  let T = 0;
  const timers = new Map();
  const frames = new Map();
  let id = 1;
  const ZERO = Date.now();
  const perf = performance;
  Object.defineProperty(perf, 'now', {value: () => T});
  Date.now = () => Math.round((window.__BEGIN || ZERO) + T);
  window.setTimeout = (f, ms = 0, ...a) => {
    const i = id++;
    timers.set(i, {t: T + Math.max(0, ms || 0), f, a, i});
    return i;
  };
  window.clearTimeout = i => timers.delete(i);
  window.setInterval = (f, ms, ...a) => {
    const i = id++;
    timers.set(i, {t: T + ms, f, a, i, repeats: ms});
    return i;
  };
  window.clearInterval = window.clearTimeout;
  window.requestAnimationFrame = f => {
    const i = id++;
    frames.set(i, f);
    return i;
  };
  window.cancelAnimationFrame = i => frames.delete(i);
  const channel = new MessageChannel();
  const queue = [];
  channel.port1.onmessage = () => queue.shift()();
  const tick = () => new Promise(r => {
    queue.push(r);
    channel.port2.postMessage(0);
  });
  const AC = OfflineAudioContext;
  window.__sound = null;
  window.AudioContext = function() {
    const c = new AC(2, 48000 * (window.__SECONDS || 120), 48000);
    Object.defineProperty(c, 'currentTime', {get: () => T / 1000});
    c.resume = async () => {};
    window.__sound = c;
    return c;
  };
  const seen = new Map();
  window.__step = async dt => {
    const target = T + dt;
    for (;;) {
      let n = null;
      for (const c of timers.values())
        if (c.t <= target && (!n || c.t < n.t || (c.t === n.t && c.i < n.i))) n = c;
      if (!n) break;
      T = Math.max(T, n.t);
      if (n.repeats) {
        n.t += n.repeats;
      } else timers.delete(n.i);
      try {
        n.f(...n.a);
      } catch (e) { console.error(e); }
      await tick();
    }
    T = target;
    const z = [...frames.values()];
    frames.clear();
    for (const f of z) f(T);
    await tick();
    await tick();
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) {
        seen.set(a, T - dt);
        a.pause();
      }
      const t = T - seen.get(a);
      const k = a.effect.getComputedTiming().endTime;
      if (t >= k && k < 1e7) {
        a.finish();
        seen.delete(a);
      } else a.currentTime = t;
    }
    return T;
  };
  window.__T = () => T;
})();
