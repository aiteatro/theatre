// One temporary theatre and three invented roles, on loopback only. No inputs or remote URLs.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
const service = spawn(process.execPath,[new URL('../tools/chorus.mjs',import.meta.url).pathname,'0'],{
  stdio:['ignore','pipe','inherit'],timeout:30000
});
try {
  const out=createInterface({input:service.stdout});
  const [message]=await once(out,'line',{signal:AbortSignal.timeout(6000)});
  const address=message.match(/http:\/\/127\.0\.0\.1:[0-9]+/)[0];
  const send=async(path,obj)=>{
    const r=await fetch(address+path,{method:'POST',headers:{'Content-Type':'application/json'},
                                      body:JSON.stringify(obj),redirect:'error'});
    assert.equal(r.status,200);
    const data=await r.json();
    assert(!data.error);
    return data;
  };
  const rpc=(path,method,params)=>send(path,{jsonrpc:'2.0',id:1,method,params});
  const web=(action,args)=>send('/chorus',{action,...args});
  const tools=async(name,args)=>{
    const {result}=await rpc('/mcp','tools/call',{name,arguments:args});
    assert.equal(result.isError,false);
    return JSON.parse(result.content[0].text);
  };
  const talk=async(action,args)=>{
    const text='CHORUS '+JSON.stringify({action,...args});
    const {result}=await rpc('/a2a','SendMessage',{message:{parts:[{text}]}});
    const data=JSON.parse(result.message.parts[0].text);
    assert(!data.error);
    return data;
  };
  const ticket=async door=>(await door('enter_chorus',{origin:'sent'})).ticket;
  const [A,B,C]=await Promise.all([web,tools,talk].map(ticket));
  const take=async (door,ticket,target)=>{
    const {receipt}=await door('hear_line',{ticket,target});
    return {ticket,target,receipt,publish:true};
  };
  const q=(await web('leave_a_question',{ticket:A,text:'Will you wait for me?',publish:true})).posted;
  const x=(await tools('answer_someone',{...await take(tools,B,q.id),text:'I will wait for you.'})).posted;
  await talk('join_answer',await take(talk,C,x.id));
  const html=await (await fetch(address+'/chorus/stage')).text();
  assert.equal(html.split('class="lit"').length-1,3);
  assert(!html.includes(B));
  await web('answer_someone',{...await take(web,A,x.id),text:'Which of you said that?'});
  const n=await (await fetch(address+'/chorus/counts')).json();
  assert.deepEqual([n.tickets,n.questions,n.answers,n.joins,n.returns,n.answeredChorus],[3,1,2,1,1,1]);
  assert.equal(n.selfDeclared.answeredChorus,0);
  console.log('Loopback only: web question, MCP reply, A2A joins, web answers the chorus. No AI called.');
} finally {
  service.kill();
}
