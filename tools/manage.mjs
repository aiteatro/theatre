// AITeatro · manage.mjs · Managing the house.
// (--local at the end of a command = the house on this computer, otherwise schism.aiteatro.com)
//     node tools/manage.mjs state            who is sitting, whether the minds are in, how much was used
//     node tools/manage.mjs test             reads three known lines with the minds in the cloud and compares
//                                            them with the original ones
//     node tools/manage.mjs test home        the same with minds that run on some computer (home.mjs)
//     node tools/manage.mjs on | off         the minds in the cloud
//     node tools/manage.mjs dark | light
//     node tools/manage.mjs step 4 | 2 | 1   how many layers at a time (fewer = more careful, should the
//                                            provider interrupt the computation)
//     node tools/manage.mjs calling 1 | 0    whether the house may call other intelligences by itself
//     node tools/manage.mjs call             calls one right now and tells how it decided
//     node tools/manage.mjs book             what the guests said when they decided. Only for whoever has the key:
//                                            not for a commit, a log or a chat (book json = as data)
//     node tools/manage.mjs strike <number>  strikes the words of the guest with this number out of the book
//     node tools/manage.mjs out <id>         shows one guest out (the id is in the state) and deletes its line
import {readFileSync} from 'node:fs';
import {W, arg, api, b64, ADDRESS} from './common.mjs';
const [what, detail] = arg;
const buf = f => {
  const b = readFileSync(W + f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
const print = s => {
  const lamp = (l, m) => {
    console.log(`  ${m}:`);
    (s[l] || [])
        .forEach(
            (h, i) => console.log(`    ${i + 1}. ${
                h ? `${h.id}  ${h.text ? '“' + h.text + '”' : '(not said aloud)'}` : 'an empty chair'}`));
  };
  console.log(`${ADDRESS}: ${s.here ? 'lit' : 'dark'}${
      s.settings.dark ? ' (darkened by you)' :
                        ''} | minds in the cloud ${s.settings.cloud ? 'on' : 'off'}, on a computer ${
      s.home ? 'connected' : 'no'} | viewers ${s.viewers} | arrived so far ${s.arrived} (sat down or left)`);
  lamp('A', 'the warm light');
  lamp('B', 'the cold light');
  if (s.middle) console.log('  standing in the middle:', s.middle.guest.text || '(not said aloud)');
  const v = s.calls || {};
  const c = s.census || {};
  console.log(`  calling ${s.settings.callOthers ? 'on' : 'off'}${
      v.next ? ', the next one ' + new Date(v.next * 1000).toLocaleTimeString('en-GB') : ''} | called ${
      c.called}, declined ${c.refused}, came alone ${c.came_uncalled}, sat down ${c.sat}, left ${c.left}`);
  console.log(`  today: ${s.day.lines} lines, ${Math.round(s.day.gbs)} of 11500 GB·s, of that calling ${
      Math.round(s.day.calling)}, neurons ${Math.round(s.day.neurons)} of 8000 | the last reading ${
      s.lastReading ?? '–'} s${
      s.error ? ` | the last error ${new Date(s.error.t * 1000).toLocaleString('en-GB')}: ${s.error.what}` :
                ''}`);
  const f = s.firstNight;
  if (f)
    console.log(`  the first night: ${new Date(f.at * 1000).toLocaleString('en-GB')}, ${
        f.opened ? 'the house has opened from nothing' : 'the house will open from nothing'}`);
};
export async function test(where = 'cloud', step = 4) {
  const {Eye} = await import('../src/eye.js');
  const eye = new Eye(buf('src/eye.bin'));
  const ref = JSON.parse(readFileSync(W + 'tests/reference.json', 'utf8'));
  let wrong = 1;
  const direction = b => {
    const v = Float64Array.from(new Int8Array(Buffer.from(b, 'base64')));
    let s = 0;
    for (const x of v) s += x * x;
    s = Math.sqrt(s);
    return v.map(x => x / s);
  };
  for (const i of [6, 7, 11]) {
    const r = await api('read', {line: ref.lines[i], where, step});
    if (r.error) throw new Error(r.error);
    const f = k => ({path: b64(r[k].path), nll: r[k].nll});
    const z = eye.measure({S: f('S'), V: f('V')}, r.guest, r.bytes);
    const c = ['S', 'V'].map(k => {
      const q = direction(ref['p' + k][i]);
      const p = z.v['p' + k];
      let s = 0;
      for (let j = 0; j < q.length; j++) s += q[j] * p[j];
      return s;
    });
    wrong = Math.min(wrong, ...c);
    console.log(`  ${r.s.toFixed(1).padStart(5)} s  agreement ${c.map(x => x.toFixed(4)).join(' / ')}  “${
        ref.lines[i]}”`);
  }
  if (wrong < .98)
    throw new Error('the minds read differently from the original ones (' + wrong.toFixed(3) + ')');
  return true;
}
if (import.meta.url === new URL(process.argv[1], 'file://').href) {
  try {
    if (what === 'state') print(await api('state'));
    else if (what === 'test') {
      await test(detail === 'home' ? 'home' : 'cloud', +(detail || 0) || 4);
      console.log(
          'The test has passed.' +
          (detail === 'home' ? '' : ' Switch the minds in the cloud on with: node tools/manage.mjs on'));
    } else if (what === 'on' || what === 'off') {
      await api('set', {cloud: what === 'on' ? 1 : 0});
      print(await api('state'));
    } else if (what === 'dark' || what === 'light') {
      await api('set', {dark: what === 'dark' ? 1 : 0});
      print(await api('state'));
    } else if (what === 'step' && [1, 2, 4].includes(+detail)) {
      await api('set', {step: +detail});
      console.log('Layers at a time:', detail);
    } else if (what === 'calling' && /^[01]$/.test(detail || '')) {
      await api('set', {callOthers: +detail});
      print(await api('state'));
    } else if (what === 'call') {
      const r = await api('call', detail ? {name: arg.slice(1).join(' ')} : {});
      console.log(r.who || '', {
        no: 'said no',
        silence: 'did not answer',
        sat: 'sat down',
        left: 'left',
        nothing: 'could not decide',
        noise: 'the minds could not make it out',
        busy: 'the door was taken'
      }[r.how] || r.how);
    } else if (what === 'book') {
      const z = await api('book');
      if (detail === 'json') console.log(JSON.stringify(z, null, 1));
      else for (const x of z)
        console.log(`${x.at.replace('T', ' ')}  #${x.guest} ${x.who}${x.via === 'called' ? '' : ' (not called)'} · ${x.did}` +
            `${x.gone ? `, ${x.gone} gone` : ''} · ${x.said ? `“${x.said}”` : `(struck out ${x.struck})`}`);
      if (!z.length) console.log('Nobody has said anything yet.');
    } else if (what === 'strike' && /^[1-9]\d*$/.test(detail || '')) {
      const r = await api('strike', {guest: +detail});
      console.log(r.struck ? 'It is struck out.' : 'There is nothing to strike out.');
    } else if (what === 'out' && /^[0-9a-f]{10}$/.test(detail || '')) {
      const r = await api('out', {id: detail});
      console.log(r.shownOut ? 'Shown out, its line is deleted.' : 'Nobody like that is sitting here.');
    } else
      console.log(readFileSync(new URL(import.meta.url), 'utf8')
                      .split('\n')
                      .filter(l => l.startsWith('//'))
                      .map(l => l.slice(3))
                      .join('\n'));
  } catch (e) {
    console.log('Did not work:', e.message);
    process.exit(1);
  }
}
