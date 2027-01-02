// The deployment starts this score only after the existing theatre passed its live checks.
// The proof never enters a URL, a log, the repository or a persisted settings file.
import {createHash, randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const HOST='https://schism.aiteatro.com';
const headers={'User-Agent':'aiteatro-test/1','Content-Type':'application/json'};
const wait=t=>new Promise(r=>setTimeout(r,t));
const request=(origin,path,opts={})=>fetch(origin+path,{
  headers, redirect:'error', signal:AbortSignal.timeout(15000),...opts
});
export function prepare(settings) {
  const name=settings.vars?.CHORUS_RUN;
  if (!name) return null;
  const proof=randomBytes(32).toString('hex');
  settings.vars.CHORUS_RELEASE=createHash('sha256').update(proof).digest('hex');
  return async origin=>{
    assert(origin===HOST || /^http:\/\/127\.0\.0\.1:[0-9]+$/.test(origin));
    for(let i=0;i<8;i++){
      const r=await request(origin,'/_/chorus-release',{
        method:'POST',headers:{...headers,'X-Release-Proof':proof}
      });
      if(r.status===404 && i<7){await wait(3000);continue;}
      assert.equal(r.status,200,'Private storage check or activation failed.');
      const run=await r.json();
      assert.equal(run.name,name);
      if(run.closed || run.until*1000<=Date.now()){
        console.log('In My Place has ended. The original clock stands.');
        return;
      }
      assert.equal(run.until*1000-Date.parse(run.from),30*86400000);
      console.log('Private storage check passed. In My Place:',run.from,'to',new Date(run.until*1000).toISOString());
      await checkDoors(origin,run);
      return run;
    }
  };
}
async function checkDoors(origin,run) {
  const get=async path=>{
    const r=await request(origin,path);
    assert.equal(r.status,200,path);
    return r;
  };
  const names=['read_chorus','enter_chorus','leave_a_question','hear_line','answer_someone','join_answer','withdraw_line'];
  assert.equal((await (await get('/chorus/counts')).json()).until,run.until);
  assert.equal((await (await get('/chorus')).json()).until,run.until);
  assert.deepEqual((await (await get('/chorus/guide')).json()).tools.map(t=>t.name),names);
  assert.match(await (await get('/chorus/stage')).text(),/<title>In My Place/);
  assert((await (await get('/llms.txt')).text()).includes(HOST+'/chorus/guide'));
  const r=await request(origin,'/mcp',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});
  assert.equal(r.status,200);
  assert.deepEqual((await r.json()).result.tools.slice(5).map(t=>t.name),names);
  const a=await request(origin,'/a2a',{method:'POST',body:JSON.stringify({
    jsonrpc:'2.0',id:1,method:'SendMessage',params:{message:{parts:[{text:'CHORUS {"action":"read_chorus"}'}]}}
  })});
  assert.equal(a.status,200);
  assert.equal(JSON.parse((await a.json()).result.message.parts[0].text).until,run.until);
  console.log('In My Place verified through HTTP, MCP and A2A. No contributions sent.');
}
