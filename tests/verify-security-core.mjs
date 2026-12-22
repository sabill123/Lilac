#!/usr/bin/env node
/** Blue-team regression: boots the real backend/server.mjs in production mode on a temp port with an
 * isolated temporary DB (background jobs off, no DATABASE_URL, no network-calling routes exercised) and
 * attacks it: forwarded-IP rotation brute force, oversized/gzip bodies, per-IP rate limits, SSE caps,
 * hashed sessions at rest + legacy-token migration, health/header hygiene and the optional origin lock.
 * LILAC_TRUST_PROXY=1 simulates the direct-to-origin case where X-Forwarded-For is attacker-controlled. */
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const freePort = async () => { const s = net.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; await new Promise((r) => s.close(r)); return p; };
const hashKey = (t) => 'sha256:' + createHash('sha256').update(t).digest('hex');
let passed = 0; const failures = [];
const check = async (name, fn) => { try { await fn(); passed++; console.log('PASS', name); } catch (e) { failures.push(name); console.log('FAIL', name, '\n  ', e.message); } };

async function boot(env = {}, seed) {
  const dir = await mkdtemp(path.join(tmpdir(), 'lilac-seccore-'));
  if (seed) await seed(dir);
  const port = await freePort();
  const base = { ...process.env };
  delete base.DATABASE_URL; delete base.LILAC_ADMIN_TOKEN; delete base.LILAC_EDGE_SECRET;
  const child = spawn(process.execPath, ['backend/server.mjs'], { env: { ...base, PORT: String(port), NODE_ENV: 'production', LILAC_DB_DIR: dir, LILAC_DISABLE_BACKGROUND: '1', LILAC_TRUST_PROXY: '1', LILAC_API_RATE_PER_MIN: '120', LILAC_OUTBOUND_RATE_PER_MIN: '30', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', (x) => log += x); child.stderr.on('data', (x) => log += x);
  const req = async (route, { method = 'GET', body, raw, token, ip, headers = {} } = {}) => {
    const h = { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}), ...headers };
    const res = await fetch(`http://127.0.0.1:${port}${route}`, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, headers: res.headers, data };
  };
  for (let n = 0; n < 150; n++) { try { if ((await req('/api/health')).status === 200 && /backend v/.test(log)) break; } catch {} if (child.exitCode != null) throw Error(log); await new Promise((r) => setTimeout(r, 100)); }
  const stop = async () => { child.kill('SIGTERM'); await Promise.race([once(child, 'exit'), new Promise((r) => setTimeout(r, 6000))]); if (child.exitCode == null) child.kill('SIGKILL'); await rm(dir, { recursive: true, force: true }); };
  return { req, dir, port, stop, log: () => log };
}

/* ---------- server 1: legacy session seeded before boot ---------- */
const legacyToken = randomUUID();
const legacyUser = { id: randomUUID(), email: 'legacy@example.test', name: 'Legacy', pw: 'scrypt$0$0$0$00$00', language: 'ko', createdAt: new Date().toISOString(), plan: { tier: 'free' }, credits: 0, paymentMethods: [], addresses: [] };
const s1 = await boot({}, async (dir) => {
  await writeFile(path.join(dir, 'users.json'), JSON.stringify([legacyUser]));
  await writeFile(path.join(dir, 'sessions.json'), JSON.stringify({ [legacyToken]: { userId: legacyUser.id, at: new Date().toISOString() } }));
});
try {
  await check('health exposes no memory gauge', async () => { const r = await s1.req('/api/health'); assert.equal(r.status, 200); assert.equal('rssMb' in r.data, false); assert.equal(r.data.ok, true); });
  await check('API security headers', async () => {
    const r = await s1.req('/api/time');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.match(r.headers.get('content-security-policy') || '', /default-src 'none'.*frame-ancestors 'none'/);
    assert.match(r.headers.get('strict-transport-security') || '', /max-age=31536000/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  });

  await check('legacy raw session migrated to hash at boot and still logs in', async () => {
    const stored = JSON.parse(await readFile(path.join(s1.dir, 'sessions.json'), 'utf8'));
    assert.equal(Object.hasOwn(stored, legacyToken), false, 'raw token must not remain at rest');
    assert.ok(Object.hasOwn(stored, hashKey(legacyToken)));
    const me = await s1.req('/api/me', { token: legacyToken });
    assert.equal(me.data.user?.id, legacyUser.id);
  });
  await check('negative control: presenting the stored hash itself is not a credential', async () => {
    const me = await s1.req('/api/me', { token: hashKey(legacyToken) });
    assert.equal(me.data.user, null);
  });

  // Victim account for brute force
  const victim = await s1.req('/api/auth/signup', { method: 'POST', ip: '198.51.100.1', body: { email: 'victim@example.test', name: 'V', password: 'correct-horse-battery' } });
  await check('signup works and session is hashed at rest', async () => {
    assert.equal(victim.status, 200);
    const stored = JSON.parse(await readFile(path.join(s1.dir, 'sessions.json'), 'utf8'));
    assert.equal(Object.hasOwn(stored, victim.data.token), false);
    assert.ok(Object.keys(stored).every((k) => k.startsWith('sha256:')));
  });

  await check('rotating X-Forwarded-For cannot brute force one account (account-wide cap)', async () => {
    const statuses = [];
    for (let i = 0; i < 24; i++) statuses.push((await s1.req('/api/auth/login', { method: 'POST', ip: `203.0.113.${i + 1}`, body: { email: 'victim@example.test', password: 'guess-' + i } })).status);
    // Control: each IP was used once, so the per-IP and IP+email limits never applied to the first 20.
    assert.deepEqual(statuses.slice(0, 20), Array(20).fill(401), 'first 20 guesses reach password check: ' + statuses.join(','));
    assert.ok(statuses.slice(20).every((x) => x === 429), 'after 20 account failures every new IP is refused: ' + statuses.join(','));
    const right = await s1.req('/api/auth/login', { method: 'POST', ip: '192.0.2.200', body: { email: 'victim@example.test', password: 'correct-horse-battery' } });
    assert.equal(right.status, 429, 'locked account is not guessable even with the right password from a fresh IP');
  });
  await check('negative control: other accounts unaffected by the victim lock', async () => {
    const r = await s1.req('/api/auth/login', { method: 'POST', ip: '192.0.2.201', body: { email: 'nobody@example.test', password: 'whatever-pass' } });
    assert.equal(r.status, 401);
  });

  await check('per-IP login limit 10/min', async () => {
    const st = [];
    for (let i = 0; i < 12; i++) st.push((await s1.req('/api/auth/login', { method: 'POST', ip: '198.51.100.77', body: { email: `n${i}@example.test`, password: 'whatever-pass' } })).status);
    assert.ok(st.slice(0, 10).every((x) => x === 401) && st.slice(10).every((x) => x === 429), st.join(','));
  });

  await check('signup capped at 10 created accounts per IP per hour', async () => {
    const st = [];
    for (let i = 0; i < 12; i++) st.push((await s1.req('/api/auth/signup', { method: 'POST', ip: '198.51.100.50', body: { email: `spam${i}@example.test`, name: 'S', password: 'spam-password-123' } })).status);
    assert.deepEqual(st, [...Array(10).fill(200), 429, 429]);
    const other = await s1.req('/api/auth/signup', { method: 'POST', ip: '198.51.100.51', body: { email: 'other@example.test', name: 'O', password: 'other-password-123' } });
    assert.equal(other.status, 200, 'control: another IP can still sign up');
  });

  await check('at most 10 concurrent sessions per account', async () => {
    const tok = [];
    for (let i = 0; i < 12; i++) { const r = await s1.req('/api/auth/login', { method: 'POST', ip: `100.64.0.${i + 1}`, body: { email: 'other@example.test', password: 'other-password-123' } }); assert.equal(r.status, 200); tok.push(r.data.token); }
    const stored = JSON.parse(await readFile(path.join(s1.dir, 'sessions.json'), 'utf8'));
    const users = JSON.parse(await readFile(path.join(s1.dir, 'users.json'), 'utf8'));
    const id = users.find((u) => u.email === 'other@example.test').id;
    assert.ok(Object.values(stored).filter((v) => v.userId === id).length <= 10);
    assert.equal((await s1.req('/api/me', { token: tok.at(-1) })).data.user?.id, id, 'newest session valid');
    assert.equal((await s1.req('/api/me', { token: tok[0] })).data.user, null, 'oldest session evicted');
  });

  await check('oversized JSON body rejected without crashing (64kb default)', async () => {
    let status = 0;
    try { status = (await s1.req('/api/auth/login', { method: 'POST', ip: '198.51.100.90', raw: JSON.stringify({ email: 'x'.repeat(25 * 1024 * 1024), password: 'x' }), headers: { 'Content-Type': 'application/json' } })).status; } catch { status = -1; }
    assert.ok(status === 413 || status === -1, 'got ' + status);
    assert.equal((await s1.req('/api/health')).status, 200);
  });
  await check('gzip-compressed body refused (no decompression bomb)', async () => {
    const r = await s1.req('/api/contact', { method: 'POST', ip: '198.51.100.91', raw: gzipSync(Buffer.alloc(1024 * 1024, 32)), headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' } });
    assert.equal(r.status, 415);
  });
  await check('anonymous community post refused before buffering a large body', async () => {
    const r = await s1.req('/api/community/b/free', { method: 'POST', ip: '198.51.100.92', raw: JSON.stringify({ title: 't', body: 'x'.repeat(2 * 1024 * 1024) }), headers: { 'Content-Type': 'application/json' } }).catch(() => ({ status: -1 }));
    assert.ok(r.status === 401 || r.status === -1, 'got ' + r.status);
  });
  await check('authenticated community post still bounded (8mb)', async () => {
    const login = await s1.req('/api/auth/login', { method: 'POST', ip: '100.64.1.1', body: { email: 'other@example.test', password: 'other-password-123' } });
    let status = 0;
    try { status = (await s1.req('/api/community/b/free', { method: 'POST', token: login.data.token, ip: '100.64.1.1', raw: JSON.stringify({ title: 't', body: 'x'.repeat(9 * 1024 * 1024) }), headers: { 'Content-Type': 'application/json' } })).status; } catch { status = -1; }
    assert.ok(status === 413 || status === -1, 'got ' + status);
  });

  await check('global API limit 120/min per IP, other IPs unaffected', async () => {
    const st = [];
    for (let i = 0; i < 125; i++) st.push((await s1.req('/api/time', { ip: '198.51.100.10' })).status);
    assert.ok(st.slice(0, 120).every((x) => x === 200), 'first 120 allowed');
    assert.ok(st.slice(120).every((x) => x === 429), 'then 429');
    assert.equal((await s1.req('/api/time', { ip: '198.51.100.11' })).status, 200, 'control: different IP');
  });
  await check('IPv6 rotation inside one /64 shares a single bucket', async () => {
    const st = [];
    for (let i = 0; i < 125; i++) st.push((await s1.req('/api/time', { ip: `2001:db8:1:2::${(i + 1).toString(16)}` })).status);
    assert.ok(st.slice(120).every((x) => x === 429), st.slice(115).join(','));
    assert.equal((await s1.req('/api/time', { ip: '2001:db8:1:3::1' })).status, 200, 'control: neighbouring /64');
  });
  await check('outbound-calling routes limited to 30/min per IP', async () => {
    const st = [];
    for (let i = 0; i < 32; i++) st.push((await s1.req('/api/youtube/stats?ids=not-a-video-id', { ip: '198.51.100.20' })).status);
    assert.ok(st.slice(0, 30).every((x) => x === 400), 'invalid ids rejected without fetching: ' + st.join(','));
    assert.ok(st.slice(30).every((x) => x === 429));
  });

  /* 13번째는 바로 거절된다. 15초 넘은 연결과 맞바꾸는 동작은 verify-traffic-guard 가 시계를 돌려 가며 본다 */
  await check('SSE capped at 12 concurrent streams per IP', async () => {
    const open = [];
    try {
      for (let i = 0; i < 12; i++) { const r = await fetch(`http://127.0.0.1:${s1.port}/api/live/stream`, { headers: { 'X-Forwarded-For': '198.51.100.30' } }); assert.equal(r.status, 200); open.push(r); }
      const fourth = await fetch(`http://127.0.0.1:${s1.port}/api/live/stream`, { headers: { 'X-Forwarded-For': '198.51.100.30' } });
      assert.equal(fourth.status, 503); await fourth.text();
      const other = await fetch(`http://127.0.0.1:${s1.port}/api/live/stream`, { headers: { 'X-Forwarded-For': '198.51.100.31' } });
      assert.equal(other.status, 200, 'control: another IP'); open.push(other);
    } finally { for (const r of open) await r.body?.cancel().catch(() => {}); }
    await new Promise((r) => setTimeout(r, 300));
    const again = await fetch(`http://127.0.0.1:${s1.port}/api/live/stream`, { headers: { 'X-Forwarded-For': '198.51.100.30' } });
    assert.equal(again.status, 200, 'slots released after disconnect'); await again.body?.cancel().catch(() => {});
  });

  await check('no account email written to logs', async () => {
    assert.doesNotMatch(s1.log(), /victim@example\.test|other@example\.test/);
  });
} finally { await s1.stop(); }

/* ---------- server 2: origin lock + global login breaker ---------- */
const s2 = await boot({ LILAC_EDGE_SECRET: 'edge-fixture-secret-not-real-0123456789', LILAC_LOGIN_GLOBAL_FAILS: '5' });
try {
  await check('origin lock: API requires the edge header, health stays open', async () => {
    assert.equal((await s2.req('/api/time')).status, 403);
    assert.equal((await s2.req('/api/time', { headers: { 'x-lilac-edge': 'wrong' } })).status, 403);
    assert.equal((await s2.req('/api/time', { headers: { 'x-lilac-edge': 'edge-fixture-secret-not-real-0123456789' } })).status, 200);
    assert.equal((await s2.req('/api/health')).status, 200);
  });
  await check('global credential-stuffing breaker', async () => {
    const h = { 'x-lilac-edge': 'edge-fixture-secret-not-real-0123456789' };
    const st = [];
    for (let i = 0; i < 7; i++) st.push((await s2.req('/api/auth/login', { method: 'POST', ip: `203.0.113.${100 + i}`, headers: h, body: { email: `stuff${i}@example.test`, password: 'whatever-pass' } })).status);
    assert.deepEqual(st, [401, 401, 401, 401, 401, 429, 429]);
  });
} finally { await s2.stop(); }

/* ---------- server 3: without the secret the lock is off (unchanged behaviour) ---------- */
const s3 = await boot();
try {
  await check('negative control: origin lock is opt-in', async () => { assert.equal((await s3.req('/api/time')).status, 200); assert.match(s3.log(), /LILAC_EDGE_SECRET/); });
} finally { await s3.stop(); }

console.log(`\n${passed} passed, ${failures.length} failed (isolated temporary DB, production mode)`);
if (failures.length) process.exit(1);
