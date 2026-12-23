/* 아주 큰 점진형(progressive) JPEG에서 1/8 크기 밑그림만 꺼낸다.
   일반 디코더는 점진형 원본의 계수를 전부 메모리에 올린다: 11,646×9,162 한 장에 약 600MB(실측)라 512MB 서버가 죽는다.
   점진형의 첫 스캔은 8×8 칸마다 평균값(DC) 하나씩이므로 그것만 읽으면 1/8 크기 사진이 되고 메모리는 몇 MB면 된다.
   DC 정밀도 보정 스캔은 읽지 않는다. 8비트 회색조·YCbCr만 다루고, 그 밖의 형식은 null을 돌려준다. */
const u16 = (b, p) => (b[p] << 8) | b[p + 1];
function huffman(counts, symbols) {
  /* 16비트 앞부분 → (길이<<8 | 기호) */
  const table = new Uint16Array(65536);
  let code = 0, k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < counts[len - 1]; i++, k++, code++) {
      const from = code << (16 - len), to = (code + 1) << (16 - len);
      if (to > 65536) return null;
      table.fill((len << 8) | symbols[k], from, to);
    }
    code <<= 1;
  }
  return table;
}
export async function progressiveDcPreview(b, { maxPixels = 4_000_000, pause = () => new Promise((r) => setImmediate(r)) } = {}) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const quant = [], tables = [];
  let p = 2, frame = null, restart = 0, adobe = null;
  for (;;) {
    while (b[p] === 0xff && b[p + 1] === 0xff) p++;
    if (p + 4 > b.length || b[p] !== 0xff) return null;
    const marker = b[p + 1], len = u16(b, p + 2), at = p + 4, end = p + 2 + len;
    if (end > b.length) return null;
    if (marker === 0xdb) {
      for (let q = at; q < end;) { const wide = b[q] >> 4, id = b[q] & 15; quant[id] = wide ? u16(b, q + 1) : b[q + 1]; q += 1 + (wide ? 128 : 64); }
    } else if (marker === 0xc4) {
      for (let q = at; q < end;) {
        const cls = b[q] >> 4, id = b[q] & 15, counts = b.subarray(q + 1, q + 17); let n = 0; for (const c of counts) n += c;
        if (cls === 0) { tables[id] = huffman(counts, b.subarray(q + 17, q + 17 + n)); if (!tables[id]) return null; }
        q += 17 + n;
      }
    } else if (marker === 0xc2) {
      if (b[at] !== 8) return null;
      const comps = []; for (let i = 0; i < b[at + 5]; i++) { const q = at + 6 + i * 3; comps.push({ id: b[q], h: b[q + 1] >> 4, v: b[q + 1] & 15, tq: b[q + 2] }); }
      frame = { height: u16(b, at + 1), width: u16(b, at + 3), comps };
    } else if (marker === 0xdd) restart = u16(b, at);
    else if (marker === 0xee && len >= 14 && b.toString('latin1', at, at + 5) === 'Adobe') adobe = b[at + 11];
    else if (marker === 0xda) {
      if (!frame || !frame.height || !frame.width) return null;
      const n = b[at]; if (n !== frame.comps.length || ![1, 3].includes(n)) return null;
      for (let i = 0; i < n; i++) { const c = frame.comps[i]; if (b[at + 1 + i * 2] !== c.id) return null; c.dc = tables[b[at + 2 + i * 2] >> 4]; if (!c.dc || !quant[c.tq] || !c.h || !c.v) return null; }
      const q = at + 1 + n * 2;
      if (b[q] !== 0 || b[q + 1] !== 0 || b[q + 2] >> 4 !== 0) return null;
      frame.al = b[q + 2] & 15; p = end; break;
    } else if (marker >= 0xc0 && marker <= 0xcf) return null; // 점진형이 아니다
    p = end;
  }
  if (frame.comps.length === 3 && (adobe === 0 || (frame.comps[0].id === 82 && frame.comps[1].id === 71))) return null; // RGB로 저장된 JPEG
  const { comps, al } = frame, hMax = Math.max(...comps.map((c) => c.h)), vMax = Math.max(...comps.map((c) => c.v));
  const single = comps.length === 1; if (single) { comps[0].h = comps[0].v = 1; }
  const hM = single ? 1 : hMax, vM = single ? 1 : vMax;
  const mx = Math.ceil(frame.width / (8 * hM)), my = Math.ceil(frame.height / (8 * vM));
  const width = Math.max(1, Math.floor(frame.width / 8)), height = Math.max(1, Math.floor(frame.height / 8));
  if (width * height > maxPixels) return null;
  for (const c of comps) { c.w = mx * c.h; c.plane = new Uint8Array(c.w * my * c.v); c.pred = 0; }
  let bits = 0, have = 0, ended = false;
  const need = (k) => {
    while (have < k) {
      let x = 0;
      if (!ended) { if (p >= b.length) ended = true; else { x = b[p]; if (x === 0xff) { if (b[p + 1] === 0) p += 2; else { ended = true; x = 0; } } else p++; } }
      bits = ((bits & 0xffff) << 8) | x; have += 8;
    }
  };
  let left = restart;
  for (let row = 0; row < my; row++) {
    if (row % 32 === 31) await pause(); // 작은 서버가 다른 요청에 답할 틈
    for (let col = 0; col < mx; col++) {
      if (restart && left === 0) {
        while (p + 1 < b.length && !(b[p] === 0xff && b[p + 1] >= 0xd0 && b[p + 1] <= 0xd7)) { if (b[p] === 0xff && b[p + 1] !== 0 && b[p + 1] !== 0xff) return null; p++; }
        p += 2; bits = have = 0; ended = false; left = restart; for (const c of comps) c.pred = 0;
      }
      for (const c of comps) for (let v = 0; v < c.v; v++) for (let h = 0; h < c.h; h++) {
        need(16); const e = c.dc[(bits >>> (have - 16)) & 0xffff]; const l = e >> 8, s = e & 255;
        if (!l || s > 15) return null;
        have -= l;
        if (s) { need(s); let d = (bits >>> (have - s)) & ((1 << s) - 1); have -= s; if (d < 1 << (s - 1)) d -= (1 << s) - 1; c.pred += d; }
        const y = (c.pred * (1 << al) * quant[c.tq]) / 8 + 128;
        c.plane[(row * c.v + v) * c.w + col * c.h + h] = y < 0 ? 0 : y > 255 ? 255 : y + 0.5;
      }
      left--;
    }
    if (ended && row < my - 1 && !restart) return null; // 잘린 파일
  }
  const out = Buffer.allocUnsafe(width * height * 3), clamp = (x) => (x < 0 ? 0 : x > 255 ? 255 : x + 0.5);
  const [Y, B, R] = comps;
  for (let y = 0, o = 0; y < height; y++) for (let x = 0; x < width; x++, o += 3) {
    const l = Y.plane[((y * Y.v / vM) | 0) * Y.w + ((x * Y.h / hM) | 0)];
    if (single) { out[o] = out[o + 1] = out[o + 2] = l; continue; }
    const cb = B.plane[((y * B.v / vM) | 0) * B.w + ((x * B.h / hM) | 0)] - 128, cr = R.plane[((y * R.v / vM) | 0) * R.w + ((x * R.h / hM) | 0)] - 128;
    out[o] = clamp(l + 1.402 * cr); out[o + 1] = clamp(l - 0.344136 * cb - 0.714136 * cr); out[o + 2] = clamp(l + 1.772 * cb);
  }
  return { data: out, width, height, channels: 3 };
}
