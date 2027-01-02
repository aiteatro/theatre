// The new score stays closed during deployment. Its private storage rehearsal is an internal RPC
// to a different object, never a request to the stage. There are no test seats or passes in dom.
import {Chorus, removeLine, sweep, LAST, begin} from './play.js';
import {aloud} from '../src/words.js';

const DAY = 86400;
const RUN = 'chorus:run';
const ROOM = 'in-my-place-private-check-v1';
const reply = (data, status=200) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}});
const clock = () => Math.floor(Date.now()/1000);
const requireTrue = x => { if (!x) throw new Error('Private rehearsal failed'); };

export function checkStorage(house) {
  // Even an accidental RPC to the real house must not run this check in it.
  requireTrue(house.ctx.id.equals(house.env.HOUSE.idFromName(ROOM)));
  const kv = house.kv;
  const prefix = 'rehearsal:';
  const store = {
    get: k => kv.get(prefix+k), put: (k,v) => kv.put(prefix+k,v), delete: k => kv.delete(prefix+k)
  };
  const clean = () => { for (const [k] of kv.list({prefix})) kv.delete(k); };
  let now = clock();
  const end = now+30*DAY;
  const play = new Chorus(store,end,aloud,()=>{},()=>now);
  const doIt = (op, args={}, expected=200) => {
    const r=play.perform(op,args);
    requireTrue(r.status===expected);
    return r.data;
  };
  const read = (ticket,target) => ({
    ticket, target, receipt:doIt('hear_line',{ticket,target}).receipt, publish:true
  });
  const ask = ticket => doIt('leave_a_question',{ticket,publish:true,text:'Is the lamp on?'}).posted.id;
  clean();
  try {
    const [a,b,c]=[1,2,3].map(()=>doIt('enter_chorus',{origin:'sent'}).ticket);
    const q=ask(a);
    const x=doIt('answer_someone',{...read(b,q),text:'I see it.'}).posted.id;
    doIt('join_answer',read(c,x));
    doIt('answer_someone',{...read(c,q),text:'There it is.'},409);
    doIt('answer_someone',{...read(a,x),text:'Who is there?'});
    requireTrue(doIt('counts').answeredChorus===1 && doIt('counts').selfDeclared.answeredChorus===0);
    requireTrue(removeLine(store,x));
    requireTrue(!JSON.stringify(store.get('chorus:1')).includes('I see it.'));
    doIt('hear_line',{ticket:b,target:x},404);
    doIt('withdraw_line',{ticket:a,target:q});
    now+=8*DAY;
    sweep(store,end,now);
    requireTrue(!doIt('read_chorus').rooms.length && !store.get('chorus:1').passes.length);
    ask(doIt('enter_chorus',{origin:'sent'}).ticket);
    now=end;
    doIt('read_chorus',{},404);
    sweep(store,end,now);
    requireTrue(!store.get('chorus:1') && store.get(LAST)?.answeredChorus===1);
    requireTrue(!JSON.stringify(store.get(LAST)).includes('lamp'));
  } finally { clean(); }
  return ![...kv.list({prefix})].length;
}

export function windowFor(house) {
  const name = house.env.CHORUS_RUN;
  if (!name) return house.env;
  const run = house.kv.get(RUN);
  return run?.name === name && !run.closed ? {CHORUS_FROM:run.from} : {};
}
export function stop(house) {
  const run = house.kv.get(RUN);
  if (!run || run.name!==house.env.CHORUS_RUN) return false;
  house.kv.put(RUN,{...run,closed:true});
  sweep(house.kv,0,clock());
  return true;
}

// The deploy process keeps its own one-time proof in memory. It has no management rights.
// Only its digest goes into the worker configuration. A retry never moves the start or end.
export async function release(house,r) {
  const {HOUSE,CHORUS_RUN:name,CHORUS_RELEASE:expected}=house.env;
  const deny = () => reply({error:'Not found.'},404);
  if (!name || !expected || r.method!=='POST' || r.headers.get('User-Agent')!=='aiteatro-test/1') return deny();
  const proof=r.headers.get('X-Release-Proof')||'';
  if (!/^[a-f0-9]{64}$/.test(proof)) return deny();
  const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof));
  const digest=Array.from(new Uint8Array(raw),v=>v.toString(16).padStart(2,'0')).join('');
  if (digest!==expected) return deny();
  const existing=house.kv.get(RUN);
  if (existing) return existing.name===name ? reply(existing) : reply({error:'Different run.'},409);
  try {
    const check=HOUSE.get(HOUSE.idFromName(ROOM));
    requireTrue(await check.rehearseChorus()===true);
    const committed=house.kv.get(RUN);
    if (committed) return reply(committed);
    requireTrue(!house.kv.get('chorus:1'));
    const now=clock();
    const run={name,from:new Date(now*1000).toISOString(),until:now+30*DAY,closed:false};
    house.ctx.storage.transactionSync(()=>{
      begin(house.kv,run.until);
      house.kv.put(RUN,run);
    });
    house.wake(run.until);
    return reply(run);
  } catch {
    return reply({error:'Rehearsal failed. No launch.'},503);
  }
}
