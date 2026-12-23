#!/usr/bin/env node
/** 사진 줄이기 함수(Vercel)와 백엔드 분리: 주소 형태, 신뢰 목록, 백엔드 호출 횟수, 실패 캐시 금지, 배포 설정.
 * 네트워크·DB 없음. Run: node tests/verify-photo-function.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createPhotoHandler, canonicalPhotoQuery } from '../backend/lib/live/photo-function.mjs';
const sharp = createRequire(new URL('../backend/package.json', import.meta.url))('sharp');
const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
let n = 0; const check = async (name, fn) => { await fn(); n++; console.log('ok', name); };
const A = "https://a.example/img/p.jpg", Q = "https://a.example/img/it's (1).jpg?v=1&x=2", Qh = new URL(Q).href;
const path = (u, w = 480) => `/api/live/img?w=${w}&u=${encodeURIComponent(u)}`;
const call = async (h, url, method = 'GET') => { const r = { headers: {} }, res = { setHeader: (k, v) => { r.headers[k] = v; }, end: (b) => { r.body = b; } }; await h({ method, url }, res); return { ...r, status: res.statusCode }; };
const jpg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#a5c' } }).jpeg().toBuffer();

await check('화면이 만드는 주소만 받는다(순서·덧붙임·중복·다른 표기 거절)', () => {
  assert.deepEqual(canonicalPhotoQuery(path(A).slice(13)), { width: 480, url: A });
  assert.deepEqual(canonicalPhotoQuery(path(Qh).slice(13).replaceAll("'", '%27')), { width: 480, url: Qh });
  const e = encodeURIComponent(A);
  for (const bad of ['', '?', `?u=${e}&w=480`, `?w=480&u=${e}&x=1`, `?w=480&u=${e}&u=${e}`, `?w=0480&u=${e}`, `?w=481&u=${e}`, `?w=480&u=${A}`, `?w=480&u=${e.toLowerCase()}`, '?w=480&u=%', '?w=480&u=abc', `?w=480&u=${encodeURIComponent('https://A.example/img/p.jpg')}`]) assert.equal(canonicalPhotoQuery(bad), null, bad);
});
await check('목록에 있는 공식 사진만 줄이고, 성공만 저장한다', async () => {
  let got = 0, down = false;
  const h = createPhotoHandler({ loadSources: async () => [A], fetcher: async (u, o) => { got++; assert.equal(u, A); assert.equal(o.trusted(A), true); assert.equal(o.trusted(A + '?'), false); if (down) throw Object.assign(new Error('x'), { status: 504 }); return { type: 'image/jpeg', buf: jpg }; } });
  down = true; const bad = await call(h, path(A)); assert.deepEqual([bad.status, bad.headers['cache-control'], bad.headers['cdn-cache-control']], [504, 'no-store', undefined]); down = false;
  const ok = await call(h, path(A)); assert.equal(ok.status, 200); assert.equal(ok.headers['content-type'], 'image/webp'); assert.match(ok.headers['cdn-cache-control'], /max-age=604800/); assert.equal((await sharp(ok.body).metadata()).width, 480);
  const before = got; for (const [u, s] of [[path('https://a.example/img/q.jpg'), 403], [path('http://169.254.169.254/latest'), 403], [path(A, 481), 400], ['/api/photo', 400]]) { const r = await call(h, u); assert.deepEqual([r.status, r.headers['cache-control']], [s, 'no-store'], u); }
  assert.equal((await call(h, path(A), 'POST')).status, 405); const head = await call(h, path(A), 'HEAD'); assert.deepEqual([head.status, head.body], [200, undefined]); assert.equal(got, before);
});
await check('엉뚱한 주소를 몰아 보내도 백엔드에는 20초에 한 번만 묻는다', async () => {
  let lists = 0, t = 0; const h = createPhotoHandler({ now: () => t, loadSources: async () => { lists++; return [A]; }, fetcher: async () => ({ type: 'image/jpeg', buf: jpg }) });
  await Promise.all(Array.from({ length: 50 }, (_, i) => call(h, path('https://a.example/' + i)))); assert.equal(lists, 1);
  t = 21_000; await Promise.all(Array.from({ length: 50 }, (_, i) => call(h, path('https://a.example/' + i)))); assert.equal(lists, 2);
});
await check('목록을 못 받으면 503, 이미 받은 목록은 계속 쓰고, 새 사진은 곧 반영한다', async () => {
  let t = 0, mode = 'down', list = [A]; const h = createPhotoHandler({ now: () => t, loadSources: async () => { if (mode === 'down') throw new Error('x'); return list; }, fetcher: async () => ({ type: 'image/jpeg', buf: jpg }) });
  assert.equal((await call(h, path(A))).status, 503); t = 30_000; mode = 'up'; assert.equal((await call(h, path(A))).status, 200);
  t += 10 * 60_000; mode = 'down'; assert.equal((await call(h, path(A, 160))).status, 200, '백엔드가 잠깐 죽어도 유지');
  const B = 'https://b.example/n.jpg'; t += 30_000; mode = 'up'; list = [B]; assert.equal((await call(h, path(B))).status, 200); assert.equal((await call(h, path(A))).status, 403, '내려간 사진');
});
await check('배포 설정: 너비가 붙은 사진 주소만 함수로, 나머지는 백엔드로', () => {
  const v = JSON.parse(read('vercel.json')), api = v.routes.findIndex((r) => r.src === '/api/(.*)'), img = v.routes.findIndex((r) => r.dest === '/api/photo');
  assert.ok(img >= 0 && img < api); assert.deepEqual(v.routes[img].has, [{ type: 'query', key: 'w' }]); assert.equal(v.routes[img].src, '/api/live/img'); assert.match(v.routes[api].dest, /^https:\/\/lilac-api-/);
  assert.match(v.installCommand, /--prefix backend/); const ig = read('.vercelignore');
  for (const f of ['api/photo.mjs', 'api/package.json', 'backend/package-lock.json', 'backend/lib/live/photo-function.mjs']) assert.ok(ig.includes('!' + f + '\n'), f);
  assert.ok(!/^!(?:api\/index|backend\/(?:server|lib\/\*|\*)|server|db)/m.test(ig), '서버 코드는 올리지 않는다');
  for (const f of ['photo-function', 'photo-thumb', 'progressive-dc', 'image-proxy']) for (const [, m] of read(`backend/lib/live/${f}.mjs`).matchAll(/^import .* from '\.\/(.+?)'/gm)) assert.ok(ig.includes('!backend/lib/live/' + m + '\n'), `${f} → ${m}`);
});
await check('운영 백엔드는 사진을 직접 줄이지 않는다', async () => {
  const { createLiveService } = await import('../backend/lib/live/service.mjs');
  const run = async (env, resize) => {
    const old = { ...process.env }; process.env.NODE_ENV = env; if (resize) process.env.LILAC_PHOTO_RESIZE = resize; else delete process.env.LILAC_PHOTO_RESIZE;
    const { mkdtemp, rm } = await import('node:fs/promises'); const dir = await mkdtemp((await import('node:os')).tmpdir() + '/lilac-pf-'); let calls = 0;
    const svc = createLiveService({ dbDir: dir, readJson: async (k) => (k === 'artists' ? [{ id: 'a', name: 'A', origin: 'jp', country: 'jp', links: { official: { url: 'https://a.example/' } } }] : []), getCharts: async () => ({}),
      portraitCollector: async ({ artistId, officialUrl }) => ({ artistId, status: 'verified', method: 'official-profile', imageUrl: A, sourceUrl: officialUrl, checkedAt: new Date().toISOString() }), artworkFetcher: async () => { calls++; return { type: 'image/jpeg', buf: jpg }; } });
    const routes = new Map(); svc.register({ get: (u, f) => routes.set(u, f), post() {} });
    const go = async (r0, query) => { const r = { status: 200, headers: {} }, res = { set(h, v) { Object.assign(r.headers, typeof h === 'string' ? { [h.toLowerCase()]: v } : h); return res; }, status(s) { r.status = s; return res; }, end: () => res, send(b) { r.body = b; return res; }, json(b) { r.body = b; return res; } }; await routes.get(r0)({ query, headers: {} }, res); return r; };
    try {
      assert.deepEqual((await go('/api/live/photo-sources', {})).body, { urls: [] }); await go('/api/live/portraits', { ids: 'a' });
      assert.deepEqual((await go('/api/live/photo-sources', {})).body, { urls: [A] });
      const small = await go('/api/live/img', { u: A, w: '480' }), after = calls, full = await go('/api/live/img', { u: A });
      return { small: small.status, cache: small.headers['cache-control'], after, full: full.status };
    } finally { const { flushAllKv } = await import('../backend/lib/live/cache.mjs'); await flushAllKv?.(); process.env = old; await rm(dir, { recursive: true, force: true }); }
  };
  assert.deepEqual(await run('production'), { small: 404, cache: 'no-store', after: 0, full: 200 });
  assert.equal((await run('production', '1')).small, 200); assert.equal((await run('test')).small, 200);
});
console.log(`PASS photo function (${n} checks)`); process.exit(0);
