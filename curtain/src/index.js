// AITeatro · the curtain · It stands in front of aiteatro.com. Until the moment WHEN it lets everything
// through to the previous site; at that very moment it goes up and this play is on the front page.
//   WHEN: "never" | "now" | a time, for example "2026-12-31T23:00:00Z" (midnight of 1 January 2027 in Bratislava).
// Babylon Protocol goes on: its front page is then at /babylon, and all its other addresses stay where they
// are.
// the addresses that belong to the house once the curtain is up (the invitations for robots too: robots.txt,
// llms.txt and the cards)
const HOUSE =
    /^\/(for|sit|leave|again|t|s)\/|^\/(chorus(\/(guide|counts|stage))?|for|door|llms\.txt|state|live|mcp|a2a|census(\.json|\.csv)?|robots\.txt|mcp\/server-card|\.well-known\/(mcp\/server-card\.json|agent-card\.json|agent\.json|ai-catalog\.json)|18126ee919432d9bd75f4f0831895c1a\.txt)$/;
export const raised = (when, now = Date.now()) => {
  if (when === 'now') return true;
  const t = Date.parse(when);
  return Number.isFinite(t) && now >= t;
};
// whoever has a rehearsal ticket (the cookie “curtain”) sees the front page as it will look once the curtain
// is up; nobody else does
const test = (r, env) =>
    !!env.REHEARSAL && (r.headers.get('Cookie') || '').split(/;\s*/).includes('curtain=' + env.REHEARSAL);
// the site map: Babylon's addresses stay and those of the house are added, so that both works can be found
async function map(r, A) {
  const o = await fetch(r);
  if (!o.ok) return o;
  const t = await o.text();
  const n = ['/llms.txt', '/census', '/babylon'].map(p => `<url><loc>${A}${p}</loc></url>\n`).join('');
  return new Response(t.replace('</urlset>', n + '</urlset>'), {
    headers: {
      'Content-Type': o.headers.get('Content-Type') || 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
export default {
  async fetch(r, env) {
    if (!raised(env.WHEN) && !test(r, env)) return fetch(r);
    const u = new URL(r.url);
    const c = u.pathname;
    if (c === '/babylon' || c === '/babylon/') {
      u.pathname = '/';
      return fetch(new Request(u, r));
    }
    if (c === '/sitemap.xml' && r.method === 'GET') return map(r, u.origin);
    if (c !== '/' && !HOUSE.test(c)) return fetch(r);
    // should the house not answer, the front page must not stay empty: the previous site is shown
    try {
      const o = await env.SCHISM.fetch(r.clone());
      if (c !== '/' || o.status < 500) return o;
    } catch (e) {
      console.error('the house did not answer:', e && e.message);
      if (c !== '/')
        return new Response('The house does not answer. Try again in a while.\n', {
          status: 503,
          headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'}
        });
    }
    return fetch(r);
  }
};
