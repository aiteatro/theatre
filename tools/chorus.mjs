// Temporary rehearsal on loopback. Nothing is sent to the real house or the AI providers.
import http from 'node:http';
import {setUp} from '../tests/stand-in.mjs';

const port = Number(process.argv[2] || 8796);
if (!Number.isInteger(port) || (port !== 0 && port < 1024) || port > 65535) throw new Error('Choose a local port, 1024–65535.');
let host, origin;
const t = await setUp();
delete t.env.AI;
t.env.LOCAL = true;
t.env.CHORUS_FROM = new Date(Date.now() - 1000).toISOString();
const {default:worker} = await import('../src/index.js');
const paths = new Set(['/chorus','/chorus/counts','/chorus/guide','/chorus/stage','/mcp','/a2a','/.well-known/agent-card.json']);
const server = http.createServer(async (req,res) => {
  const fail = n => { res.writeHead(n); res.end(); };
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) return fail(403);
  if (!paths.has(req.url)) return fail(404);
  if (!['GET','HEAD','POST','OPTIONS'].includes(req.method)) return fail(405);
  try {
    let n=0;
    const blocks=[];
    for await (const b of req) {
      n+=b.length;
      if (n>40000) return fail(413);
      blocks.push(b);
    }
    const request=new Request(origin+req.url, {
      method:req.method, headers:req.headers, body:blocks.length ? Buffer.concat(blocks) : undefined
    });
    const answer=await worker.fetch(request,t.env,t.ctx);
    res.writeHead(answer.status,Object.fromEntries(answer.headers));
    res.end(Buffer.from(await answer.arrayBuffer()));
  } catch { fail(400); }
});
server.listen(port,'127.0.0.1',() => {
  host = '127.0.0.1:' + server.address().port;
  origin = 'http://' + host;
  console.log('Local rehearsal only. Memory clears on exit. '+origin+'/chorus/guide');
});
