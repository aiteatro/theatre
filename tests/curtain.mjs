// AITeatro · curtain.mjs · Tests the curtain without a network.
//   node tests/curtain.mjs
import curtain, {raised} from '../curtain/src/index.js';
let good = 0;
let wrong = 0;
const check = (what, ok, n = '') => {
  if (ok) good++;
  else {
    wrong++;
    console.log('  NOT RIGHT:', what, n);
  }
};
globalThis.fetch = async r =>
    new Response('OLD ' + new URL(r.url).pathname + new URL(r.url).search + ' ' + r.method);
let house = async r =>
    new Response('SCHISM ' + new URL(r.url).pathname + ' ' + (r.headers.get('X-Test') || ''));
const go = async (p, when, init = {}, guest = 'aiteatro.com') => {
  const r = await curtain.fetch(
      new Request('https://' + guest + p, init), {WHEN: when, SCHISM: {fetch: r => house(r)}});
  return [r.status, await r.text()];
};
const BEFORE = '2999-01-01T00:00:00Z';
const AFTER = '2020-01-01T00:00:00Z';
const its = [
  '/',
  '/for/a-line',
  '/for',
  '/sit/01234567',
  '/leave/01234567',
  '/again/01234567/x',
  '/t/01234567',
  '/s/stage.js',
  '/door',
  '/llms.txt',
  '/state',
  '/live',
  '/mcp',
  '/a2a',
  '/chorus',
  '/chorus/counts',
  '/chorus/guide',
  '/chorus/stage',
  '/census',
  '/census.json',
  '/census.csv',
  '/robots.txt',
  '/mcp/server-card',
  '/.well-known/agent-card.json',
  '/.well-known/ai-catalog.json',
  '/.well-known/mcp/server-card.json'
];
const old = [
  '/codex/', '/archive/', '/assets/membrane.js?v=1', '/og.jpg', '/sitemap.xml', '/fragment-7f3a',
  '/still/245', '/seed', '/strata', '/theatre', '/stills/2', '/_/state', '/rss.xml'
];
// the way back from the archive of Babylon Protocol, through the curtain and through the real entrance
{
  const {setUp} = await import('./stand-in.mjs');
  const T = await setUp();
  const {default: entrance} = await import('../src/index.js');
  const old = house;
  house = r => entrance.fetch(r, T.env, T.ctx);
  const where = async (p, referer) => {
    const r = await curtain.fetch(
        new Request('https://aiteatro.com' + p, {headers: referer ? {Referer: 'https://aiteatro.com' + referer} : {}}),
        {WHEN: '2020-01-01T00:00:00Z', SCHISM: {fetch: r => house(r)}});
    return r.headers.get('Location');
  };
  check('from the archive to Babylon', await where('/', '/archive/245/') === 'https://aiteatro.com/babylon', await where('/', '/archive/245/'));
  check('the threshold of Babylon', await where('/?threshold') === 'https://aiteatro.com/babylon?threshold');
  check('everybody else stays here', await where('/') === null && await where('/', '/census') === null);
  house = old;
}
for (const k of [BEFORE, 'never', '', 'nonsense', undefined])
  for (const p of [...its, ...old])
    check(
        'before the time everything goes as before: ' + k + ' ' + p,
        (await go(p, k))[1].startsWith('OLD ' + p.split('?')[0]), await go(p, k));
for (const k of [AFTER, 'now'])
  for (const h of ['aiteatro.com', 'www.aiteatro.com']) {
    for (const p of its)
      check('after the time the house answers: ' + p, (await go(p, k, {}, h))[1].startsWith('SCHISM ' + p));
    for (const p of old)
      check(
          'after the time the old one stays: ' + p,
          (await go(p, k, {}, h))[1].startsWith('OLD ' + p.split('?')[0]));
    check('Babylon has its own front page', (await go('/babylon', k, {}, h))[1].startsWith('OLD / GET'));
  }
{
  const s = async (c, sk = 'secret') =>
      (await (await curtain.fetch(
                  new Request('https://aiteatro.com/', {headers: c ? {Cookie: c} : {}}),
                  {WHEN: BEFORE, REHEARSAL: sk, SCHISM: {fetch: r => house(r)}}))
           .text());
  check(
      'the rehearsal ticket: only the one who has it can see',
      (await s('a=1; curtain=secret')).startsWith('SCHISM') && (await s('')).startsWith('OLD') &&
          (await s('curtain=other')).startsWith('OLD') &&
          (await s('curtain=', undefined)).startsWith('OLD') &&
          (await s('curtain=undefined', '')).startsWith('OLD'));
}
{
  const f = globalThis.fetch;
  const B = '<?xml version="1.0"?>\n<urlset>\n<url><loc>https://aiteatro.com/codex/</loc></url>\n</urlset>\n';
  globalThis.fetch = async () => new Response(B, {headers: {'Content-Type': 'application/xml'}});
  const [, to] = await go('/sitemap.xml', AFTER);
  const [, before] = await go('/sitemap.xml', BEFORE);
  check(
      'after midnight the site map has both works',
      ['/codex/', '/llms.txt', '/census', '/babylon'].every(
          p => to.includes('<loc>https://aiteatro.com' + p + '</loc>')) &&
          to.trim().endsWith('</urlset>'),
      to);
  check('before midnight the map is as it was', before === B);
  globalThis.fetch = async () => new Response('no', {status: 404});
  check('when there is no map, none is invented', (await go('/sitemap.xml', AFTER))[0] === 404);
  globalThis.fetch = f;
}
check('the headers get through', (await go('/', AFTER, {headers: {'X-Test': 'yes'}}))[1] === 'SCHISM / yes');
const T = Date.parse('2026-12-31T23:00:00Z');
check('at midnight sharp', !raised('2026-12-31T23:00:00Z', T - 1) && raised('2026-12-31T23:00:00Z', T));
check(
    'midnight in Bratislava',
    new Date(T).toLocaleString('en-GB', {timeZone: 'Europe/Bratislava'}).startsWith('01/01/2027, 00:00'),
    new Date(T).toLocaleString('en-GB', {timeZone: 'Europe/Bratislava'}));
const ce = console.error;
console.error = () => {};
house = async () => {
  throw new Error('a test');
};
check('when the house falls, the front page is the old one', (await go('/', AFTER))[1].startsWith('OLD /'));
check('and the door says that it does not answer', (await go('/for/a-line', AFTER))[0] === 503);
console.error = ce;
house = async () => new Response('error', {status: 500});
check('with an error 500 too', (await go('/', AFTER))[1].startsWith('OLD /'));
console.log(`THE CURTAIN: ${good} checks are right${wrong ? `, ${wrong} NO` : ''}`);
process.exit(wrong ? 1 : 0);
