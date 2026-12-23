/* 일본어 읽기 전용 프로세스 — 필요할 때만 떴다가 끝난다.
 *
 * 왜 따로 두나: 형태소 사전을 서버 안에 올리면 색인을 만든 뒤에도 160MB가 끝까지 남고,
 *   올리는 순간에는 400MB 넘게 뛰었다(2026-12-23 측정). 512MB 무료 서버에서는 그것만으로 한도를 넘는다.
 * 어떻게 줄이나: 사전 파일을 하나씩, 풀린 크기만큼만 잡아 둔 버퍼에 바로 푼다. 단어 연결표는 객체로 펼치지 않고(값은 리틀 엔디언) 원본 버퍼에서 찾아 읽는다.
 * 부모와는 IPC 로만 주고받는다: { texts: [...] } → { readings: [[...], ...] } */
import { createReadStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { createGunzip } from 'node:zlib';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const DIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../node_modules/kuromoji/dict');

/* gzip 끝 4바이트가 풀린 크기다. 그만큼만 잡아 이중으로 들고 있지 않는다 */
async function inflate(name) {
  const file = path.join(DIC, name);
  const { size } = await stat(file);
  const fh = await open(file);
  const tail = Buffer.alloc(4);
  try { await fh.read(tail, 0, 4, size - 4); } finally { await fh.close(); }
  const out = new Uint8Array(tail.readUInt32LE(0));
  let at = 0, spill = 0; // 풀고 버린 조각을 4MB마다 치운다(치우지 않으면 최고 사용량이 70MB 늘어난다)
  for await (const part of createReadStream(file).pipe(createGunzip({ chunkSize: 64 * 1024 }))) { out.set(part, at); at += part.length; if ((spill += part.length) > 4 * 1048576) { spill = 0; globalThis.gc?.(); } }
  if (at !== out.length) throw new Error(`dictionary size mismatch: ${name}`);
  return out;
}

/* tid_map: [키 개수, (단어 id, 개수, 값…)…]. 단어 id 마다 시작 위치만 들고, 물어볼 때 그 자리만 읽는다 */
function targetMap(bytes) {
  const v = new DataView(bytes.buffer);
  let max = 0;
  const walk = (fn) => { for (let p = 4; p + 8 <= bytes.length;) { const n = v.getInt32(p + 4, true); fn(v.getInt32(p, true), p, n); p += 8 + n * 4; } };
  walk((id) => { if (id > max) max = id; });
  const at = new Uint32Array(max + 1);
  walk((id, p) => { at[id] = p; });
  return new Proxy({}, { get(_, key) {
    const p = at[Number(key)];
    if (!p) return undefined;
    const n = v.getInt32(p + 4, true), out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = v.getInt32(p + 8 + i * 4, true);
    return out;
  } });
}

export async function lightTokenizer() {
  const Dictionaries = require('kuromoji/src/dict/DynamicDictionaries.js');
  const Tokenizer = require('kuromoji/src/Tokenizer.js');
  const dic = new Dictionaries();
  const base = await inflate('base.dat.gz'), check = await inflate('check.dat.gz');
  dic.loadTrie(new Int32Array(base.buffer), new Int32Array(check.buffer));
  dic.token_info_dictionary.loadDictionary(await inflate('tid.dat.gz'));
  dic.token_info_dictionary.loadPosVector(await inflate('tid_pos.dat.gz'));
  dic.token_info_dictionary.target_map = targetMap(await inflate('tid_map.dat.gz'));
  dic.loadConnectionCosts(new Int16Array((await inflate('cc.dat.gz')).buffer));
  dic.loadUnknownDictionaries(await inflate('unk.dat.gz'), await inflate('unk_pos.dat.gz'), await inflate('unk_map.dat.gz'),
    await inflate('unk_char.dat.gz'), new Uint32Array((await inflate('unk_compat.dat.gz')).buffer), await inflate('unk_invoke.dat.gz'));
  return new Tokenizer(dic);
}

if (process.send) {
  process.once('message', async ({ texts }) => {
    try {
      const { readingVariants } = await import('./readings.mjs');
      const tk = await lightTokenizer();
      const readings = texts.map((t) => readingVariants(t, tk));
      process.send({ readings, peakMb: Math.round(process.resourceUsage().maxRSS / 1024) }, () => process.exit(0));
    } catch (e) { process.send({ error: String(e?.message || e) }, () => process.exit(1)); }
  });
  process.once('disconnect', () => process.exit(0));
}
