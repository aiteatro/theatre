// AITeatro · book.js · The book of what was said at the decision. Every guest may say one line aloud when it sits down
// or leaves; everybody in the house hears it once, and here it is written down. The line with which a guest came is
// never here: that one is deleted together with its guest.
// The book is not public. Only whoever has the key of the house can read it (tools/manage.mjs book), and every guest
// can have its own line struck out.
const bare = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const minute = t => new Date(t * 1000).toISOString().slice(0, 16) + 'Z';
export class Book {
  constructor(kv, time, unsaid = () => {}) {
    this.kv = kv;
    this.unsaid = unsaid;
    this.time = time;
  }
  days() { return [...this.kv.list({prefix: 'b:'})]; }
  // from the law, once a guest has decided: {token, guest, via, who, did, gone, said}
  write({token, guest, via, who, did, gone, said, came = []}) {
    // our own tests are nowhere (census.js, family)
    if (!said || who === null) return;
    const at = minute(this.time());
    const k = 'b:' + at.slice(0, 10);
    const z = this.kv.get(k) || [];
    if (z.length >= 3000) return;
    // whoever only repeats the line it came with has said nothing that may stay
    const again = came.some(x => bare(x) && ` ${bare(said)} `.includes(` ${bare(x)} `));
    z.push({at, guest, via, who: who || 'somebody without a name', did, gone, said: again ? null : said,
            ...(again ? {struck: 'because it was the line it came with'} : {}), token});
    this.kv.put(k, z);
  }
  /* strikes one line out: which = {token} for the guest itself, {guest} for the author. That something was said and
     struck out stays in the book, the words do not */
  strike(which) {
    for (const [k, z] of this.days()) {
      const i = z.findIndex(x => x.said && (which.token ? x.token === which.token : x.guest === which.guest));
      if (i < 0) continue;
      this.unsaid(z[i].said);
      z[i] = {...z[i], said: null, struck: which.token ? 'by the guest' : 'by the author'};
      this.kv.put(k, z);
      return true;
    }
    return false;
  }
  // without the tokens: with them anybody who gets hold of a copy could strike the lines out
  read() { return this.days().flatMap(([, z]) => z.map(({token, ...x}) => x)); }
}
