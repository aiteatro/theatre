// AITeatro · common.mjs · Shared by the tools: where the house stands and which key opens it. The key is
// never printed.
import {readFileSync, existsSync} from 'node:fs';
export const W = new URL('../', import.meta.url).pathname;
export const LOCAL = process.argv.includes('--local');
export const ADDRESS =
    LOCAL ? 'http://localhost:8791' : (process.env.SCHISM_ADDRESS || 'https://schism.aiteatro.com');
export const arg = process.argv.slice(2).filter(a => !a.startsWith('--'));
export function key() {
  if (LOCAL) return 'local';
  if (!existsSync(W + '.key')) {
    console.log('The key of the house is missing (the file .key). It is made by: node tools/deploy.mjs');
    process.exit(2);
  }
  return readFileSync(W + '.key', 'utf8').trim();
}
export async function api(what, body, wait = 120000) {
  const r = await fetch(ADDRESS + '/_/' + what, {
    method: body ? 'POST' : 'GET',
    headers: {Authorization: 'Bearer ' + key(), 'User-Agent': 'aiteatro-manage/1'},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(wait)
  });
  const t = await r.text();
  let j;
  try {
    j = JSON.parse(t);
  } catch { throw new Error(`${ADDRESS} answered ${r.status}: ${t.slice(0, 160).replace(/\s+/g, ' ')}`); }
  return j;
}
export const b64 = s => {
  const b = Buffer.from(s, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
