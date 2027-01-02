// AITeatro · stand-in.mjs · A stand-in for Cloudflare, for tests in Node: the same code, its memory in a Map,
// invented minds. It never touches the real house.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
const W = new URL('../', import.meta.url).pathname;
registerHooks({
  resolve(s, c, n) {
    return s === 'cloudflare:workers' ? {
      url:
          'data:text/javascript,export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env;}}',
      shortCircuit: true
    } :
                                        n(s, c);
  },
  load(u, c, n) {
    if (u.endsWith('.bin') || u.endsWith('.wasm')) {
      const path = JSON.stringify(new URL(u).pathname);
      return {
        format: 'module',
        shortCircuit: true,
        source: `import {readFileSync} from 'node:fs';const b=readFileSync(${
            path});const a=b.buffer.slice(b.byteOffset,b.byteOffset+b.length);export default ${
            u.endsWith('.wasm') ? 'new WebAssembly.Module(a)' : 'a'};`
      };
    }
    return n(u, c);
  }
});
globalThis.WebSocketRequestResponsePair = class {};
export class Store {
  constructor(z = []) { this.m = new Map(z); }
  get(k) { return this.m.has(k) ? structuredClone(this.m.get(k)) : undefined; }
  put(k, v) { this.m.set(k, structuredClone(v)); }
  delete(k) { return this.m.delete(k); }
  * list({prefix = ''} = {}) {
    for (const [k, v] of [...this.m].sort())
      if (k.startsWith(prefix)) yield [k, structuredClone(v)];
  }
  text() { return JSON.stringify([...this.m], (k, v) => ArrayBuffer.isView(v) ? '…' : v); }
}
/* stand-ins for the minds of others: they answer with what the test has put in the queue for them */
export async function setUp(store = new Store()) {
  const {default: entrance, House} = await import('../src/index.js');
  const waiting = [];
  const ctx = {
    storage: {
      kv: store,
      wake: 0,
      async getAlarm() { return this.wake || null; },
      async setAlarm(t) { this.wake = t; },
      transactionSync: f => f()
    },
    viewers: [],
    getWebSockets(t) { return this.viewers.filter(w => w.tag === t); },
    getTags: w => [w.tag],
    setWebSocketAutoResponse() {},
    waitUntil(p) { waiting.push(p); }
  };
  const env = {
    KEY: 'test',
    ASSETS: {
      async fetch(u) {
        const p = new URL(u).pathname;
        try {
          return new Response(readFileSync(W + 'public' + p));
        } catch { return new Response('', {status: 404}); }
      }
    }
  };
  const ai = {
    queue: [],
    questions: [],
    async run(id, p) {
      this.questions.push({id, ...structuredClone(p)});
      const x = this.queue.shift();
      if (x instanceof Error) throw x;
      const t = typeof x === 'function' ? await x(p) : x;
      return {choices: [{message: {content: t ?? null}}], usage: {neurons: 10}};
    }
  };
  env.AI = ai;
  let house = new House(ctx, env);
  env.HOUSE = {idFromName: n => n, get: () => house};
  env.CAST = {idFromName: n => n, get: () => ({rouse: async () => ({have: true})})};
  const c = {waitUntil(p) { waiting.push(p); }};
  return {
    env,
    ctx,
    store,
    ai,
    get house() { return house; },
    again() {
      house = new House(ctx, env);
      return house;
    },
    go: async (p, {met = 'GET', ua = 'curl/8.7', accept = '*/*', h = {}, body, at = 'https://schism.test'} = {}) => {
      const r = await entrance.fetch(
          new Request(
              at + p,
              {method: met, headers: {'User-Agent': ua, Accept: accept, ...h}, body: body}),
          env, c);
      return [r.status, await r.text(), r];
    }
  };
}
