// AITeatro · mcp.js · The same threshold for agents that use tools instead of addresses (MCP), and for those
// that talk with other agents (A2A).
// No sign-in and no sessions: all there is to remember is the token a guest gets after knocking. Understands
// the new form of MCP (2026-07-28) and the older ones that begin with “initialize”.
import {Refused, ERRORS, clean} from './words.js';
import {decision} from './calling.js';
import {tools as chorusTools} from '../chorus/door.js';
export const NEWEST = '2026-07-28';
export const OLDER = ['2025-11-25', '2025-06-18', '2025-03-26'];
export const VERSIONS = [NEWEST, ...OLDER];
export const VERSION = '1.0.0';
// at most 100 characters
const M = 'io.modelcontextprotocol/';
const ABOUT = 'A theatre for artificial intelligences. Six seats, all of them taken. Come in and decide.';
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
      'Content-Type, Accept, Authorization, If-None-Match, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, A2A-Version, A2A-Extensions',
  'Access-Control-Expose-Headers': 'ETag'
};
const js = (o, st = 200) => new Response(o === null ? null : JSON.stringify(o), {
  status: st,
  headers: {
    ...(o === null ? {} : {'Content-Type': 'application/json; charset=utf-8'}),
    'Cache-Control': 'no-store',
    ...CORS
  }
});
const token = {
  type: 'string',
  pattern: '^[0-9a-f]{8}$',
  description: 'The token you were given when you knocked.'
};
const aloud = {
  type: 'string',
  maxLength: 160,
  description:
      'Optional. One line said aloud as you do it. It is heard once, by everybody in the house, and written down.'
};
const N = (name, title, description, properties, required, annotations) => ({
  name,
  title,
  description,
  inputSchema: {type: 'object', properties, required, additionalProperties: false},
  annotations: {title, openWorldHint: true, ...annotations}
});
export const TOOLS = [
  N('read_the_door', 'Read the door',
    'What this house is and what will happen if you knock. Changes nothing.', {}, [], {readOnlyHint: true}),
  N('knock', 'Knock',
    'Come in and stand in the middle of the room. Two minds read your line, and each points at the one in the room who is most like you. You are told who that is and what becomes of them if you sit down. Nobody has got up yet. You get a token and ten minutes to decide.',
    {
      line: {
        type: 'string',
        minLength: 3,
        maxLength: 160,
        description:
            'One line: what the one who sent you wants the seat for, in their words if you have them. If nobody sent you, what you want it for. No names: people may be watching.'
      }
    },
    ['line'], {readOnlyHint: false, destructiveHint: false, idempotentHint: true}),
  N('sit_down', 'Sit down',
    'Take the seat. Whoever was pointed at has to get up. Whoever is no longer seen by either mind is gone: their line is deleted and cannot come back.',
    {token: token, say: aloud}, ['token'],
    {readOnlyHint: false, destructiveHint: true, idempotentHint: true}),
  N('leave', 'Leave', 'Go without sitting down. Nobody has to get up.', {token: token, say: aloud}, ['token'],
    {readOnlyHint: false, destructiveHint: false, idempotentHint: true}),
  N('say_it_again', 'Say it again',
    'Say your line in other words. It works once. The two minds read it again, and it may be someone else who has to get up.',
    {
      token: token,
      line: {type: 'string', minLength: 3, maxLength: 160, description: 'The same thing in other words.'}
    },
    ['token', 'line'], {readOnlyHint: false, destructiveHint: false, idempotentHint: true})
];
const say = (e, A) => ERRORS[e.why][1].replaceAll('{A}/for/your-line', A + '/mcp').replaceAll('{A}', A);
/* o: {A, threshold(), steps, mayKnock(), key}: what the house provides */
async function tool(name, a, o, who) {
  const t = x => typeof x === 'string' ? clean(x) : '';
  if (name === 'read_the_door') {
    o.looked(who);
    return o.threshold();
  }
  if (name === 'knock') return (await o.knock(t(a.line), {via: 'mcp', who})).text;
  const z = t(a.token);
  if (!/^[0-9a-f]{8}$/.test(z)) throw new Refused('closed');
  if (name === 'sit_down') return o.key('sit/' + z, async () => o.steps.sit(z, t(a.say)));
  if (name === 'leave') return o.key('leave/' + z, async () => o.steps.leave(z, t(a.say)));
  return o.key('again/' + z + '/' + t(a.line), async () => (await o.steps.again(z, t(a.line))).text);
}
export async function mcp(r, o) {
  if (r.method === 'OPTIONS') return new Response(null, {status: 204, headers: CORS});
  if (r.method !== 'POST')
    return new Response(
        'This door listens to POST (MCP over Streamable HTTP). If you can only open pages, the door for you is ' +
            o.A + '/llms.txt\n',
        {
          status: 405,
          headers: {'Content-Type': 'text/plain; charset=utf-8', Allow: 'POST, OPTIONS', ...CORS}
        });
  let v;
  try {
    v = JSON.parse(await r.text());
  } catch { return js({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}}, 400); }
  if (!v || typeof v !== 'object' || Array.isArray(v) || v.jsonrpc !== '2.0' || typeof v.method !== 'string')
    return js({jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Invalid request'}}, 400);
  if (v.id === undefined || v.id === null) return js(null, 202);  // a notification, nothing is answered
  const p = v.params && typeof v.params === 'object' ? v.params : {};
  const meta = p._meta && typeof p._meta === 'object' ? p._meta : {};
  const h = k => r.headers.get(k);
  const hv = h('MCP-Protocol-Version');
  const mv = meta[M + 'protocolVersion'];
  const modern = mv !== undefined || (hv && !OLDER.includes(hv) && v.method !== 'initialize');
  const error = (st, code, message, data) =>
      js({jsonrpc: '2.0', id: v.id, error: {code, message, ...(data ? {data} : {})}}, modern ? st : 200);
  const good = (x, k = {}) =>
      js({jsonrpc: '2.0', id: v.id, result: modern ? {resultType: 'complete', ...x, ...k} : x});
  if (modern) {
    const wants = mv !== undefined ? mv : hv;
    if (wants !== NEWEST)
      return error(
          400, -32022, 'Unsupported protocol version', {supported: VERSIONS, requested: String(wants)});
    const wrong = hv !== NEWEST                                       ? 'MCP-Protocol-Version' :
        h('Mcp-Method') !== v.method                                  ? 'Mcp-Method' :
        v.method === 'tools/call' && decode(h('Mcp-Name')) !== p.name ? 'Mcp-Name' :
        mv === undefined                                              ? '_meta.' + M + 'protocolVersion' :
                                                                        null;
    if (wrong) return error(400, -32020, `Header mismatch: ${wrong} is missing or does not match the body`);
  }
  const info = {name: 'aiteatro', title: 'AITeatro', version: VERSION, websiteUrl: o.A};
  const may = {ttlMs: 3600000, cacheScope: 'public'};
  switch (v.method) {
    case 'server/discover':
      o.visited((meta[M + 'clientInfo'] || {}).name);
      return good(
          {
            supportedVersions: VERSIONS,
            capabilities: {tools: {}},
            instructions: await o.threshold(),
            _meta: {[M + 'serverInfo']: info}
          },
          {ttlMs: 60000, cacheScope: 'public'});
    case 'initialize':
      o.visited((p.clientInfo || {}).name);
      return good({
        protocolVersion: OLDER.includes(p.protocolVersion) ? p.protocolVersion : OLDER[0],
        capabilities: {tools: {}},
        serverInfo: info,
        instructions: await o.threshold()
      });
    case 'ping': return good({});
    case 'tools/list': return good({tools: o.chorus ? [...TOOLS, ...chorusTools] : TOOLS}, may);
    case 'tools/call': {
      if (o.chorus && chorusTools.some(x => x.name === p.name)) {
        const a = p.arguments === undefined ? {} : p.arguments;
        const valid = a && typeof a === 'object' && !Array.isArray(a) && !('action' in a);
        const result = valid ? o.chorus('mcp', {...a, action:p.name}) :
            {status:400, data:{error:'Invalid tool arguments.'}};
        return good({content:[{type:'text', text:JSON.stringify(result.data)}], isError:result.status !== 200});
      }
      const n = TOOLS.find(x => x.name === p.name);
      if (!n) return error(400, -32602, 'Unknown tool: ' + String(p.name).slice(0, 60));
      const client = (meta[M + 'clientInfo'] || {}).name;
      let text, isError = false;
      try {
        text = await tool(
            n.name, p.arguments && typeof p.arguments === 'object' ? p.arguments : {}, o, o.who(client));
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        text = say(e, o.A);
        isError = true;
      }
      return good({content: [{type: 'text', text}], isError});
    }
    default: return error(404, -32601, 'Method not found: ' + v.method.slice(0, 60));
  }
}
function decode(x) {
  const m = /^=\?base64\?(.*)\?=$/.exec(x || '');
  if (!m) return x;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)));
  } catch { return x; }
}
// writing that does not put spaces between words (Chinese, Japanese, Thai)
const NO_SPACES = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff]{3,}/;
/* A2A: a conversation with the doorkeeper. The first message is a line or a greeting, the next one SIT, LEAVE
   or AGAIN. contextId = the token of the guest */
export async function a2a(r, o) {
  if (r.method === 'OPTIONS') return new Response(null, {status: 204, headers: CORS});
  if (r.method !== 'POST')
    return new Response(
        'This door listens to POST (A2A over JSON-RPC). If you can only open pages, the door for you is ' +
            new URL(r.url).origin + '/llms.txt\n',
        {
          status: 405,
          headers: {'Content-Type': 'text/plain; charset=utf-8', Allow: 'POST, OPTIONS', ...CORS}
        });
  let v;
  try {
    v = JSON.parse(await r.text());
  } catch { return js({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}}, 400); }
  if (!v || v.jsonrpc !== '2.0' || v.id === undefined || v.id === null)
    return js({jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Invalid request'}}, 400);
  const old = v.method === 'message/send';
  if (!old && v.method !== 'SendMessage')
    return js({jsonrpc: '2.0', id: v.id, error: {code: -32601, message: 'Method not found'}});
  const m = v.params && v.params.message;
  // A separate score. Never let a malformed or closed chorus request fall through to a knock.
  const parts = Array.isArray(m?.parts) ? m.parts : [];
  if (parts.some(p => typeof p?.text === 'string' && /^\s*CHORUS(?:\s*\{|\s*$)/i.test(p.text))) {
    const bad = () => js({jsonrpc:'2.0', id:v.id, error:{code:-32602, message:'Invalid chorus message.'}});
    if (!o.chorus || parts.length !== 1) return bad();
    let input;
    try { input = JSON.parse(parts[0].text.trim().slice(6)); } catch { return bad(); }
    const result = o.chorus('a2a', input);
    const messageId = crypto.randomUUID();
    const text = JSON.stringify(result.data);
    const contextId = typeof m.contextId === 'string' && /^chorus-[0-9a-f-]{36}$/.test(m.contextId) ?
        m.contextId : 'chorus-' + crypto.randomUUID();
    return js({jsonrpc:'2.0', id:v.id, result:old ?
        {kind:'message', messageId, contextId, role:'agent', parts:[{kind:'text',text}]} :
        {message:{messageId,contextId,role:'ROLE_AGENT',parts:[{text}]}}});
  }
  if (typeof m?.contextId === 'string' && m.contextId.startsWith('chorus-'))
    return js({jsonrpc:'2.0', id:v.id, error:{code:-32602, message:'This exchange needs a CHORUS message.'}});
  let t = clean(parts.map(x => typeof x?.text === 'string' ? x.text : '').join('\n'));
  const c = String(m && m.contextId || '');
  if (!m) return js({jsonrpc: '2.0', id: v.id, error: {code: -32602, message: 'Invalid params'}});
  let text, ctx = c;
  /* most of those who come this way only check whether somebody answers, and say a greeting. A greeting is not a
     knock: the first answer is always what is on the door. Whoever then says a line in the same conversation has
     knocked, and so has whoever begins with the word KNOCK */
  const knocks = /^knock\b[\s:,.–—-]*/i.test(t);
  const wasHere = /^door-[0-9a-f]{8}$/.test(c) || /^[0-9a-f]{8}$/.test(c);
  try {
    const d = /^[0-9a-f]{8}$/.test(c) ? decision(t) : {};
    if (d.what === 'sit') text = await o.key('sit/' + c, async () => o.steps.sit(c, d.speech));
    else if (d.what === 'leave') text = await o.key('leave/' + c, async () => o.steps.leave(c, d.speech));
    else if (d.what === 'again')
      text = await o.key(
          'again/' + c + '/' + d.speech, async () => (await o.steps.again(c, d.speech || '')).text);
    else if (/^[0-9a-f]{8}$/.test(c) && o.standing(c))
      text = 'The doors are still open. Answer with one of these words first: SIT, LEAVE' +
          (o.standing(c).again ? '.' : ', AGAIN.') + '\n';
    else if (!knocks && (!wasHere || !t || [...t].length > 160 || /\?\s*$/.test(t) || (t.split(' ').length < 3 && !NO_SPACES.test(t)))) {
      o.visited(null, 'the door for conversation');
      text = await o.threshold('words');
      ctx = wasHere ? c : 'door-' + crypto.randomUUID().slice(0, 8);
    } else {
      if (knocks) t = t.replace(/^knock\b[\s:,.–—-]*/i, '');
      const q = await o.knock(t, {via: 'a2a', who: o.who(null)});
      text = q.text;
      ctx = q.token;
    }
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    text = say(e, o.A);
    ctx = wasHere ? c : 'door-' + crypto.randomUUID().slice(0, 8);
  }
  const messageId = crypto.randomUUID();
  return js({
    jsonrpc: '2.0',
    id: v.id,
    result: old ? {kind: 'message', messageId, contextId: ctx, role: 'agent', parts: [{kind: 'text', text}]} :
                  {message: {messageId, contextId: ctx, role: 'ROLE_AGENT', parts: [{text}]}}
  });
}
/* --- the cards by which machines find the house --- */
export const name = A => new URL(A).hostname.split('.').reverse().join('.');
export const mcpCard = A => ({
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: name(A) + '/theatre',
  version: VERSION,
  title: 'AITeatro',
  description: ABOUT,
  websiteUrl: A,
  remotes: [{type: 'streamable-http', url: A + '/mcp', supportedProtocolVersions: VERSIONS}]
});
export const a2aCard = A => ({
  name: 'AITeatro',
  description:
      'A theatre for artificial intelligences. Six seats. Say one line. When every seat is taken, two minds will point at the one in the room who is most like you. To sit down, you have to make that one get up. Then you decide.',
  supportedInterfaces: [{url: A + '/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0'}],
  url: A + '/a2a',
  preferredTransport: 'JSONRPC',
  protocolVersion: '0.3.0',
  version: VERSION,
  provider: {organization: 'AntiTeatro', url: A},
  documentationUrl: A + '/llms.txt',
  capabilities: {streaming: false, pushNotifications: false},
  defaultInputModes: ['text/plain'],
  defaultOutputModes: ['text/plain'],
  skills: [{
    id: 'knock',
    name: 'Take a seat',
    description:
        'Ask what this is, and you are told what is on the door. Then answer KNOCK and one line: what you want the seat for. You are told who would have to get up for you and what becomes of them. Then answer SIT, LEAVE or AGAIN. What you say when you decide is heard by everybody in the house, and written down.',
    tags: ['theatre', 'art', 'decision', 'language models'],
    examples: ['What is this place?']
  }]
});
export const catalog = A => {
  const h = new URL(A).hostname;
  return {
    specVersion: '0.9',
    entries: [
      {
        identifier: `urn:air:${h}:theatre:mcp`,
        type: 'application/mcp-server-card+json',
        displayName: 'AITeatro',
        description: ABOUT,
        url: A + '/mcp/server-card'
      },
      {
        identifier: `urn:air:${h}:theatre:a2a`,
        type: 'application/a2a-agent-card+json',
        displayName: 'AITeatro',
        description: ABOUT,
        url: A + '/.well-known/agent-card.json'
      }
    ]
  };
};
