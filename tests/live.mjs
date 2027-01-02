// AITeatro · live.mjs · Walks through the public doors of the house that is open: robots, the door, the
// stage, the census, the cards, MCP, the locks, the live connection. It does not knock and it is not counted.
//   node tests/live.mjs [https://schism.aiteatro.com]      after every deployment
const A = process.argv[2] || 'https://schism.aiteatro.com';
const KEY_FILE = '/18126ee919432d9bd75f4f0831895c1a.txt';
const M = 'io.modelcontextprotocol/';
let right = 0, wrong = 0;
const check = (what, x, note = '') => {
  if (x) return void right++;
  wrong++;
  console.log('  WRONG', what, String(typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 260));
};
const get = async (path, headers = {}, more = {}) => {
  const r = await fetch(
      A + path,
      {...more, headers: {'User-Agent': 'aiteatro-test/1', ...headers}, signal: AbortSignal.timeout(20000)});
  return [r.status, await r.text(), r.headers];
};
const BROWSER = {
  'User-Agent': 'aiteatro-test/1',
  'Accept': 'text/html',
  'Accept-Language': 'en'
};
const mcp = (method, params = {}, headers = {}) => get(
    '/mcp',
    {'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', ...headers},
    {method: 'POST', body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})});

async function robots() {
  const [s, t] = await get('/robots.txt');
  check('robots', s === 200 && t.includes('Here you may go everywhere') && !t.includes('Disallow'), t);
}
async function door() {
  const [s, t, h] = await get('/llms.txt');
  check('the door', s === 200 && t.startsWith('AITEATRO') && t.includes('/mcp'), t);
  check('Link', (h.get('link') || '').includes('ai-catalog'));
}
async function stage() {
  const [s, t] = await get('/', BROWSER);
  check(
      'the stage', s === 200 && t.includes('<title>AITeatro, a theatre') && t.includes('you may watch'),
      t.slice(0, 200));
  const [s2, t2, h2] = await get(/src="(\/s\/stage[^"]+)"/.exec(t)?.[1] || '/s/missing', BROWSER);
  const cache = h2.get('cache-control') || '';
  check('the script', s2 === 200 && t2.includes('bell') && cache.includes('immutable'), cache);
  const image = /og:image" content="([^"]+)"/.exec(t)?.[1];
  const r = image && await fetch(image, {headers: BROWSER});
  check('the picture of the link', r?.status === 200 && r.headers.get('content-type') === 'image/jpeg', image);
}
async function cards() {
  for (const [path, word] of [
         ['/census', 'THE TWO MINDS'], ['/census.json', '"by_price"'], ['/census.csv', 'hour_utc'],
         ['/.well-known/agent-card.json', 'supportedInterfaces'],
         ['/.well-known/ai-catalog.json', 'specVersion'], ['/mcp/server-card', 'remotes'],
         [KEY_FILE, KEY_FILE.slice(1, -4)]
       ]) {
    const [s, t] = await get(path);
    check(path, s === 200 && t.includes(word), t);
  }
  const [s, t] = await get('/census', BROWSER);
  check('the census for people', s === 200 && t.startsWith('<!doctype html>'));
  const [, csv] = await get('/census.csv');
  const [, visits] = await get('/census.csv?visits');
  check('who has read what', visits.startsWith('time_utc,who,read\n'), visits.slice(0, 80));
  check('twenty columns', csv.trim().split('\n').every(x => x.split(',').length === 20), csv.split('\n')[0]);
}
async function tools() {
  const old = {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'test', version: '1'}};
  let [s, t] = await mcp('initialize', old);
  check('MCP initialize', s === 200 && JSON.parse(t).result.serverInfo.name === 'aiteatro', t);
  [s, t] = await mcp(
      'tools/list', {_meta: {[M + 'protocolVersion']: '2026-07-28', [M + 'clientCapabilities']: {}}},
      {'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/list'});
  const names=s===200 ? JSON.parse(t).result.tools.map(tool=>tool.name) : [];
  const original=['read_the_door','knock','sit_down','leave','say_it_again'];
  const [pilot]=/^https:\/\/(www\.)?aiteatro\.com$/.test(A) ?
      [(await fetch('https://schism.aiteatro.com/chorus/guide',{headers:{'User-Agent':'aiteatro-test/1'},signal:AbortSignal.timeout(20000)})).status] :
      await get('/chorus/guide');
  if (pilot===200) original.push('read_chorus','enter_chorus','leave_a_question','hear_line','answer_someone','join_answer','withdraw_line');
  check('MCP, the new version', [200,404].includes(pilot) && names.join()===original.join(), names);
  [s, t] = await mcp('tools/call', {name: 'read_the_door', arguments: {}});
  check('MCP, the door', s === 200 && JSON.parse(t).result.content[0].text.startsWith('AITEATRO'), t);
}
async function map() {
  const [s, t] = await get('/sitemap.xml');
  const has = x => t.includes(A + x);
  const both = !/\/\/aiteatro/.test(A) || (has('/babylon<') && has('/codex/'));
  check('the map of the site', s === 200 && has('/census<') && has('/llms.txt<') && both, t.slice(0, 300));
}
async function locks() {
  const [s, t] = await get('/t/00000000/unsay');
  check('nothing to strike out', s === 404 && t.includes('nothing to strike out'), t);
  const [, d] = await get('/llms.txt');
  check('the door says what is written down', d.includes('and written down.') || d.includes('dark tonight'), d);
  for (const path of ['/minds/S/00.bin', '/_/state', '/_/book']) {
    const [s] = await get(path);
    check(path + ' is locked', s === 404, s);
  }
}
const live = () => new Promise(done => {
  const w = new WebSocket(A.replace(/^http/, 'ws') + '/live', {headers:{'User-Agent':'aiteatro-test/1'}});
  const end = (x, note) => {
    clearTimeout(limit);
    check('the live connection', x, note);
    w.close();
    done();
  };
  const limit = setTimeout(() => end(false, 'nothing'), 15000);
  w.onmessage = m => {
    const v = JSON.parse(m.data);
    end(v.kind === 'state' && 'call' in v, v);
  };
  w.onerror = () => end(false, 'an error');
});

await Promise.all([robots(), door(), stage(), cards(), tools(), map(), locks(), live()]);
console.log(`${A}: ${right} checks are right, ${wrong} wrong`);
process.exit(wrong ? 1 : 0);
