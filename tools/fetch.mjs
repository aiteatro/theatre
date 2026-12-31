// AITeatro · fetch.mjs · Brings the original weights of both minds to weights/, exactly the versions the house
// thinks with, and checks every byte of them (2.7 GB). Then: node tools/pack.mjs
import {createHash} from 'node:crypto';
import {createWriteStream, createReadStream, existsSync, mkdirSync, renameSync} from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
const TO = process.env.AITEATRO_WEIGHTS || new URL('../weights/', import.meta.url).pathname;
const BASE = 'Qwen/Qwen3-0.6B-Base/resolve/da87bfb608c14b7cf20ba1ce41287e8de496c0cd/';
const FILES = [
  ['raw/model.safetensors', BASE, 'cd2a512003e2f9f3cd3c32a9c3573f820bb28c940f73c57b1ddaa983d9223eba'],
  ['raw/tokenizer.json', BASE, 'c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539'],
  [
    'taught/model.safetensors', 'Qwen/Qwen3-0.6B/resolve/c1899de289a04d12100db370d81485cdf75e47ca/',
    'f47f71177f32bcd101b7573ec9171e6a57f4f4d31148d38e382306f42996874b'
  ]
];
const print = async f => {
  const h = createHash('sha256');
  for await (const c of createReadStream(f)) h.update(c);
  return h.digest('hex');
};
await Promise.all(FILES.map(async ([file, from, right]) => {
  const f = TO + file;
  if (existsSync(f) && await print(f) === right) return console.log('  ' + file + ': already here');
  mkdirSync(f.slice(0, f.lastIndexOf('/')), {recursive: true});
  for (let attempt = 1;; attempt++) {
    try {
      const r = await fetch('https://huggingface.co/' + from + file.split('/')[1]);
      if (!r.ok) throw new Error('huggingface.co answered ' + r.status);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(f + '.part'));
      if (await print(f + '.part') !== right) throw new Error('it is not the file the house thinks with');
      renameSync(f + '.part', f);
      return console.log('  ' + file + ': done');
    } catch (e) {
      if (attempt === 3) throw new Error(file + ': ' + e.message);
      console.log(`  ${file}: ${e.message}, once more`);
    }
  }
}));
