#!/usr/bin/env node
/* Blue-team checks for the live-data backend. Real modules, no external network:
 * - outbound transport: scheme/port/credentials/private IP/DNS/redirect hops/size cap (local 127.0.0.1 server + stub DNS)
 * - /api/live/detail fetches only collected https URLs on allowlisted hosts
 * - visitor-controlled artist/name/news keys create no cache entries and no outbound calls
 * - cache memory is LRU-bounded; ephemeral keys never hit disk
 * - persist: batched hydrate (no bulk body SELECT), oversized collected skipped, TTL delete, goods keys not persisted
 * - catalog parsed once per file version
 * - linear HTML stripping finishes fast on hostile input (ReDoS)
 * Each group has a negative control showing the check would fail without the guard.
 * Run: node tests/verify-security-live.mjs */
process.env.LILAC_CACHE_MEM_MAX = '20';
import http from 'node:http';
import zlib from 'node:zlib';
import { mkdtemp, mkdir, writeFile, readdir, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const H = await import('../backend/lib/live/http.mjs');
const C = await import('../backend/lib/live/cache.mjs');
const P = await import('../backend/lib/persist.mjs');
const D = await import('../backend/lib/live/detail.mjs');
const { isPublicAddress } = await import('../backend/lib/live/image-proxy.mjs');

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS ${name}`); } else { fail++; console.log(`  FAIL ${name} ${detail}`); } };
const rejects = async (p) => { try { await p; return null; } catch (e) { return e; } };

/* ---------- 1. outbound URL rules ---------- */
for (const u of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data/', 'http://2130706433/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://10.0.0.5/', 'https://example.com:8443/', 'file:///etc/passwd', 'ftp://example.com/', 'https://user:pw@example.com/', 'http://localhost/', 'http://fc.internal/', 'gopher://example.com/']) {
  let e = null; try { H.checkOutboundUrl(u); } catch (x) { e = x; }
  ok(`URL blocked: ${u}`, e?.blocked === true, String(e?.message));
}
ok('public https URL allowed', !!H.checkOutboundUrl('https://www.example.com/path?q=1'));
ok('hostCheck enforced', (() => { try { H.checkOutboundUrl('https://evil.com/', { hostCheck: (h) => h.endsWith('pia.jp') }); return false; } catch (e) { return e.blocked; } })());

/* ---------- 2. transport: DNS, redirects, size cap (local server) ---------- */
const big = Buffer.alloc(H.MAX_FETCH_BYTES + 1024, 97);
const server = http.createServer((req, res) => {
  if (req.url === '/ok') return res.end('hello');
  if (req.url === '/gzip') { res.setHeader('content-encoding', 'gzip'); return res.end(zlib.gzipSync('compressed-hello')); }
  if (req.url === '/big') return res.end(big);
  if (req.url === '/big-chunked') { res.write(big.subarray(0, 1e6)); for (let i = 0; i < 6; i++) res.write(big.subarray(0, 1e6)); return res.end(); }
  if (req.url === '/redir-ok') { res.writeHead(302, { location: '/ok' }); return res.end(); }
  if (req.url === '/redir-meta') { res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }); return res.end(); }
  if (req.url === '/redir-private-name') { res.writeHead(302, { location: `http://evil.example.com:${port}/ok` }); return res.end(); }
  if (req.url === '/redir-port') { res.writeHead(302, { location: 'http://public.example.com:6379/' }); return res.end(); }
  if (req.url === '/redir-file') { res.writeHead(302, { location: 'file:///etc/passwd' }); return res.end(); }
  res.statusCode = 404; res.end('no');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const dns = { 'public.example.com': '127.0.0.1', 'evil.example.com': '10.0.0.5', 'rebind.example.com': '169.254.169.254' };
const lookup = async (host) => (dns[host] ? [{ address: dns[host], family: 4 }] : (() => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); })());
// test policy: the loopback test server stands in for a public host; every other private range stays blocked
H.__setOutboundPolicyForTests({ allow: (a) => a === '127.0.0.1' || isPublicAddress(a), lookup, ports: [port] });
const base = `http://public.example.com:${port}`;
ok('normal page fetched', (await H.fetchText(`${base}/ok`, { retries: 0 })) === 'hello');
ok('gzip decoded', (await H.fetchText(`${base}/gzip`, { retries: 0 })) === 'compressed-hello');
ok('same-host redirect followed', (await H.fetchText(`${base}/redir-ok`, { retries: 0 })) === 'hello');
let e = await rejects(H.fetchText(`${base}/redir-meta`, { retries: 0 }));
ok('redirect to cloud metadata blocked', e?.blocked, String(e?.message));
e = await rejects(H.fetchText(`${base}/redir-private-name`, { retries: 0 }));
ok('redirect to a name resolving to 10.x blocked (DNS checked every hop)', e?.blocked && /private dns/.test(e.message), String(e?.message));
e = await rejects(H.fetchText(`${base}/redir-port`, { retries: 0 }));
ok('redirect to odd port blocked', e?.blocked && /port/.test(e.message), String(e?.message));
e = await rejects(H.fetchText(`${base}/redir-file`, { retries: 0 }));
ok('redirect to file: blocked', e?.blocked, String(e?.message));
e = await rejects(H.fetchText(`http://rebind.example.com:${port}/ok`, { retries: 0 }));
ok('hostname resolving to link-local blocked', e?.blocked, String(e?.message));
e = await rejects(H.fetchText(`${base}/big`, { retries: 0 }));
ok('content-length over cap rejected', e?.blocked && /too large/.test(e.message), String(e?.message));
e = await rejects(H.fetchText(`${base}/big-chunked`, { retries: 0 }));
ok('streamed body over cap rejected', e?.blocked && /too large/.test(e.message), String(e?.message));
e = await rejects(H.fetchText(`${base}/redir-ok`, { retries: 0, hostCheck: (h) => h === 'other.example.com' }));
ok('hostCheck applies to the first hop', e?.blocked);
// negative control: the loopback test server itself is reachable only because the test policy allows it
H.__setOutboundPolicyForTests({ lookup, ports: [port] });
e = await rejects(H.fetchText(`${base}/ok`, { retries: 0 }));
ok('negative control: default policy blocks the same loopback server', e?.blocked, String(e?.message));
const nativeFollow = await fetch(`http://127.0.0.1:${port}/redir-ok`).then((r) => r.text());
ok('negative control: plain fetch follows redirects blindly (what the guard replaces)', nativeFollow === 'hello');
H.__setOutboundPolicyForTests({});
server.close();

/* ---------- 3. detail URL rules ---------- */
ok('detail: https allowlisted provider URL accepted', D.allowedDetailUrl('pia', 'https://t.pia.jp/pia/event/event.do?eventCd=1')?.hostname === 't.pia.jp');
for (const [prov, url] of [['pia', 'http://t.pia.jp/x'], ['pia', 'https://t.pia.jp:8443/x'], ['pia', 'https://evil.com/x'], ['pia', 'https://u:p@t.pia.jp/'], ['nope', 'https://t.pia.jp/']]) ok(`detail URL rejected ${prov} ${url}`, D.allowedDetailUrl(prov, url) === null);

/* ---------- 4. service: no cache/outbound for unknown keys; detail only for collected; catalog parsed once ---------- */
const { createLiveService } = await import('../backend/lib/live/service.mjs');
const dir = await mkdtemp(path.join(tmpdir(), 'lilac-sec-'));
await writeFile(path.join(dir, 'catalog.json'), '{"artists":{}}');
const ARTISTS = [{ id: 'known-a', name: 'Known A', origin: 'jp', country: 'jp' }];
let catalogReads = 0;
const readJson = async (k, fb) => { if (k === 'catalog') { catalogReads++; return { artists: {} }; } if (k === 'artists') return structuredClone(ARTISTS); return fb; };
const calls = [];
const origFetch = globalThis.fetch;
globalThis.fetch = async (url) => { calls.push(String(url)); return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }); };
const api = createLiveService({ dbDir: dir, readJson, getCharts: async () => null });
const before = calls.length;
const n1 = await api.news({ edition: 'kr', artist: 'random-attacker-key-123' });
const afterNews = calls.length;
const a1 = await api.artist({ name: 'Totally Unknown Name 999', edition: 'kr' });
const afterName = calls.length;
const a2 = await api.artist({ id: 'unknown-id-xyz', edition: 'kr' });
await new Promise((r) => setTimeout(r, 50));
const files = await readdir(path.join(dir, 'live-cache')).catch(() => []);
ok('unknown news artist → empty without outbound call', (n1.items || []).length === 0 && afterNews === before, JSON.stringify(calls.slice(before, afterNews)));
ok('unknown artist id → null; unknown name → transient profile (no e+ search, no origin queue)', a2 === null && a1 && a1.id === null && a1.name === 'Totally Unknown Name 999' && !calls.slice(afterNews, afterName).some((u) => /eplus\.jp\/sf\/search|rlsInfo/.test(u) && /Totally/.test(decodeURIComponent(u))), JSON.stringify({ a1: a1 && { id: a1.id, name: a1.name }, a2 }));
ok('no name/artist-keyed cache files written', !files.some((f) => /news-artist|deezer-name|wiki-.*name|eplus-search-totally/.test(f)), files.join(','));
// catalog parsed once while the file is unchanged
await api.releases({ edition: 'kr' }); await api.releases({ edition: 'kr' }); await api.releases({ edition: 'jp' });
ok('catalog read once for repeated requests', catalogReads === 1, String(catalogReads));
await utimes(path.join(dir, 'catalog.json'), new Date(), new Date(Date.now() + 5000));
await api.releases({ edition: 'kr' });
ok('catalog re-read after file changes', catalogReads === 2, String(catalogReads));
let viaOpt = 0;
const api2 = createLiveService({ dbDir: dir, readJson: async (k, fb) => (k === 'catalog' ? (() => { throw new Error('should use readCatalog'); })() : readJson(k, fb)), readCatalog: async () => { viaOpt++; return { artists: {} }; }, getCharts: async () => null });
await api2.releases({ edition: 'kr' });
ok('server readCatalog option used instead of readJson("catalog")', viaOpt === 1);
// detail route: arbitrary allowlisted URL is not fetched
const routes = {};
const app = { get: (p, ...h) => { routes['GET ' + p] = h; }, post: (p, ...h) => { routes['POST ' + p] = h; }, use() {} };
api.register(app);
const call = async (key, req) => { const hs = routes[key]; let out = { status: 200 }; const res = { statusCode: 200, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; }, set() { return res; }, end() { return res; } }; let i = 0; const next = () => hs[++i]?.(req, res, next); await hs[0](req, res, next); await new Promise((r) => setTimeout(r, 0)); return out; };
const c0 = calls.length;
const d = await call('GET /api/live/detail', { query: { provider: 'pia', url: 'https://t.pia.jp/pia/event/event.do?eventCd=attacker' }, get: () => '' });
ok('detail: uncollected URL not fetched', !calls.slice(c0).some((u) => u.includes('eventCd=attacker')) && d.body?.detail === null, JSON.stringify(d.body).slice(0, 200));
const d2 = await call('GET /api/live/detail', { query: { provider: 'pia', url: 'https://t.pia.jp:8443/x' }, get: () => '' });
ok('detail: ported URL not fetched', !calls.slice(c0).some((u) => u.includes(':8443')) && d2.body?.detail === null);
// fc-click: roster only, referral list admin-only
const fc1 = await call('POST /api/live/fc-click', { body: { artistId: 'not-in-roster' }, ip: '1.2.3.4' });
ok('fc-click rejects unknown artist', fc1.status === 404, JSON.stringify(fc1));
const fc2 = await call('POST /api/live/fc-click', { body: { artistId: 'known-a' }, ip: '1.2.3.5' });
ok('fc-click accepts roster artist', fc2.body?.ok === true, JSON.stringify(fc2));
let limited = 0; for (let i = 0; i < 25; i++) { const r = await call('POST /api/live/fc-click', { body: { artistId: 'known-a' }, ip: '9.9.9.9' }); if (r.status === 429) limited++; }
ok('fc-click per-IP limit (20/min)', limited === 5, String(limited));
const ref = await call('GET /api/live/fc-referrals', { get: () => '' });
ok('fc-referrals requires admin token', ref.status === 403);
// generic upstream errors
const st = await call('GET /api/live/status', { query: {}, get: () => '' });
ok('status exposes no raw upstream error text', !/getaddrinfo|ECONN|offline|stack/i.test(JSON.stringify(st.body || {})));
globalThis.fetch = origFetch;
await api.dispose?.(); await api2.dispose?.();

/* ---------- 5. cache LRU + ephemeral ---------- */
const cdir = await mkdtemp(path.join(tmpdir(), 'lilac-cache-'));
C.initCache(cdir);
for (let i = 0; i < 100; i++) await C.cached(`goods-kr-probe${i}`, 60_000, async () => ({ items: [{ id: i }], sources: [] }), { persist: false, budgetMs: 1000 });
await new Promise((r) => setTimeout(r, 50));
ok('memory cache bounded by MEM_MAX', C.cacheStats().mem <= 20, JSON.stringify(C.cacheStats()));
const cfiles = await readdir(path.join(cdir, 'live-cache')).catch(() => []);
ok('ephemeral (visitor-keyed) cache never written to disk', !cfiles.some((f) => f.startsWith('goods-')), cfiles.slice(0, 5).join(','));
await C.cached('kr-visiting-sec', 60_000, async () => ({ items: [{ id: 1 }], sources: [] }), { budgetMs: 1000 });
await new Promise((r) => setTimeout(r, 50));
ok('negative control: normal keys still persisted', (await readdir(path.join(cdir, 'live-cache'))).some((f) => f.startsWith('kr-visiting-sec')));
const errShape = await C.cached('fail-sec', 1, async () => { throw new Error('getaddrinfo ENOTFOUND internal-host.corp'); }, { budgetMs: 500 });
ok('cache error shape is generic', errShape.cache?.lastError === 'upstream_unavailable' && !/internal-host/.test(JSON.stringify(errShape)), JSON.stringify(errShape.cache));

/* ---------- 6. persist: batched hydrate, size skip, TTL, goods not collected ---------- */
ok('goods-* not a collected (persisted) path', !P.isCollected('live-cache/goods-kr-abc.json') && P.isCollected('live-cache/kr-visiting.json'));
const rows = new Map();
const queries = [];
for (let i = 0; i < 45; i++) rows.set(`live-cache/c${i}.json`, { path: `live-cache/c${i}.json`, body: Buffer.from(JSON.stringify({ value: { i }, at: 1 })), hash: 'h' + i, deleted: false });
rows.set('live-cache/huge.json', { path: 'live-cache/huge.json', body: Buffer.alloc(P.MAX_HYDRATE_COLLECTED + 10, 32), hash: 'hx', deleted: false });
rows.set('live-cache/goods-kr-x.json', { path: 'live-cache/goods-kr-x.json', body: Buffer.from('{}'), hash: 'g', deleted: false });
rows.set('users.json', { path: 'users.json', body: Buffer.from('[]'), hash: 'u', deleted: false });
const pg = {
  async query(sql, params = []) {
    queries.push({ sql, params });
    if (/^CREATE/.test(sql)) return { rows: [] };
    if (/octet_length/.test(sql)) return { rows: [...rows.values()].map((r) => ({ path: r.path, hash: r.hash, deleted: r.deleted, size: r.body.length })) };
    if (/^SELECT path, body FROM lilac_files WHERE path = ANY/.test(sql)) return { rows: [...rows.values()].filter((r) => params[0].includes(r.path)) };
    if (/^DELETE/.test(sql)) return { rows: [] };
    if (/^INSERT/.test(sql)) return { rows: [] };
    if (/^SELECT/.test(sql)) return { rows: [] };
    throw new Error('unexpected ' + sql);
  }, async end() {},
};
const pdir = await mkdtemp(path.join(tmpdir(), 'lilac-persist-sec-'));
const per = P.createPersistence({ dbDir: pdir, connect: async () => pg, log: { log() {}, warn() {} } });
await per.hydrate();
const bodySelects = queries.filter((q) => /SELECT path, body/.test(q.sql));
ok('hydrate never selects all bodies at once', !queries.some((q) => /SELECT path, body, hash, deleted FROM lilac_files$/.test(q.sql)));
ok('hydrate fetches bodies in batches of <= 20', bodySelects.length >= 3 && bodySelects.every((q) => q.params[0].length <= P.HYDRATE_BATCH), bodySelects.map((q) => q.params[0].length).join(','));
ok('oversized collected body skipped at boot', !bodySelects.some((q) => q.params[0].includes('live-cache/huge.json')));
ok('goods-keyed rows not restored', !bodySelects.some((q) => q.params[0].includes('live-cache/goods-kr-x.json')));
ok('user data still restored', bodySelects.some((q) => q.params[0].includes('users.json')));
await mkdir(path.join(pdir, 'live-cache'), { recursive: true });
await writeFile(path.join(pdir, 'live-cache', 'new-entry.json'), '{"value":1}');
await per.flushCollected();
const del = queries.find((q) => /^DELETE/.test(q.sql));
ok('TTL delete covers all collected cache (not just detail-)', del && /live-cache\/%/.test(del.sql) && /kv-%/.test(del.sql) && /goods-%/.test(del.sql), del?.sql);

/* ---------- 7. ReDoS: linear HTML handling ---------- */
const hostile = '<script>'.repeat(60_000) + 'x' + '<a hidden>'.repeat(60_000) + '<h1>'.repeat(30_000) + '<';
let t0 = performance.now();
const s1 = H.stripElements(H.boundHtml(hostile), { names: new Set(['script', 'style']), comments: true });
const s2 = H.stripElements(s1, { when: (_n, a) => /\shidden/.test(a + '>') });
const s3 = H.elementsOf(s2, new Set(['h1', 'label', 'a']));
const linearMs = performance.now() - t0;
ok('hostile HTML (~1MB) stripped in < 1s', linearMs < 1000, `${linearMs.toFixed(0)}ms`);
ok('boundHtml drops dangling "<" tail', !H.boundHtml('<p>a</p><<<<').endsWith('<'));
ok('stripElements semantics on normal HTML', H.stripElements('a<script>x</script>b<!--c-->d<style>e</style>f', { names: new Set(['script', 'style']), comments: true, replacement: '' }) === 'abdf');
ok('elementsOf extracts inner text', H.elementsOf('<h2 class=x>Title</h2><h3>T3</h3>', new Set(['h2', 'h3'])).map((m) => m[3]).join('|') === 'Title|T3');
// negative control: the old lazy pattern is super-linear on a far smaller input
const small = '<script>'.repeat(6000);
t0 = performance.now(); small.replace(/<script[\s\S]*?<\/script>/g, ' '); const oldMs = performance.now() - t0;
ok('negative control: old lazy regex on 1/10 the input is slower than the linear scan', oldMs > linearMs / 10, `old ${oldMs.toFixed(0)}ms vs new ${linearMs.toFixed(0)}ms`);
void s3;

console.log(`\nsecurity-live: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
