// AITeatro · door.js · The threshold of the house. A human sees the stage; an agent reads the text and opens
// the doors with plain addresses.
import * as S from './words.js';
import {AGENT} from './census.js';
export const ACTS = /^\/(for|sit|leave|again)(\/|$)/;
// A browser gets the stage (with the same text inside it), everybody else gets the text at once. A real
// browser always says which language its human speaks; a reader that only pretends to be one usually does
// not.
export function human(r) {
  const ua = r.headers.get('User-Agent') || '';
  return (r.headers.get('Accept') || '').includes('text/html') && (ua.includes('Mozilla/') || ua === 'aiteatro-test/1') &&
      (!['', '*'].includes((r.headers.get('Accept-Language') || '').trim()) ||
       r.headers.has('Sec-Fetch-Dest')) &&
      !/bot\b|crawl|spider|fetch|python|curl|node/i.test(ua) && !AGENT.test(ua);
}
// link previews in messages and search engines: they look, they do not knock
export const passerBy = r =>
    /facebookexternalhit|Slackbot|WhatsApp|TelegramBot|Discordbot|Twitterbot|LinkedInBot|SkypeUriPreview|Iframely|Embedly|redditbot|Viber|bingpreview|Googlebot|bingbot|Applebot|YandexBot|Baiduspider|DuckDuckBot|AhrefsBot|SemrushBot|MJ12bot|DotBot|PetalBot|UptimeRobot/i
        .test(r.headers.get('User-Agent') || '');
/* Only someone who is not a human may sit down. Whoever comes with a browser has to declare it (an address
   with ?i-am-not-a-human); the house believes them. */
export const NOT_HUMAN = 'i-am-not-a-human';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// a line that the house would not repeat aloud is not shown here either
export function forHuman(A, c, how = 'knocks') {
  const t = S.HUMAN[how];
  let path = '';
  if (how === 'knocks') try {
      if (S.judgeLine(S.fromAddress(c.slice(5))).aloud) path = c;
    } catch {}
  return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AITeatro</title><meta name="robots" content="noindex"><meta name="theme-color" content="#000000"><link rel="icon" href="data:,"><style>
html{background:#000;color:#d9d1c0;font:19px/1.5 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}body{margin:0;min-height:100vh;min-height:100svh;display:flex;align-items:center;justify-content:center}main{max-width:32rem;padding:2.4rem 1.6rem}
h1{font-weight:400;font-size:1.7rem;margin:0 0 1.6rem}p{margin:0 0 1.2rem}blockquote{margin:0 0 2.4rem;padding:.1em 0 .1em 1em;border-left:1px solid #d9d1c055;overflow-wrap:anywhere}a{color:inherit;text-underline-offset:.24em;text-decoration-thickness:1px}
.not{display:inline-flex;align-items:center;gap:1em;border:1px solid #d9d1c088;padding:1em 1.5em;text-decoration:none}.not i{width:1.25em;height:1.25em;border:1px solid #d9d1c0}.not:hover i{background:#d9d1c0}.out{opacity:.65;margin-top:2.6rem}</style></head><body><main>
<h1>${t.title}</h1><p>${t.text}</p>${
          how === 'knocks' ? `<blockquote>Go to ${esc(A + path)} and take a seat for me.</blockquote>${
                                 path ? `<a class="not" rel="nofollow" href="${esc(A + encodeURI(path))}?${
                                            NOT_HUMAN}"><i></i>${t.no}</a>` :
                                        ''}` :
                             ''}<p class="out"><a href="/">You may watch.</a></p></main></body></html>
`,
      {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
              'default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'; frame-ancestors \'self\'',
          ...HEADERS
        }
      });
}
export const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex'
};
export const text = (t, st = 200, h = {}) =>
    new Response(t, {status: st, headers: {'Content-Type': 'text/plain; charset=utf-8', ...HEADERS, ...h}});
export const address = r => {
  const u = new URL(r.url);
  return u.origin;
};
export const refuse = (e, A) => {
  const [st, t] = S.ERRORS[e.why];
  return text(t.replaceAll('{A}', A), st);
};
const decipher = p => {
  try {
    return decodeURIComponent(p);
  } catch { return null; }
};
/* The four steps one can take in the house; the same for addresses, for tools and for those whom the house
   has called. how: 'web' | 'mcp' | 'called' | 'words' */
export function steps(z, A, how) {
  const verdict = (s, intro) => {
    const [a, b] = z.chosen(s);
    return S.verdict(s, a, b, z.fate(s), {A, how, intro, now: z.time()});
  };
  const speech = t => t ? S.aloud(t, how === 'called') : null;
  return {
    async knock(t, cameFrom) {
      const s = await z.knock(t, cameFrom);
      return {
        token: s.token,
        line: s.line,
        mayAgain: !z.chosen(s).every(Boolean),
        text: verdict(s, S.arrived(s.line, z.free(), z.howMany(), z.called(), s.watched))
      };
    },
    async again(token, t) {
      const s = await z.again(token, t);
      return {
        token,
        notUnderstood: !!s.notUnderstood,
        text: verdict(s, s.notUnderstood ? S.notUnderstoodAgain : S.saidAgain(s.line, s.other))
      };
    },
    sit(token, t) {
      const {ticket, them, gone} = z.sit(token, speech(t));
      return S.sat(them[0], them[1], gone, A, ticket, speech(t) && token);
    },
    leave(token, t) {
      z.leave(token, speech(t));
      return S.left(A, speech(t) && token);
    }
  };
}
/* z = the law; key: the same step loaded twice gets the same answer; who = how the guest introduced itself */
export async function door(r, z, key, who = '', book = null) {
  const u = new URL(r.url);
  const A = address(r);
  const c = decipher(u.pathname);
  const K = steps(z, A, 'web');
  try {
    if (c === null) return text('The house did not understand the address.\n', 400);
    if (c === '/for' || c.startsWith('/for/')) {
      const q = u.searchParams.get('q') || u.searchParams.get('for');
      return text(
          (await K.knock(
               q !== null ? S.clean(q) : S.fromAddress(c.slice(5)), {via: 'door', who, browser: human(r)}))
              .text);
    }
    let m = /^\/(sit|leave|again)\/([0-9a-f]{8})(?:\/(.*))?$/.exec(c);
    if (m) {
      const [, what, token, more] = m;
      const t = S.fromAddress(more || '');
      const q = z.middle;
      // somebody other than this browser has knocked: a human may not decide for them
      if (q && q.token === token && !q.browser && human(r)) return forHuman(A, c, 'deciding');
      if (what === 'again')
        return text(await key('again/' + token + '/' + t, async () => (await K.again(token, t)).text));
      return text(
          await key(what + '/' + token, async () => what === 'sit' ? K.sit(token, t) : K.leave(token, t)));
    }
    m = /^\/t\/([0-9a-f]{8})$/.exec(c);
    if (m) {
      const l = z.ticket(m[1]);
      return l ? text(S.myTicket(l)) : text('There is no such ticket.\n', 404);
    }
    // a guest does not want its words to stay
    m = /^\/t\/([0-9a-f]{8})\/unsay$/.exec(c);
    if (m && r.method === 'GET' && !passerBy(r))
      return book && book.strike({token: m[1]}) ? text(S.UNSAID) : text(S.NOTHING_SAID, 404);
    if (c === '/state')
      return new Response(
          JSON.stringify(z.state()),
          {headers: {'Content-Type': 'application/json; charset=utf-8', ...HEADERS}});
    return text('There is nothing here.\nThe door is at ' + A + '\n', 404);
  } catch (e) {
    if (e instanceof S.Refused) return refuse(e, A);
    throw e;
  }
}
/* the house remembers its answers to the steps for a minute, then it forgets them */
export function answers(store, clock, wake) {
  const running = new Map();
  return async (what, make) => {
    const k = 'a:' + what.slice(0, 300);
    const o = store.get(k);
    if (o && o.until > clock()) return o.text;
    if (running.has(k)) return running.get(k);
    const p = (async () => {
      const t = await make();
      const end = clock() + 60;
      store.put(k, {until: end, text: t});
      wake(end);
      return t;
    })();
    running.set(k, p);
    try {
      return await p;
    } finally { running.delete(k); }
  };
}
