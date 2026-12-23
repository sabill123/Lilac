/* 가입 판정 · 내 팀 소식 · 게스트 팔로우 · 접수 합치기 · 시험 글 제외 · 메모리 보호. 네트워크와 저장된 계정은 쓰지 않는다 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
import { mergeRounds, sameRound } from '../backend/lib/live/fc-rounds.mjs';
import { parseSalesPage } from '../backend/lib/live/fanclub.mjs';
import { matchesMembershipOwner } from '../backend/lib/live/membership-policy.mjs';
import { createBudget } from '../backend/lib/work-budget.mjs';
import { readTitles } from '../backend/lib/readings.mjs';
import { createCastCheck } from '../backend/lib/live/cast-check.mjs';
import { backfillLinks } from '../backend/lib/backfill-links.mjs';
import { backfillOperator } from '../backend/lib/backfill-operator.mjs';
import { createCommunity } from '../backend/lib/community.mjs';

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('PASS', name); };
function store() { const m = new Map(); return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; }
function load(file, deps, globals = {}) {
  const js = ts.transpileModule(fs.readFileSync(new URL('../frontend/src/app/' + file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(js, { exports, require: (x) => { if (!(x in deps)) throw Error('unmocked ' + x); return deps[x]; }, console, Date, URL, ...globals });
  return exports;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

/* ---- 가입 판정 ---- */
const ls = store();
const fitDeps = { '../state': { state: { edition: 'kr' } }, '../i18n': { getLocale: () => 'ko' }, '../ui': { esc: (x) => String(x) } };
const F = load('membership/fit.ts', fitDeps, { localStorage: ls });
const kr = { live: 'kr', phone: false, pay: 'credit' };
await test('판정: 공식 문구가 있을 때만 가능·불가, 없으면 확인 필요', () => {
  assert.equal(F.judge({ overseas: 'yes' }, kr).level, 'ok');
  assert.equal(F.judge({ overseas: 'no' }, kr).level, 'no');
  for (const o of ['unknown', 'limited', '']) assert.equal(F.judge({ overseas: o }, kr).level, 'check', o);
  assert.equal(F.judge({ overseas: 'yes', stale: true }, kr).level, 'check', '낡은 정보로 가능하다고 하지 않는다');
  assert.equal(F.judge({ overseas: 'no' }, { live: 'jp', phone: true, pay: 'credit' }).level, 'ok');
  assert.equal(F.judge({ overseas: 'yes', saleOpen: false }, kr).label, '모집 마감');
  assert.equal(F.judge({ overseas: 'yes', stale: true }, { live: 'jp', phone: true, pay: 'credit' }).level, 'check');
});
await test('판정: 카드 승인·일본 번호는 가입 가능 여부와 따로 말한다', () => {
  const r = F.judge({ overseas: 'yes', verdict: { phoneJp: true } }, kr);
  assert.equal(r.level, 'ok'); assert.ok(r.reasons.some((x) => x.tone === 'warn' && /선행 신청은 못 할 수/.test(x.text)));
  assert.ok(r.reasons.some((x) => /승인되는지는 적혀 있지 않습니다/.test(x.text)));
  assert.ok(!F.judge({ overseas: 'yes', verdict: { phoneJp: true }, openNoPhone: true }, kr).reasons.some((x) => /못 할 수/.test(x.text)), '번호 없이 받는 접수가 열려 있으면 모순되게 말하지 않는다');
  assert.equal(F.judge({ overseas: 'yes', verdict: { debitNg: true } }, { ...kr, pay: 'debit' }).level, 'check');
  assert.equal(F.judge({ overseas: 'yes', verdict: { debitNg: true } }, kr).level, 'ok');
});
await test('판정: 확인한 가이드가 자동 수집보다 앞서고, 주의가 있으면 가능이라고 하지 않는다', () => {
  const g = (x) => ({ jp: [{ pay: ['', ''] }], level: 'full', ...x });
  assert.equal(F.judge({ overseas: 'yes', guide: g({ overseas: 'no' }) }, kr).level, 'no');
  assert.equal(F.judge({ overseas: 'yes', guide: g({ overseas: 'unknown' }) }, kr).level, 'check');
  assert.equal(F.judge({ overseas: 'unknown', guide: g({ overseas: 'yes', caution: ['충돌', '相違'] }) }, kr).level, 'check');
});
await test('조건은 이 기기에만 저장하고 깨진 값은 기본값으로', () => {
  F.saveFit({ live: 'jp', phone: true, pay: 'debit' }); assert.deepEqual(plain(F.readFit()), { live: 'jp', phone: true, pay: 'debit' });
  ls.setItem('lilac.fit.v1', '{bad'); assert.deepEqual(plain(F.readFit()), kr);
  assert.doesNotMatch(fs.readFileSync(new URL('../frontend/src/app/membership/fit.ts', import.meta.url), 'utf8'), /api\(|fetch\(/);
});

/* ---- 내 팀 소식 ---- */
const D = load('pilot/digest.ts', { '../../api': {}, '../state': { state: { me: null, follows: [] } }, '../ui': { esc: String, money: (v) => '¥' + v, ticketNow: () => 0, ticketTimeReady: async () => {}, icon: () => '' }, './common': { fmt: String, l: (ko) => ko }, './agenda': { addButton: () => '' } }, { localStorage: store() });
const fo = [{ artistId: 'a', name: 'A' }], T = (d) => new Date(Date.UTC(2026, 11, d)).toISOString();
const club = (x = {}) => ({ artistId: 'a', artist: 'A', found: true, overseas: 'yes', fees: { annual: 5000 }, cache: { state: 'fresh' }, open: [{ label: 'FC', start: T(1), end: T(20) }], ...x });
await test('소식: 첫 방문은 기준만 만들고, 바뀐 것만 한 번 알린다', () => {
  const b1 = D.compare(D.emptyBook(), fo, [club()], [{ id: 's1', artistId: 'a', title: 'S1' }], T(2));
  assert.equal(b1.log.length, 0);
  const b2 = D.compare(b1, fo, [club({ fees: { annual: 6000 }, open: [{ label: '2차', start: T(3), end: T(25) }] })], [{ id: 's1', artistId: 'a', title: 'S1' }, { id: 's2', artistId: 'a', title: 'S2' }], T(3));
  assert.deepEqual(plain(b2.log.map((x) => x.kind)).sort(), ['fee', 'show', 'window']);
  assert.match(b2.log.find((x) => x.kind === 'fee').text, /¥5000 → .*¥6000/);
  assert.equal(D.compare(b2, fo, [club({ fees: { annual: 6000 }, open: [] })], [{ id: 's2', artistId: 'a', title: 'S2' }], T(4)).log.length, 3);
});
await test('소식: 못 읽었거나 낡은 정보는 비교하지 않는다(거짓 소식 없음)', () => {
  const b1 = D.compare(D.emptyBook(), fo, [club()], [{ id: 's1', artistId: 'a', title: 'S1' }], T(2));
  const b2 = D.compare(b1, fo, null, null, T(3)); assert.deepEqual(plain(b2.snaps), plain(b1.snaps)); assert.equal(b2.log.length, 0);
  const b3 = D.compare(b2, fo, [club({ fees: { annual: 1 }, cache: { state: 'stale' } })], null, T(4)); assert.equal(b3.log.length, 0);
  const b4 = D.compare(D.compare(b3, fo, [club({ open: [] })], null, T(5)), fo, [club()], [{ id: 's1', artistId: 'a', title: 'S1' }], T(6)); assert.equal(b4.log.length, 0, '사라졌다 돌아온 접수를 새 접수라고 하지 않는다');
  assert.equal(D.compare(b4, [], null, null, T(7)).log.length, 0);
});
await test('소식: 마감 목록은 신선한 정보의 한 달 안 접수만', () => {
  const now = Date.parse(T(10));
  assert.equal(D.deadlines(fo, [club()], now).length, 1);
  assert.equal(D.deadlines(fo, [club({ cache: { state: 'stale' } })], now).length, 0);
  assert.equal(D.deadlines(fo, [club()], Date.parse(T(21))).length, 0);
});

/* ---- 게스트 팔로우 ---- */
await test('팔로우: 로그인 없이 저장, 계정에는 고를 때만 빠진 팀을 더한다', async () => {
  const g = store(); let account = [{ artistId: 'x', name: 'X' }], me = null; const posts = [];
  const api = async (u, o) => { if (o?.method === 'POST' && u === '/api/oshi') { const b = JSON.parse(o.body); posts.push(b.artistId); const i = account.findIndex((f) => f.artistId === b.artistId); if (i >= 0) account.splice(i, 1); else account.push(b); } return u === '/api/oshi' ? account.slice() : {}; };
  const S = load('state.ts', { '../api': { api, refreshMe: async () => me, setToken() {} }, './i18n': { setLocale() {}, getLocale: () => 'ko' } }, { localStorage: g, navigator: { languages: ['ko'] }, document: { documentElement: { dataset: {} } }, location: { hash: '#/' } });
  await S.loadSession();
  assert.equal(await S.toggleFollow('x', 'X'), true); assert.equal(await S.toggleFollow('y', 'Y'), true); assert.equal(posts.length, 0);
  me = { id: 1, name: 'u' }; await S.loadSession(); assert.deepEqual(plain(S.state.follows.map((f) => f.artistId)), ['x'], '로그인만으로 섞이지 않는다');
  assert.equal(await S.importGuestFollows(), 1); assert.deepEqual(posts, ['y'], '이미 있는 팀을 다시 보내면 팔로우가 풀린다');
  assert.deepEqual(plain(S.state.follows.map((f) => f.artistId)), ['x', 'y']); assert.equal(S.guestFollows().length, 0);
});

/* ---- 접수 합치기 ---- */
const w = (x) => ({ tourId: 't', openSchedule: [{ at: 'A' }], closesAt: 'B', saleType: '一次先行', ...x });
await test('접수: 같은 접수만 합치고 거주지·등급·판매처가 다르면 그대로 둔다', () => {
  assert.equal(mergeRounds([w(), w({ saleType: '≪一次先行≫', condition: 'c' })]).length, 1);
  assert.equal(mergeRounds([w(), w({ saleType: '一次先行(抽選)' })]).length, 1);
  for (const x of [{ saleType: '一次先行(海外在住)' }, { overseasOk: true }, { noJpPhone: true }, { fcOnly: true }, { closesAt: 'C' }, { tourId: 'u' }]) assert.equal(sameRound(w(), w(x)), false, JSON.stringify(x));
  assert.equal(sameRound(w({ ticketing: 'e+' }), w({ ticketing: 'ぴあ' })), false);
  assert.equal(sameRound(w({ saleType: '先行(国内)' }), w({ saleType: '先行(海外)' })), false);
});
await test('날짜: 해를 넘기는 투어와 지난 투어', () => {
  const page = (title, rows) => `<html><head><title>${title}</title></head><body><h1>${title}</h1>${rows.map((x) => `<p>${x}</p>`).join('')}</body></html>`;
  const dates = (h) => parseSalesPage(h, 'https://example.com/feature/tour', { now: new Date('2026-12-23T00:00:00Z') }).shows.map((x) => x.date);
  assert.deepEqual(dates(page('DOME TOUR 2027-2028', ['11月13日(土) 福岡PayPayドーム', '1月29日(土) 東京ドーム'])), ['2027-11-13', '2028-01-29']);
  assert.ok(dates(page('ARENA TOUR 2023', ['11月13日(土) 福岡PayPayドーム'])).every((d) => d.startsWith('2023')), '끝난 투어를 미래로 밀지 않는다');
});
await test('소유자: 그만둔 멤버 개인의 팬클럽은 그룹 팬클럽이 아니다', () => {
  assert.equal(matchesMembershipOwner(['NMB48'], ['元NMB48・山田花子 公式ファンクラブ']), false);
  assert.equal(matchesMembershipOwner(['NMB48'], ['NMB48 公式ファンクラブ']), true);
});

/* ---- 운영 ---- */
await test('미룬 까닭을 나눠 세고, 여유가 없으면 읽기 프로세스를 띄우지 않는다', async () => {
  let rss = 0, free; const logs = [];
  const run = createBudget({ limit: 100, max: 1, rss: () => rss, log: (...a) => logs.push(a.join(' ')) });
  const a = run('a', () => new Promise((r) => { free = r; }));
  assert.equal((await run('b', async () => 1)).lastError, 'budget_deferred'); await run('b', async () => 1);
  assert.equal(run.stats().deferred.busy, 2); assert.equal(logs.filter((x) => /deferred b/.test(x)).length, 1);
  await new Promise((r) => setTimeout(r)); free(); await a; assert.equal(await run('b', async () => 7), 7); assert.equal(run.stats().waiting.length, 0);
  rss = 200; await run('c', async () => 1); assert.equal(run.stats().deferred.memory, 1);
  assert.equal(await readTitles(['晴る'], { rss: () => 300 * 1048576, log: { log() {}, warn() {} } }), null);
});
await test('읽기 프로세스: 실제 사전으로 읽고, 시간이 지나면 실패로 끝난다', async () => {
  const quiet = { log() {}, warn() {} };
  const [r] = await readTitles(['花に亡霊'], { rss: () => 0, log: quiet }); assert.ok(r.some((x) => /ハナニボウレイ/.test(x)), JSON.stringify(r));
  assert.equal(await readTitles(['花に亡霊'], { rss: () => 0, timeoutMs: 1, log: quiet }), null);
});
await test('색인: 시험 폴더에만 쓰고, 읽지 못한 제목은 다음에 다시 읽는다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lilac-idx-')); const repo = new URL('../db/search-index.json', import.meta.url); const before = fs.statSync(repo).mtimeMs;
  process.env.LILAC_DB_DIR = dir; const realFetch = globalThis.fetch; globalThis.fetch = async () => { throw Error('offline'); };
  try {
    fs.writeFileSync(path.join(dir, 'tracks.json'), JSON.stringify([{ title: '花に亡霊', titleJa: '花に亡霊', artist: 'ヨルシカ' }]));
    const { buildIndex } = await import('../backend/build-index.mjs?journey');
    const read = () => JSON.parse(fs.readFileSync(path.join(dir, 'search-index.json'), 'utf8')).entries.find((x) => x.ja === '花に亡霊');
    await buildIndex({ read: async () => null }); if (read()) {
      assert.equal(read().pending, true); let asked = [];
      await buildIndex({ read: async (t) => { asked = t; return t.map(() => ['ハナニボウレイ']); } }); assert.ok(asked.includes('花に亡霊')); assert.equal(read().pending, undefined);
      asked = []; await buildIndex({ read: async (t) => { asked = t; return t.map(() => ['x']); } }); assert.ok(!asked.includes('花に亡霊'));
    } else assert.fail('시험 제목이 색인에 없다');
    assert.equal(fs.statSync(repo).mtimeMs, before);
  } finally { globalThis.fetch = realFetch; delete process.env.LILAC_DB_DIR; fs.rmSync(dir, { recursive: true, force: true }); }
});
await test('커뮤니티: 시험 글은 허브와 활동 수에서 빼고 실제 글은 남긴다', async () => {
  assert.equal(typeof createCommunity, 'function');
  const src = fs.readFileSync(new URL('../backend/lib/community.mjs', import.meta.url), 'utf8');
  const isTrial = vm.runInNewContext(src.match(/const isTrial = (.*);\n/)[1]);
  for (const x of [{ title: 'test', excerpt: 'test' }, { title: '테스트 1', excerpt: '' }]) assert.equal(isTrial(x), true);
  for (const x of [{ title: '테스트 결제 해 보신 분', excerpt: '' }, { title: 'test', excerpt: '가입이 안 됩니다' }, { title: '1', excerpt: '' }, { title: '후기', excerpt: 'test' }]) assert.equal(isTrial(x), false, x.title);
});
await test('출연자 확인: 후보가 많아도 첫 화면은 제한 시간 안에, 남은 확인은 뒤에서 이어 알린다', async () => {
  const c = createCastCheck({ max: 4 }); let live = 0, peak = 0, runs = 0, late = 0;
  const slow = (id, ok, ms) => c.once(id, async () => { runs++; peak = Math.max(peak, ++live); await new Promise((r) => setTimeout(r, ms)); live--; return ok; });
  const list = Array.from({ length: 17 }, (_, i) => i), t = Date.now();
  const r = await c.within(list, (i) => slow('k' + i, i % 2 === 0, 60), { budgetMs: 100, onLate: (k) => { late = k; } });
  assert.ok(Date.now() - t < 200, '제한 시간을 넘겨 기다리지 않는다'); assert.ok(r.pending > 0 && r.items.length < 9);
  const again = c.within(list, (i) => slow('k' + i, i % 2 === 0, 60), { budgetMs: 2000 });
  await again; assert.ok(peak <= 4, '동시 확인 상한'); assert.ok(late > 0, '뒤늦게 찾은 공연을 알린다'); assert.equal(c.stats().busy + c.stats().queued, 0);
  const bad = await c.within([1, 2], () => c.once('x' + Math.random(), async () => { throw Error('down'); }), { budgetMs: 500 });
  assert.deepEqual(bad, { items: [], pending: 0 }, '확인에 실패한 공연은 이 팀 공연으로 붙이지 않는다');
});
await test('내 팀 소식: 투어 첫 날짜가 지나 묶음 id가 바뀌어도 새 공연으로 알리지 않는다', () => {
  const f = [{ artistId: 'a', name: 'A' }], at = (d) => '2026-12-' + d + 'T00:00:00Z';
  const one = D.compare(D.emptyBook(), f, null, [{ id: 'x1', artistId: 'a', title: 'A TOUR 2027' }], at(20));
  const two = D.compare(one, f, null, [{ id: 'x2', artistId: 'a', title: 'A TOUR 2027' }], at(21)); assert.equal(two.log.length, 0);
  assert.equal(D.compare(two, f, null, [{ id: 'x2', artistId: 'a', title: 'A TOUR 2027' }, { id: 'y1', artistId: 'a', title: 'A FAN MEETING' }], at(22)).log.length, 1);
});
await test('커뮤니티 허브: 시험 글만 있는 게시판은 활동으로 세지 않고, 글 수·마지막 글도 실제 글 기준', async () => {
  const now = new Date().toISOString(), old = new Date(Date.now() - 20 * 864e5).toISOString();
  const row = (id, board, title, excerpt, at) => ({ id, board, title, excerpt, at, up: 0, cmt: 0 });
  const idx = { boards: { fanclub: { posts: 3, week: [Date.now(), Date.now()], last: now }, ticket: { posts: 1, week: [], last: old } }, recent: [row(1, 'fanclub', 'test', 'test', now), row(2, 'fanclub', '가입 후기', '카드가 됐습니다', now), row(3, 'fanclub', '테스트', '', old), row(4, 'ticket', 'test', 'test', old)] };
  const c = createCommunity({ dbDir: os.tmpdir(), readJson: async (k, d) => (k === 'community/index' ? idx : d), writeJson: async () => { throw Error('허브 읽기는 저장하지 않는다'); }, withLock: async (_, f) => f(), currentUser: async () => null, artistOf: async () => null, artistsOf: async () => [] });
  const h = await c.hub({ edition: 'kr' }); const g = Object.fromEntries(h.general.map((x) => [x.id, x]));
  assert.deepEqual(h.recent.map((r) => r.id), [2]);
  assert.deepEqual([g.fanclub.posts, g.fanclub.week, g.fanclub.last], [1, 1, now], '이번 주 시험 글만 주간 수에서 뺀다');
  assert.deepEqual([g.ticket.posts, g.ticket.week, g.ticket.last], [0, 0, null]);
});
await test('팬클럽 갱신 순서: 확인된 팀 중 가장 오래 묵은 팀부터', () => {
  const src = fs.readFileSync(new URL('../backend/lib/live/service.mjs', import.meta.url), 'utf8');
  const order = vm.runInNewContext(src.match(/export const fcDueOrder = (.*);\n/)[1]);
  const rows = [{ id: '어제', rank: 0, age: 20 }, { id: '없음', rank: 1, age: Infinity }, { id: '2주', rank: 0, age: 340 }, { id: '처음', rank: 0, age: Infinity }];
  assert.deepEqual(rows.sort(order).map((r) => r.id), ['처음', '2주', '어제', '없음']);
  assert.match(src, /due\.push\(\{[^}]*, age \}\)/, '규칙 변경을 나이로 바꿔 넣지 않는다');
});
await test('공식 채널 보강: 시간 예산 안에서 멈추고, 한 만큼 남겨 다음에 이어 간다. 접속 실패는 「없음」으로 적지 않는다', async () => {
  const real = globalThis.fetch; const calls = [];
  try {
    globalThis.fetch = async (u, o) => { assert.ok(o.signal, '요청 제한 시간'); calls.push(u); return { ok: true, status: 200, json: async () => ({ relations: [] }) }; };
    const list = Array.from({ length: 6 }, (_, i) => ({ name: 'A' + i, mbid: 'm' + i }));
    const one = await backfillLinks(list, { budgetMs: 2000 }); assert.equal(one.stopped, true);
    const done = list.filter((a) => a.linksCheckedAt).length; assert.ok(done >= 1 && done < 6);
    const before = calls.length; await backfillLinks(list, { budgetMs: 1 }); assert.ok(calls.slice(before).every((u) => !u.includes('/m0?')), '이미 확인한 팀은 다시 부르지 않는다');
    globalThis.fetch = async () => { throw Error('down'); };
    const bad = [{ name: 'X' }]; await backfillLinks(bad, { budgetMs: 100 }); assert.equal(bad[0].linksCheckedAt, undefined);
    const op = [{ name: 'Y' }]; await backfillOperator(op, { budgetMs: 100 }); assert.equal(op[0].operatorCheckedAt, undefined);
  } finally { globalThis.fetch = real; }
});
console.log(`\n${n} passed`);
