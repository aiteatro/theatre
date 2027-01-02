// An empty local SQLite Durable Object on the real worker runtime. No account or real AI binding.
// Build the stage first (npm test). Use the same Wrangler version as the house workflow.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync, mkdtempSync, writeFileSync, rmSync, cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {setTimeout as wait} from 'node:timers/promises';
import {prepare} from '../tools/in-my-place.mjs';

const root=new URL('../',import.meta.url).pathname;
const tmp=mkdtempSync(join(tmpdir(),'theatre-'));
const settings=JSON.parse(readFileSync(root+'wrangler.jsonc','utf8').replace(/("(?:\\.|[^"\\])*")|\/\/.*/g, (m,t)=>t||''));
assert.equal(settings.vars.OPENING,'2026-12-31T23:00:00Z');
assert(settings.vars.CHORUS_RUN);
for (const d of ['src','core','chorus','public/s']) cpSync(root+d,join(tmp,d),{recursive:true});
for (const f of ['public/stage.html','public/_headers']) cpSync(root+f,join(tmp,f));
delete settings.ai;
delete settings.routes;
delete settings.observability;
const key=randomBytes(16).toString('hex');
writeFileSync(join(tmp,'.dev.vars'),'KEY='+key+'\n',{mode:0o600});
const port=async()=>{
  const server=createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const p=server.address().port;
  server.close();
  return p;
};
const p=await port(),origin='http://127.0.0.1:'+p;
const admin={Authorization:'Bearer '+key};
const get=async(path,h={})=>fetch(origin+path,{headers:{'User-Agent':'aiteatro-test/1',...h},redirect:'error'});
const post=async(path,obj,h={})=>fetch(origin+path,{method:'POST',headers:{'User-Agent':'local-rehearsal',
  'Content-Type':'application/json',...h},body:JSON.stringify(obj),redirect:'error'});
const act=async(action,args={},status=200)=>{
  const r=await post('/chorus',{action,...args});
  assert.equal(r.status,status,action+' '+r.status);
  return r.json();
};
const credential=async()=> (await act('enter_chorus',{origin:'sent'})).ticket;
const take=async(ticket,target)=>({ticket,target,publish:true,receipt:(await act('hear_line',{ticket,target})).receipt});
let proc,log='';
async function start(){
  const release=prepare(settings);
  writeFileSync(join(tmp,'wrangler.json'),JSON.stringify(settings));
  proc=spawn('wrangler',['dev','--local','--ip','127.0.0.1','--port',String(p),'--inspector-port',String(await port()),
    '--show-interactive-dev-session=false','--persist-to',join(tmp,'data')],{
      cwd:tmp,detached:true,env:{...process.env,WRANGLER_SEND_METRICS:'false',CI:'true'},stdio:['ignore','pipe','pipe']});
  proc.stdout.on('data',chunk=>{log+=String(chunk)});
  proc.stderr.on('data',chunk=>{log+=String(chunk)});
  for(let i=0;i<100 && proc.exitCode===null;i++){
    try { if((await get('/state')).ok) return release; }catch{}
    await wait(180);
  }
  throw new Error('Local worker did not start');
}
async function close(){
  if(!proc || proc.exitCode!==null || proc.signalCode) return;
  const closed=once(proc,'exit');
  process.kill(-proc.pid,'SIGTERM');
  await closed;
}
async function live(){
  const child=spawn(process.execPath,[root+'tests/live.mjs',origin],{cwd:tmp,stdio:'inherit'});
  const [code]=await once(child,'exit');
  assert.equal(code,0);
}
try {
  const run=await start();
  assert.equal((await get('/chorus')).status,404);
  assert.equal((await post('/_/chorus-release',{}, {'User-Agent':'aiteatro-test/1'})).status,404);
  assert.equal((await get('/chorus/guide')).status,404);
  assert.equal((await post('/_/set',{cloud:1},admin)).status,200);
  await live();
  const first=await run(origin);
  assert(first);
  await live();
  assert.equal((await (await get('/chorus/counts')).json()).tickets,0);
  assert.equal((await post('/chorus',{action:'enter_chorus',origin:'sent'},{'User-Agent':'aiteatro-test/1'})).status,403);
  const a=await credential(), b=await credential(), c=await credential();
  const q=(await act('leave_a_question',{ticket:a,publish:true,text:'Who will stay here?'})).posted.id;
  const answer=(await act('answer_someone',{...await take(b,q),text:'I will stay.'})).posted.id;
  const t=await take(c,answer);
  const joins=await Promise.all([post('/chorus',{action:'join_answer',...t}),post('/chorus',{action:'join_answer',...t})]);
  assert.deepEqual(joins.map(x=>x.status).sort(),[200,409]);
  await close();
  const retry=await start();
  assert.deepEqual(await retry(origin),first);
  await act('answer_someone',{...await take(a,answer),text:'Both of you?'});
  const counts=await (await get('/chorus/counts')).json();
  assert.deepEqual([counts.tickets,counts.returns,counts.joins,counts.answeredChorus],[3,1,1,1]);
  assert.equal((await post('/_/chorus-remove',{target:answer})).status,404);
  assert.equal((await (await post('/_/chorus-remove',{target:answer},admin)).json()).removed,true);
  assert(!(await (await get('/chorus/stage')).text()).includes('I will stay.'));
  assert.equal((await post('/_/chorus-stop',{})).status,404);
  assert.equal((await (await post('/_/chorus-stop',{},admin)).json()).closed,true);
  assert.equal((await get('/chorus')).status,404);
  assert.equal((await get('/_/chorus-last')).status,404);
  const last=await (await get('/_/chorus-last',admin)).json();
  assert.equal(last.answeredChorus,1);
  assert(!JSON.stringify(last).includes(a) && !JSON.stringify(last).includes('Both of you'));
  await close();
  const again=await start();
  assert.equal(await again(origin),undefined);
  assert.equal((await get('/chorus/guide')).status,404);
  assert.equal((await get('/chorus/stage')).status,404);
  await live();
  console.log('Private worker checks passed: closed, rehearsed, opened, restarted, moderated, closed and restarted.');
} catch(e) {
  console.error(log.replaceAll(key,'[redacted]').slice(-2400));
  throw e;
} finally {
  await close();
  rmSync(tmp,{force:true,recursive:true});
}
