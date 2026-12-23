#!/usr/bin/env node
/** 공식 사진 줄이기: 크기·형식·메모리 한도, 1/8 밑그림 해석, 대기열·중복 요청, 주소 신뢰 범위.
 * 네트워크·DB 없음. Run: node tests/verify-photo-thumb.mjs */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { THUMB_WIDTHS, MAX_THUMB_SOURCE, thumbWidth, resizePhoto, createThumbs } from '../backend/lib/live/photo-thumb.mjs';
import { progressiveDcPreview } from '../backend/lib/live/progressive-dc.mjs';
const sharp = createRequire(new URL('../backend/package.json', import.meta.url))('sharp');
let n = 0; const check = async (name, fn) => { await fn(); n++; console.log('ok', name); };
/* 색이 다른 네 구역 + 부드러운 명암 */
const scene = async (w, h) => {
  const px = Buffer.alloc(w * h * 3), C = [[210, 60, 50], [40, 150, 90], [50, 80, 200], [230, 200, 70]];
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 3) { const c = C[(y >= h / 2 ? 2 : 0) + (x >= w / 2 ? 1 : 0)], k = .7 + .3 * Math.sin(x / 97) * Math.cos(y / 71); px[o] = c[0] * k; px[o + 1] = c[1] * k; px[o + 2] = c[2] * k; }
  return sharp(px, { raw: { width: w, height: h, channels: 3 } });
};
const diff = async (a, b, w, h) => { const [x, y] = await Promise.all([a, b].map((i) => i.resize(w, h, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer())); let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]); return s / x.length; };

await check('너비는 정해 둔 네 가지만', () => { assert.deepEqual(THUMB_WIDTHS.map(String).map(thumbWidth), THUMB_WIDTHS); for (const v of ['', '0', '161', '99999', '480px', ['480', '160'], null, undefined, NaN]) assert.equal(thumbWidth(v), null, String(v)); });
await check('일반 JPEG: 너비별 webp, 확대하지 않는다', async () => {
  const made = await resizePhoto(await (await scene(1200, 800)).jpeg().toBuffer(), THUMB_WIDTHS);
  for (const [w, t] of made) { const m = await sharp(t.buf).metadata(); assert.equal(m.format, 'webp'); assert.equal(m.width, Math.min(w, 1200)); assert.ok(Math.abs(m.height - m.width / 1.5) <= 1); }
});
for (const [name, opt] of [['4:4:4', { chromaSubsampling: '4:4:4' }], ['4:2:0', { chromaSubsampling: '4:2:0' }]]) await check(`점진형 ${name}: 1/8 밑그림이 정식 변환과 같은 그림`, async () => {
  for (const [w, h] of [[1601, 1203], [2048, 1024], [1000, 1777]]) {
    const src = await (await scene(w, h)).jpeg({ progressive: true, quality: 90, ...opt }).toBuffer(); const r = await progressiveDcPreview(src);
    assert.ok(r, `${w}x${h}`); assert.deepEqual([r.width, r.height], [Math.floor(w / 8), Math.floor(h / 8)]);
    const d = await diff(sharp(src), sharp(r.data, { raw: { width: r.width, height: r.height, channels: 3 } }), 100, 80); assert.ok(d < 4, `${w}x${h} 평균 차이 ${d.toFixed(2)}`);
  }
});
await check('점진형이 아니거나 깨진 파일은 null, 멈추지 않는다', async () => {
  assert.equal(await progressiveDcPreview(await (await scene(400, 300)).jpeg({ progressive: false }).toBuffer()), null);
  const good = await (await scene(1600, 1200)).jpeg({ progressive: true }).toBuffer();
  for (const cut of [0, 2, 3, 10, 200, 600, 900]) assert.equal(await progressiveDcPreview(good.subarray(0, cut)), null, 'cut ' + cut);
  assert.equal(await progressiveDcPreview(good, { maxPixels: 100 }), null);
  for (let seed = 1; seed < 60; seed++) { const bad = Buffer.from(good); for (let i = 0; i < 12; i++) bad[(seed * 7919 + i * 104729) % Math.min(bad.length, 4000)] ^= seed * 37 + i; await progressiveDcPreview(bad); }
});
await check('초대형 점진형 JPEG: 전체를 풀지 않고 처리(메모리 증가 200MB 미만)', async () => {
  const base = await sharp({ create: { width: 7200, height: 5600, channels: 3, background: '#a33' } }).jpeg({ progressive: true }).toBuffer();
  const before = process.resourceUsage().maxRSS; const made = await resizePhoto(base, THUMB_WIDTHS); const grew = (process.resourceUsage().maxRSS - before) / 1024;
  assert.equal((await sharp(made.get(1600).buf).metadata()).width, 900, '밑그림은 1/8'); assert.ok(grew < 200, `RSS +${grew.toFixed(0)}MB`);
});
await check('전부 풀어야 하는 초대형 webp는 거절(413)', async () => { const big = await sharp({ create: { width: 6400, height: 5000, channels: 3, background: '#333' } }).webp({ effort: 0 }).toBuffer(); await assert.rejects(resizePhoto(big, [160]), (e) => e.status === 413); });
await check('같은 원본은 한 번만 받고, 큰 원본은 네 너비를 한꺼번에, 한 번에 한 장씩', async () => {
  let calls = [], live = 0, peak = 0, release; const gate = new Promise((r) => { release = r; });
  const t = createThumbs({ fetcher: async (u, o) => { calls.push(u); assert.equal(o.maxBytes, MAX_THUMB_SOURCE); live++; peak = Math.max(peak, live); await gate; live--; return { type: 'image/jpeg', buf: Buffer.alloc(u.includes('big') ? 3e6 : 1000) }; }, resize: async (b, ws) => new Map(ws.map((w) => [w, { type: 'image/webp', buf: Buffer.alloc(w) }])) });
  const jobs = [t.get('a', 160), t.get('a', 480), t.get('a', 160), t.get('big', 160), t.get('c', 160), t.get('d', 160)]; await new Promise((r) => setTimeout(r, 5)); assert.equal(peak, 1); release();
  const got = await Promise.all(jobs); assert.deepEqual(got.map((x) => x.buf.length), [160, 480, 160, 160, 160, 160]); assert.deepEqual(calls.sort(), ['a', 'big', 'c', 'd']);
  await t.get('big', 1600); assert.equal(calls.length, 4, '큰 원본을 다시 받았다'); assert.equal(t.stats().active, 0);
});
await check('실패는 저장하지 않고, 줄이 차면 503, 보관량 한도를 지킨다', async () => {
  let fail = true; const t = createThumbs({ fetcher: async () => { if (fail) throw Object.assign(new Error('x'), { status: 504 }); return { type: 'image/png', buf: Buffer.alloc(10) }; }, resize: async (b, ws) => new Map(ws.map((w) => [w, { type: 'image/webp', buf: Buffer.alloc(50) }])), maxItems: 3 });
  await assert.rejects(t.get('a', 160), (e) => e.status === 504); fail = false; assert.equal((await t.get('a', 160)).buf.length, 50);
  for (const u of 'bcdef') await t.get(u, 160); assert.deepEqual([t.stats().items, t.stats().bytes], [3, 150]);
  const s = createThumbs({ fetcher: async () => ({ type: 'image/svg+xml', buf: Buffer.from('<svg/>') }) }); await assert.rejects(s.get('a', 160), (e) => e.status === 415);
  const q = createThumbs({ fetcher: () => new Promise(() => {}), maxQueue: 2, workers: 1 }); q.get('1', 160); q.get('2', 160); q.get('3', 160); await assert.rejects(q.get('4', 160), (e) => e.status === 503);
});
await check('경로: 저장된 공식 사진과 문자까지 같은 주소만, 실패는 캐시 금지', async () => {
  const { createLiveService } = await import('../backend/lib/live/service.mjs'); const { flushAllKv } = await import('../backend/lib/live/cache.mjs');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lilac-thumb-')), P = 'https://artist-a.example/img/p.jpg', jpg = await (await scene(1200, 800)).jpeg().toBuffer(); let calls = 0, down = false;
  const svc = createLiveService({ dbDir: dir, readJson: async (k) => (k === 'artists' ? [{ id: 'a', name: 'A', origin: 'jp', country: 'jp', links: { official: { url: 'https://artist-a.example/' } } }] : []), getCharts: async () => ({}),
    portraitCollector: async ({ artistId, officialUrl }) => ({ artistId, status: 'verified', method: 'official-profile', imageUrl: P, sourceUrl: officialUrl, checkedAt: new Date().toISOString() }),
    artworkFetcher: async () => { calls++; if (down) throw Object.assign(new Error('x'), { status: 504 }); return { type: 'image/jpeg', buf: jpg }; } });
  const routes = new Map(); svc.register({ get: (u, f) => routes.set(u, f), post() {} });
  const go = async (route, query) => { const r = { status: 200, headers: {}, body: null }, res = { set(h) { Object.assign(r.headers, h); return res; }, status(s) { r.status = s; return res; }, end() { return res; }, send(b) { r.body = b; return res; }, json(b) { r.body = b; return res; } }; await routes.get(route)({ query }, res); return r; };
  try {
    assert.equal((await go('/api/live/img', { u: P, w: '480' })).status, 403, '확인 전 사진'); await go('/api/live/portraits', { ids: 'a' });
    down = true; const bad = await go('/api/live/img', { u: P, w: '160' }); assert.deepEqual([bad.status, bad.headers['cache-control']], [504, 'no-store']); down = false;
    const ok = await go('/api/live/img', { u: P, w: '480' }); assert.equal(ok.status, 200); assert.equal(ok.headers['content-type'], 'image/webp'); assert.match(ok.headers['cdn-cache-control'], /max-age=604800/); assert.equal((await sharp(ok.body).metadata()).width, 480); assert.ok(ok.body.length < jpg.length);
    const before = calls; for (const w of ['481', '', '0', '1e3']) assert.equal((await go('/api/live/img', { u: P, w })).status, 400, 'w=' + w);
    for (const u of [P + '?x=1', 'https://artist-a.example/img/q.jpg', 'http://artist-a.example/img/p.jpg']) assert.equal((await go('/api/live/img', { u, w: '480' })).status, 403, u);
    assert.equal((await go('/api/live/img', { u: 'https://is1-ssl.mzstatic.com/a.jpg', w: '480' })).status, 403, '허용 호스트라도 공식 사진이 아니면 줄이지 않는다'); assert.equal(calls, before);
  } finally { await flushAllKv?.(); await rm(dir, { recursive: true, force: true }); }
});
console.log(`PASS photo thumb (${n} checks)`); process.exit(0);
