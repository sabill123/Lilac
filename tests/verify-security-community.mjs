#!/usr/bin/env node
/* 블루팀 보안 검증 — 커뮤니티·소셜 모듈(실제 코드, 임시 저장소)과 프런트 도우미(실제 TS 를 변환해 실행).
   네트워크·실제 DB·운영 환경을 쓰지 않는다. 마지막에 원래 코드로 되돌린 '음성 대조'가 같은 검사에서 실패하는지 확인한다. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const results = [];
const check = async (name, fn) => { try { await fn(); results.push([name, true]); } catch (e) { results.push([name, false, e.message]); } };

/* ---------- community module (optionally from a mutated copy) ---------- */
async function loadCommunity(source) {
  if (!source) return import(pathToFileURL(path.join(ROOT, 'backend/lib/community.mjs')).href);
  const tmp = path.join(os.tmpdir(), `lilac-cm-mut-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmp, source);
  try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); }
}
function harness(mod) {
  const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lilac-sec-cm-'));
  const store = new Map();
  const readJson = async (k, fb) => (store.has(k) ? JSON.parse(store.get(k)) : fb);
  const writeJson = async (k, v) => { store.set(k, JSON.stringify(v)); };
  const locks = new Map();
  const withLock = (key, fn) => { const prev = locks.get(key) || Promise.resolve(); const run = prev.then(fn, fn); locks.set(key, run.then(() => {}, () => {})); return run; };
  const users = { a: { id: 'ua', name: '사과' }, b: { id: 'ub', name: '바나나' }, admin: { id: 'uz', name: '운영자' }, sneaky: { id: 'us', name: 'Li\u200Blac 공식' }, bidi: { id: 'ui', name: 'fan\u202Egnp.exe' } };
  const ARTISTS = { mga: { id: 'mga', name: 'Mrs. GREEN APPLE', origin: 'jp' } };
  let now = Date.now();
  const cm = mod.createCommunity({ dbDir, readJson, writeJson, withLock, currentUser: async (req) => users[req.who] || null, artistBrief: async (id) => ARTISTS[id] || null, artistsFor: async () => Object.values(ARTISTS), clock: () => (now += 60_000) });
  const req = (who, body = {}) => ({ who, body, ip: '9.9.9.9' });
  const err = async (p) => { try { await p; return null; } catch (e) { return e; } };
  return { cm, mod, store, req, err, dbDir, imgDir: path.join(dbDir, 'community', 'img') };
}
const png = (n) => { const b = Buffer.alloc(n, 1); Buffer.from([0x89, 0x50, 0x4e, 0x47]).copy(b); return 'data:image/png;base64,' + b.toString('base64'); };

async function communityChecks(mod) {
  const fails = [];
  const c = async (name, fn) => { try { await fn(); } catch (e) { fails.push(`${name}: ${e.message}`); } };

  await c('reserved/impersonating nicknames fall back to "fan"', async () => {
    const h = harness(mod);
    assert.equal(mod.isReservedNick('운영자'), true); assert.equal(mod.isReservedNick('L i l a c'), true); assert.equal(mod.isReservedNick('사과'), false);
    await h.cm.write('mga', h.req('admin', { title: '공지', body: '가짜 공지' }));
    const v = await h.cm.view('mga', 1, h.req('a'));
    assert.equal(v.post.nick, 'fan');
    await h.cm.write('mga', h.req('sneaky', { title: 'x', body: 'y' }));
    assert.equal((await h.cm.view('mga', 2, h.req('a'))).post.nick, 'fan', 'zero-width split "Lilac 공식" is still reserved');
  });
  await c('bidi/zero-width controls removed from titles and nicknames', async () => {
    const h = harness(mod);
    await h.cm.write('mga', h.req('bidi', { title: 'abc\u202E\u200Bdef\u2066', body: 'b\u200Fody' }));
    const v = await h.cm.view('mga', 1, h.req('a'));
    assert.equal(v.post.title, 'abcdef'); assert.equal(v.post.nick, 'fangnp.exe'); assert.equal(v.post.body, 'body');
  });
  await c('image count/size limits and daily budget', async () => {
    const h = harness(mod);
    assert.equal((await h.err(h.cm.write('mga', h.req('a', { title: 't', body: 'b', images: Array.from({ length: 11 }, () => ({ data: png(100) })) }))))?.status, 400, '11 images rejected (limit is 10 per post)');
    assert.equal((await h.err(h.cm.write('mga', h.req('a', { title: 't', body: 'b', images: [{ data: png(1.6 * 1024 * 1024) }] }))))?.code, 'IMAGE_TOO_LARGE', '1.6MB rejected');
    const ok = await h.cm.write('mga', h.req('a', { title: 't', body: 'b', images: [{ data: png(1024) }] }));
    assert.equal(ok.no, 1);
  });
  await c('daily image budget stops a single account', async () => {
    const h = harness(mod);
    let quota = null;
    for (let i = 0; i < 6 && !quota; i++) {
      const imgs = Array.from({ length: 4 }, (_, j) => ({ data: png(1.4 * 1024 * 1024 - i * 10 - j) }));
      const e = await h.err(h.cm.write('mga', h.req('a', { title: 't' + i, body: 'b', images: imgs })));
      if (e?.code === 'IMAGE_QUOTA') quota = e;
      else if (e) throw e;
    }
    assert.ok(quota, 'IMAGE_QUOTA reached within 20MB');
  });
  await c('post delete blanks body/title and unlinks images', async () => {
    const h = harness(mod);
    await h.cm.write('mga', h.req('a', { title: '비밀 제목', body: '전화번호 010-0000-0000', images: [{ data: png(2048) }] }));
    const f = fs.readdirSync(h.imgDir)[0];
    assert.ok(f);
    await h.cm.remove('mga', 1, h.req('a'));
    const b = JSON.parse(h.store.get('community/b-mga'));
    assert.equal(b.posts[0].body, ''); assert.equal(b.posts[0].title, ''); assert.deepEqual(b.posts[0].images, []);
    assert.equal(fs.existsSync(path.join(h.imgDir, f)), false, 'image file removed');
  });
  await c('shared image file survives while another post uses it', async () => {
    const h = harness(mod);
    const data = png(4096);
    await h.cm.write('mga', h.req('a', { title: 'a', body: 'a', images: [{ data }] }));
    await h.cm.write('mga', h.req('b', { title: 'b', body: 'b', images: [{ data }] }));
    const f = fs.readdirSync(h.imgDir)[0];
    await h.cm.remove('mga', 1, h.req('a'));
    assert.ok(fs.existsSync(path.join(h.imgDir, f)), 'still referenced by post 2');
    await h.cm.remove('mga', 2, h.req('b'));
    assert.equal(fs.existsSync(path.join(h.imgDir, f)), false);
  });
  await c('reports must target an existing post', async () => {
    const h = harness(mod);
    assert.equal((await h.err(h.cm.report('mga', 999, h.req('a', { reason: 'spam' }))))?.status, 404);
    await h.cm.write('mga', h.req('a', { title: 't', body: 'b' }));
    assert.deepEqual(await h.cm.report('mga', 1, h.req('b', { reason: 'x' })), { ok: true });
  });
  await c('views are batched, not rewritten per view', async () => {
    const h = harness(mod);
    await h.cm.write('mga', h.req('a', { title: 't', body: 'b' }));
    const before = h.store.get('community/b-mga');
    const v = await h.cm.view('mga', 1, h.req('b'));
    assert.equal(v.post.views, 1, 'pending view visible');
    assert.equal(h.store.get('community/b-mga'), before, 'board file not rewritten by a view');
    await h.cm.flushViews();
    assert.equal(JSON.parse(h.store.get('community/b-mga')).posts[0].views, 1);
  });
  await c('concert share: provider derived from ref host; foreign host loses provider/branding; client id/url dropped', async () => {
    const h = harness(mod);
    const fake = await h.cm.like(h.req('a', { kind: 'concert', ref: 'https://phish.example/login', snap: { title: 'BTS 선예매', provider: 'nol', providerLabel: 'NOL', id: 'real-concert-1', url: 'https://x', fcOnly: true } }));
    const t1 = await h.cm.target(fake.key, h.req('b'));
    assert.equal(t1.verified, false); assert.equal(t1.snap.provider, undefined); assert.equal(t1.snap.id, undefined); assert.equal(t1.snap.fcOnly, undefined); assert.equal(t1.snap.url, undefined);
    const real = await h.cm.like(h.req('a', { kind: 'concert', ref: 'https://tickets.interpark.com/goods/1', snap: { title: '내한', provider: 'eplus' } }));
    const t2 = await h.cm.target(real.key, h.req('b'));
    assert.equal(t2.verified, true); assert.equal(t2.snap.provider, 'nol', 'provider comes from the actual host');
    assert.equal((await h.err(h.cm.like(h.req('a', { kind: 'concert', ref: 'javascript:alert(1)', snap: { title: 'x' } }))))?.code, 'BAD_REF');
    assert.equal((await h.err(h.cm.like(h.req('a', { kind: 'concert', ref: 'https://t.pia.jp:8443/x', snap: { title: 'x' } }))))?.code, 'BAD_REF', 'non-default port rejected');
  });
  await c('track share: Apple page/audio hosts only', async () => {
    const h = harness(mod);
    const r = await h.cm.comment(h.req('a', { kind: 'track', ref: 'Song|Artist', snap: { title: 'Song', appleUrl: 'https://phish.example/apple', preview: 'https://evil.example/a.mp3', artwork: 'https://img.example/a.jpg' }, body: 'hi' }));
    const t = await h.cm.target(r.key, h.req('b'));
    assert.equal(t.snap.appleUrl, undefined); assert.equal(t.snap.preview, undefined); assert.equal(t.snap.artwork, 'https://img.example/a.jpg');
    const r2 = await h.cm.comment(h.req('b', { kind: 'track', ref: 'Song2|Artist', snap: { title: 'Song2', appleUrl: 'https://music.apple.com/jp/album/x', preview: 'https://audio-ssl.itunes.apple.com/a.m4a' }, body: 'ok' }));
    const t2 = await h.cm.target(r2.key, h.req('a'));
    assert.equal(t2.snap.appleUrl, 'https://music.apple.com/jp/album/x'); assert.equal(t2.snap.preview, 'https://audio-ssl.itunes.apple.com/a.m4a');
  });
  await c('likes rate-limited per minute but quick toggle allowed', async () => {
    const h = harness(mod);
    const tg = { kind: 'release', ref: 'r1', snap: { title: 'Album' } };
    await h.cm.like(h.req('a', tg)); await h.cm.like(h.req('a', tg));
    let limited = null;
    for (let i = 0; i < 40 && !limited; i++) limited = (await h.err(h.cm.like(h.req('a', tg))));
    assert.equal(limited?.status, 429);
  });
  await c('purgeUser removes likes and votes of a deleted account', async () => {
    const h = harness(mod);
    await h.cm.write('mga', h.req('a', { title: 't', body: 'b' }));
    await h.cm.vote('mga', 1, h.req('b', { v: 1 }));
    const l = await h.cm.like(h.req('b', { kind: 'release', ref: 'r9', snap: { title: 'A' } }));
    const out = await h.cm.purgeUser('ub');
    assert.deepEqual(out, { likes: 1, votes: 1 });
    assert.equal((await h.cm.target(l.key, h.req('a'))).likes, 0);
    assert.equal((await h.cm.view('mga', 1, h.req('a'))).post.up, 0);
    assert.ok(!h.store.get('community/v-mga').includes('ub'));
  });
  return fails;
}

/* ---------- frontend helpers (actual TS, transpiled) ---------- */
const compile = (src) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function loadTs(rel, deps, ctx, source) {
  const exports = {};
  vm.runInContext(`(function(exports,require){${compile(source ?? fs.readFileSync(path.join(ROOT, rel), 'utf8'))}\n})`, ctx)(exports, (n) => { if (n in deps) return deps[n]; if (n.endsWith('.css')) return {}; throw new Error(`${rel}: unexpected import ${n}`); });
  return exports;
}
function frontendChecks(sources = {}) {
  const fails = [];
  const c = (name, fn) => { try { fn(); } catch (e) { fails.push(`${name}: ${e.message}`); } };
  const ctx = vm.createContext({ console, URL, URLSearchParams, Date, Intl, document: { documentElement: {} }, location: { protocol: 'https:' } });
  const i18n = loadTs('frontend/src/app/i18n.ts', {}, ctx);
  const ui = loadTs('frontend/src/app/ui.ts', { './i18n': i18n }, ctx, sources.ui);
  c('esc escapes single quotes', () => assert.equal(ui.esc(`a'b"<`), 'a&#39;b&quot;&lt;'));
  const fanclub = loadTs('frontend/src/app/fanclub.ts', { './ui': ui, './i18n': i18n, './state': { buyerCurrency: () => 'KRW', state: {} }, './name-reading': { cityReading: (x) => x, prefectureKo: (x) => x }, './fcguide': { platformOf: () => '', clubName: (x) => x, PLATFORM_NAME: {} } }, ctx, sources.fanclub);
  c('withUtm refuses javascript:/data: and garbage', () => {
    assert.equal(fanclub.withUtm('javascript:alert(1)//https://x', 'c'), '');
    assert.equal(fanclub.withUtm('data:text/html,hi', 'c'), '');
    assert.equal(fanclub.withUtm('not a url', 'c'), '');
    assert.match(fanclub.withUtm('https://fc.example.jp/join', 'c'), /^https:\/\/fc\.example\.jp\/join\?utm_source=lilac/);
  });
  const assistance = loadTs('frontend/src/app/assistance.ts', { './i18n': i18n }, ctx, sources.assistance);
  c('assist: address-bar URL is hostname text until confirmed', () => {
    const untrusted = assistance.assistanceHtml({ kind: 'purchase', artistName: 'X', title: 'Y', url: 'https://phish.example/a', sourceTrusted: false });
    assert.doesNotMatch(untrusted, /<a href="https:\/\/phish\.example/); assert.match(untrusted, /phish\.example/);
    const trusted = assistance.assistanceHtml({ kind: 'fanclub', artistName: 'X', title: 'Y', url: 'https://fc.example.jp/' });
    assert.match(trusted, /<a href="https:\/\/fc\.example\.jp\/"/);
  });
  // shared concert: never reuse snapshot id, unverified links become "external"
  const registry = new Map(); let opened = null;
  const trackDeps = {
    './_safety': { safeExternal: (u) => u }, '../../api': { api: async () => ({ key: 'cabc', kind: 'concert', ref: 'https://phish.example/x', verified: false, snap: { id: 'real-1', title: 'T', provider: 'nol', url: 'https://other' } }) },
    '../i18n': i18n, '../ui': ui, '../cm-i18n': { ct: (k) => k }, '../cards': { concertRegistry: { set: (k, v) => registry.set(k, v) }, openConcert: (id) => { opened = id; } },
    '../player': { playList() {}, markPlaying() {} }, '../social': {},
  };
  const track = loadTs('frontend/src/app/pages/track.ts', trackDeps, ctx, sources.track);
  return track.renderSharedConcert({ innerHTML: '' }, () => true, 'cabc').then(() => {
    c('shared concert uses shared- id and external provider', () => {
      assert.equal(opened, 'shared-cabc'); assert.ok(!registry.has('real-1'));
      const sc = registry.get('shared-cabc'); assert.equal(sc.provider, 'external'); assert.equal(sc.url, 'https://phish.example/x');
    });
    return fails;
  });
}

/* ---------- run real code ---------- */
const mod = await loadCommunity();
const cmFails = await communityChecks(mod);
const feFails = await frontendChecks();
for (const f of [...cmFails, ...feFails]) results.push([f, false]);
const ok = cmFails.length === 0 && feFails.length === 0;
console.log(ok ? 'PASS real code: community + frontend security checks' : 'FAIL real code:\n  ' + [...cmFails, ...feFails].join('\n  '));

/* ---------- negative controls: reverting each fix must be caught ---------- */
const cmSrc = fs.readFileSync(path.join(ROOT, 'backend/lib/community.mjs'), 'utf8');
const CM_MUT = {
  'reserved nick check removed': ['return isReservedNick(n) ? \'fan\' : n;', 'return n;'],
  'bidi stripping removed': ['.replace(INVISIBLE, \'\')', ''],
  'image size back to 3MB': ['const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;', 'const MAX_IMAGE_BYTES = 3 * 1024 * 1024;'],
  'no daily image budget': ["if (used + buf.length > DAILY_IMAGE_BYTES) throw", "if (false) throw"],
  'delete keeps body': ["p.title = ''; p.body = ''; p.images = [];", ''],
  'client provider trusted': ['if (prov) out.provider = prov; else {', 'if (true) {} else {'],
  'any appleUrl accepted': ["if (field === 'appleUrl') return APPLE_PAGE.test(h) ? v : null;", ''],
  'report target not checked': ["if (!b.posts.some((p) => p.no === n && !p.del)) throw fail(404, 'NO_POST', '없는 글입니다');", ''],
  'views written per request': ['if (counted) queueView(boardId, n);', 'if (counted) { queueView(boardId, n); await flushViews(boardId); }'],
};
const controls = [];
for (const [name, [a, b]] of Object.entries(CM_MUT)) {
  if (!cmSrc.includes(a)) { controls.push([name, 'anchor missing']); continue; }
  const m = await loadCommunity(cmSrc.split(a).join(b));
  const f = await communityChecks(m);
  controls.push([name, f.length ? 'caught' : 'MISSED']);
}
const feSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const FE_MUT = {
  'esc without single quote': ['ui', 'frontend/src/app/ui.ts', ".replace(/'/g, '&#39;')", ''],
  'withUtm without protocol gate (both layers)': ['fanclub', 'frontend/src/app/fanclub.ts', [["if (!/^https?:$/.test(u.protocol) || u.username || u.password) return '';", ''], ['return safeHref(u.href, false);', 'return u.href;']]],
  'assist link not gated': ['assistance', 'frontend/src/app/assistance.ts', "if (!trusted) {", 'if (false) {'],
  'shared concert reuses snap id': ['track', 'frontend/src/app/pages/track.ts', 'id: `shared-${r.key}`', 'id: (r.snap.id || `shared-${r.key}`)'],
};
for (const [name, [key, rel, a, b]] of Object.entries(FE_MUT)) {
  let src = feSrc(rel);
  const pairs = Array.isArray(a) ? a : [[a, b]];
  if (pairs.some(([x]) => !src.includes(x))) { controls.push([name, 'anchor missing']); continue; }
  for (const [x, y] of pairs) src = src.split(x).join(y);
  const f = await frontendChecks({ [key]: src });
  controls.push([name, f.length ? 'caught' : 'MISSED']);
}
for (const [n, r] of controls) console.log(`  ${r === 'caught' ? 'ok  ' : 'BAD '} negative control: ${n} -> ${r}`);
const allCaught = controls.every(([, r]) => r === 'caught');
console.log(`${ok && allCaught ? 'PASS' : 'FAIL'} security-community: 13 community/frontend checks ${ok ? 'passed' : 'failed'}, negative controls ${controls.filter(([, r]) => r === 'caught').length}/${controls.length} caught`);
process.exit(ok && allCaught ? 0 : 1);
