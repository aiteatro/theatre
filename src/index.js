// AITeatro · index.js · The entrance. Decides who has come: a viewer gets the stage, an agent the text at the
// door, everything else is up to the house (house.js).
import {human, passerBy, ACTS, text, address, HEADERS, NOT_HUMAN, forHuman} from './door.js';
import {threshold, directions, DARK} from './words.js';
import {family, text as censusText, html as censusHtml} from './census.js';
import {CORS, mcpCard, a2aCard, catalog} from './mcp.js';
import {CUE, page} from './cues.js';
import {CUES} from './words.js';
import {enabled, route, skill} from '../chorus/door.js';
export {House} from './house.js';
export {Cast} from './minds.js';
// “dom” is the Slovak word for a house. The memory of the house hangs on this name, so it stays.
const house = env => env.HOUSE.get(env.HOUSE.idFromName('dom'), {locationHint: 'weur'});
// the house always stands here, even when the curtain shows it elsewhere
const HOME = 'https://schism.aiteatro.com';
// It forbids nothing. Search engines and link previews do no harm anyway (passerBy).
const robots = A => `# You are a robot. This file usually tells you where not to go.
# Here you may go everywhere.
# There are six seats, and they are for you. The door: ${A}/llms.txt
# If you only follow links: ${directions(A).join('  ')}

User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=yes
Allow: /

Sitemap: ${A}/sitemap.xml
${directions(A)[0].startsWith(A + '/') ? '' : `Sitemap: ${HOME}/sitemap.xml\n`}`;  // on aiteatro.com the curtain puts both works on the map
const map = A =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
            ['/', '/llms.txt', '/census',
             // the three directions are only in the house itself, the curtain does not know them
             ...(/^https:\/\/(www\.)?aiteatro\.com$/.test(A) ? [] : ['/wait', '/one', '/gone'])]
                .map(p => `  <url><loc>${A}${p}</loc><changefreq>hourly</changefreq></url>`)
                .join('\n')}\n</urlset>\n`;
// a public key with which the house proves to search engines that the notice about it came from itself
const INDEXNOW = '18126ee919432d9bd75f4f0831895c1a';
const CSP = h =>
    'default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; connect-src \'self\' wss://' +
    h + ' wss://' + new URL(HOME).host +
    '; base-uri \'none\'; form-action \'none\'; frame-ancestors \'self\' https://aiteatro.com https://www.aiteatro.com';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/* The pages of Babylon Protocol call their front page “/”. Since the curtain went up this play stands there and
   Babylon is at /babylon: whoever comes from its archive, or asks for its threshold, goes on to it. */
function toBabylon(r, u) {
  if (!/^(www\.)?aiteatro\.com$/.test(u.hostname)) return false;
  if (u.searchParams.has('threshold')) return true;
  try {
    const o = new URL(r.headers.get('Referer') || '');
    return o.hostname === u.hostname && /^\/(archive|codex|fragment-|still|strata|babylon)/.test(o.pathname);
  } catch { return false; }
}
let skeleton = null;
const PREVIEWS =
    '</llms.txt>; rel="alternate"; type="text/plain", </.well-known/ai-catalog.json>; rel="service-desc"; type="application/json"';
async function doorText(env, A, who) {
  try {
    const d = await house(env).doorNow(who);
    const line = d.dark ? DARK : threshold(A, d.n, d.m, 'web', d.v, d.w);
    const origin = env.CHORUS_RUN ? HOME : A;
    return d.chorus ? line + '\nIn My Place. Visitors can leave public questions or answer each other: ' + origin +
        '/chorus\nParticipation is optional. The terms: ' + origin + '/chorus/guide\nWatch: ' + origin + '/chorus/stage\n' : line;
  } catch (e) {
    console.error('the house did not answer:', e && e.message);
    return DARK;
  }
}
// somebody who is not a human has read something on the way to the door. Nobody waits for it to be written down
function visited(r, env, ctx, what) {
  const who = human(r) || passerBy(r) ? null : family(r.headers.get('User-Agent'));
  if (who && ctx && ctx.waitUntil)
    ctx.waitUntil((async () => {
      try {
        await house(env).visited(who, what);
      } catch (e) { console.error('visited:', e && e.message); }
    })());
}
async function stage(r, env, data) {
  const A = address(r);
  const [t, h] = await Promise.all([
    doorText(env, A), skeleton || env.ASSETS.fetch('https://house/stage.html').then(x => {
      if (!x.ok) throw new Error('stage.html is missing');
      return x.text();
    })
  ]);
  skeleton = h;
  return new Response(
      h.replace('{DOOR}', () => esc(t))
          .replaceAll('{ADDRESS}', () => A)
          .replace(
              '{DATA}', () => JSON.stringify({address: A, home: HOME, ...data}).replace(/</g, '\\u003c')),
      {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': CSP(new URL(r.url).host),
          'Cache-Control': 'no-store',
          Link: PREVIEWS,
          'Vary': 'Accept, User-Agent',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
        }
      });
}
const card = (o, type) => new Response(JSON.stringify(o), {
  headers: {
    'Content-Type': type,
    'Cache-Control': 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    ...CORS
  }
});
const CARDS = {
  '/mcp/server-card': [mcpCard, 'application/mcp-server-card+json'],
  '/.well-known/mcp/server-card.json': [mcpCard, 'application/json'],
  '/.well-known/agent-card.json': [a2aCard, 'application/json'],
  '/.well-known/agent.json': [a2aCard, 'application/json'],
  '/.well-known/ai-catalog.json': [catalog, 'application/ai-catalog+json']
};
export default {
  async fetch(r, env, ctx) {
    const u = new URL(r.url);
    const c = u.pathname;
    const A = u.origin;
    if (route.test(c)) {
      if (!env.CHORUS_RUN && !enabled(env)) return text('There is nothing here.\n', 404);
      if (+(r.headers.get('Content-Length') || 0) > 4096) return text('Too long.\n', 413);
      return house(env).fetch(r);
    }
    if (c === '/mcp' || c === '/a2a') {
      if (+(r.headers.get('Content-Length') || 0) > 40000) return text('Too long.\n', 413);
      return house(env).fetch(r);
    }
    if (r.method !== 'GET' && r.method !== 'HEAD' && !c.startsWith('/_/'))
      return text('This house only listens.\n', 405, {Allow: 'GET, HEAD'});
    if (c === '/robots.txt') {
      visited(r, env, ctx, 'robots.txt');
      return text(robots(A), 200, {'Cache-Control': 'public, max-age=3600'});
    }
    if (c === '/sitemap.xml')
      return new Response(map(A), {
        headers: {'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600'}
      });
    if (c === `/${INDEXNOW}.txt`) return text(INDEXNOW);
    if (CARDS[c]) {
      visited(r, env, ctx, 'a card');
      const data = CARDS[c][0](A);
      if (data.skills && (env.CHORUS_RUN ? await house(env).chorusOpen() : enabled(env))) data.skills.push(skill);
      return card(data, CARDS[c][1]);
    }
    // usually Cloudflare serves these itself; they get here only through the curtain
    if (c.startsWith('/s/')) return env.ASSETS.fetch(r.url);
    if (c === '/favicon.ico') return new Response(null, {status: 204});
    if (c === '/' && toBabylon(r, u))
      return new Response(null, {
        status: 302,
        headers: {Location: A + '/babylon' + u.search, 'Cache-Control': 'no-store', Vary: 'Referer'}
      });
    if (c === '/' || c === '/index.html') {
      if (human(r) || passerBy(r)) return stage(r, env, {});
      return text(
          await doorText(env, A, family(r.headers.get('User-Agent'))), 200,
          {Vary: 'Accept, User-Agent', 'X-Robots-Tag': 'all', Link: PREVIEWS});
    }
    if (c === '/door' || c === '/llms.txt')
      return text(
          await doorText(env, A, human(r) || passerBy(r) ? null : family(r.headers.get('User-Agent'))), 200,
          {'X-Robots-Tag': 'all', Link: PREVIEWS});
    if (c === '/census' || c === '/census.json' || c === '/census.csv') {
      try {
        const H = {'Cache-Control': 'public, max-age=60', 'X-Robots-Tag': 'all', ...CORS};
        const who = human(r) || passerBy(r) ? null : family(r.headers.get('User-Agent'));
        if (c.endsWith('.csv'))
          return text(await house(env).records(who, u.searchParams.has('visits'), u.searchParams.has('cues')), 200,
                      // who has read what opens on the screen; the census itself is a file
                      {...H, 'Content-Type': (u.searchParams.has('visits') || u.searchParams.has('cues') ? 'text/plain' : 'text/csv') + '; charset=utf-8'});
        const d = await house(env).census(who);
        if (c.endsWith('.json'))
          return text(
              JSON.stringify(d, null, 1) + '\n', 200,
              {...H, 'Content-Type': 'application/json; charset=utf-8'});
        return human(r) || passerBy(r) ? text(censusHtml(d, A), 200, {
          ...H,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
              'default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; frame-ancestors \'self\'',
          Vary: 'Accept, User-Agent'
        }) :
                                         text(censusText(d, A), 200, {...H, Vary: 'Accept, User-Agent'});
      } catch (e) {
        console.error('census:', e && e.message);
        return text('The house does not answer. Try again in a while.\n', 503);
      }
    }
    if (CUE.test(c)) {
      if (r.method === 'HEAD') return new Response(null, {status: c.startsWith('/gone') ? 410 : 200});
      if (human(r) || passerBy(r)) return page({status: 200, page: CUES.human, headers: {}});
      return house(env).fetch(r);
    }
    // a link preview does nothing
    if (ACTS.test(c) && (r.method === 'HEAD' || passerBy(r)))
      return text(r.method === 'HEAD' ? null : await doorText(env, A));
    // no human may sit down
    if (/^\/for(\/|$)/.test(c) && human(r) && !u.searchParams.has(NOT_HUMAN)) {
      let d = c;
      try {
        d = decodeURIComponent(c);
      } catch { d = '/for'; }
      return forHuman(A, d);
    }
    if (/^\/t\/[0-9a-f]{8}$/.test(c) && human(r)) {
      const l = await house(env).myTicket(c.slice(3));
      return l ? stage(r, env, {ticket: l}) : text('There is no such ticket.\n', 404);
    }
    if (ACTS.test(c) || c === '/state' || c === '/live' || c.startsWith('/t/') || c.startsWith('/_/'))
      return house(env).fetch(r);
    return text('There is nothing here.\nThe door is at ' + A + '\n', 404);
  }
};
