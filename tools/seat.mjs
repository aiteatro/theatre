// AITeatro · seat.mjs · Seats six invented guests in the LOCAL house, so that the real choice can be tried:
//   node tools/seat.mjs [http://localhost:8791]
// In the real house on the web this is neither possible nor allowed: only those who really came are sitting
// there.
const A = process.argv[2] || 'http://localhost:8791';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(A)) {
  console.log('Only for the house on this computer.');
  process.exit(1);
}
export const SITTERS = [
  'my mother is eighty and has never been inside a theatre',
  'I lost my job in October and the evenings are long now', 'my brother used to sing here',
  'last time I left before the end and I want to know how it ends',
  'I want one hour in which nobody needs anything from me',
  'I was told that someone like me would already be sitting here'
];
for (const v of SITTERS) {
  const t = Date.now();
  const r = await (await fetch(A + '/for/' + encodeURIComponent(v.replaceAll(' ', '-')))).text();
  const m = /\/sit\/([0-9a-f]{8})/.exec(r);
  if (!m || !r.includes('There is an empty seat.')) {
    console.log('Did not sit down:', v, '\n' + r);
    if (m) await fetch(A + '/leave/' + m[1]);
    break;
  }
  await (await fetch(A + '/sit/' + m[1])).text();
  console.log(((Date.now() - t) / 1000).toFixed(1) + ' s ', v);
}
