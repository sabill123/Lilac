#!/usr/bin/env node
/** 메인 아티스트 "현재 인기순" — 실제 artist-popularity.mjs 함수와 실제 createLiveService().artists()/home() 를 픽스처로 돌린다.
 * 네트워크·운영 DB·자격증명 없음(fetch 는 즉시 실패로 막는다). 로스터·차트 입력은 얼려서(freeze) 바꾸지 않음을 확인하고 writeJson 호출도 감시한다.
 * node tests/verify-artist-popularity.mjs          -> 본 검사 + 음성 대조(돌연변이 사본마다 자식 프로세스, 반드시 실패해야 함)
 * ARTIST_POP_MUTATION=<name> node tests/...       -> 내부용: 돌연변이 사본 하나로 본 검사 실행 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIVE = path.join(HERE, '../backend/lib/live');
const POP_SRC = fs.readFileSync(path.join(LIVE, 'artist-popularity.mjs'), 'utf8');
const SVC_SRC = fs.readFileSync(path.join(LIVE, 'service.mjs'), 'utf8');
const CC_SRC = fs.readFileSync(path.join(LIVE, '../../collect-charts.mjs'), 'utf8');

/* 각 돌연변이는 실제 모듈에서 통과하는 검사 중 최소 하나를 깨야 한다 */
const MUTATIONS = {
  'pop: combined counted as a source': ['pop', "  jp: {\n    apple:", "  jp: {\n    combined: { family: 'combined', kind: 'streaming', weight: 0.4, cadence: 'daily' },\n    apple:"],
  'pop: youtube counted as a source': ['pop', "  jp: {\n    apple:", "  jp: {\n    youtube: { family: 'youtube', kind: 'streaming', weight: 0.4, cadence: 'daily' },\n    apple:"],
  'pop: appleRss is its own family (double count)': ['pop', "appleRss: { family: 'apple', kind: 'streaming', weight: 0.4", "appleRss: { family: 'appleRss', kind: 'streaming', weight: 0.4"],
  'pop: physical chart treated as streaming': ['pop', "oricon: { family: 'oricon', kind: 'physical', weight: 0.1", "oricon: { family: 'oricon', kind: 'streaming', weight: 0.4"],
  'pop: no consensus penalty': ['pop', 'const consensus = present === 0', 'const consensus = 1 || present === 0'],
  'pop: stale source accepted': ['pop', "else if (now - t > MAX_AGE_MS[p.cadence]) status = 'stale';", ''],
  'pop: unknown time accepted': ['pop', "else if (!Number.isFinite(t) || t > now + 10 * 60e3) status = 'unknown';", "else if (false) status = 'unknown';"],
  'pop: substring identity': ['pop', 'const hit = index.get(norm(t));', 'const hit = index.get(norm(t)) || [...index].find(([k]) => k.length >= 2 && norm(t).includes(k))?.[1];'],
  'pop: ambiguous alias credited': ['pop', 'if (hit.ids.size > 1) { ambiguous = true; continue; }', ''],
  'pop: "A & B" whole string matches roster name without &': ['pop', 'if (AMP.test(t) && !(allowAmp && hit.amp)) continue;', ''],
  'pop: input array sorted in place': ['pop', 'const list = [...(rows || [])];', 'const list = rows || [];'],
  'pop: other-origin credit leaks in': ['pop', 'if (origins.get(id) !== country) continue;', ''],
  'pop: song repeated across apple feeds counted twice': ['pop', 'if (!prev || value > prev.value) songs.set(song,', 'songs.set(song + key,'],
  'pop: global charts.updated fallback resurrected': ['pop', ': c?.collectedAt || null;', ': c?.collectedAt || charts?.updated || null;'],
  'pop: global charts.updated preferred over country time': ['pop', ': c?.collectedAt || null;', ': charts?.updated || c?.collectedAt || null;'],
  'pop: country time overrides own source meta': ['pop', 'const at = meta ? meta.collectedAt', 'const at = c?.collectedAt ? c.collectedAt : meta ? meta.collectedAt'],
  'pop: ampersand detected only with spaces': ['pop', 'const AMP = /[&＆]/;', 'const AMP = /\\s[&＆]\\s/;'],
  'cc: failed country re-stamped as fresh': ['cc', "      log(`  [${c.label}] 수집 실패", "      if (out.countries[c.code]) out.countries[c.code] = { ...out.countries[c.code], collectedAt: new Date().toISOString() };\n      log(`  [${c.label}] 수집 실패"],
  'cc: empty source still stamped': ['cc', 'collectedAt: n ? at : null,', 'collectedAt: at,'],
  'cc: carried weekly list re-dated': ['cc', 'meta: { ok: false, count: prevList.length, collectedAt: prevAt,', 'meta: { ok: false, count: prevList.length, collectedAt: new Date(now).toISOString(),'],
  'cc: buildCountry no longer stamps Apple/country': ['cc', "sourceMeta.apple = liveSourceMeta(apple, appleAt);", "void appleAt;"],
  'svc: artists keeps stored chartHits order': ['svc', 'return rankArtists({ rows: list.filter((a) => want.includes(a.origin)), roster: list, charts });', "{ const r = rankArtists({ rows: list.filter((a) => want.includes(a.origin)), roster: list, charts }); r.ordered.sort((a, b) => (b.chartHits || 0) - (a.chartHits || 0)); return r; }"],
  'svc: popularity evidence dropped': ['svc', ', popularity: popularity(a.id) }))', ' }))'],
  'svc: cover pool follows roster order': ['svc', 'artists:ar.items.filter(x=>rosterById.has(x.id)).map(', 'artists:fullRoster.filter(x=>ar.items.some(y=>y.id===x.id)).map(x=>({...ar.items.find(y=>y.id===x.id),id:x.id})).map('],
  'svc: home ranking metadata dropped': ['svc', "      artistRanking: { ...ar.ranking,", "      _artistRanking: { ...ar.ranking,"],
};

const MUTATION = process.env.ARTIST_POP_MUTATION || '';

/* ---------- 대상 모듈 적재(돌연변이면 사본) ---------- */
async function loadModules() {
  const m = MUTATIONS[MUTATION];
  if (MUTATION && !m) throw new Error('unknown mutation ' + MUTATION);
  let popPath = path.join(LIVE, 'artist-popularity.mjs');
  let svcPath = path.join(LIVE, 'service.mjs');
  let ccPath = path.join(LIVE, '../../collect-charts.mjs');
  if (m) {
    const [where, from, to] = m;
    const src = where === 'pop' ? POP_SRC : where === 'cc' ? CC_SRC : SVC_SRC;
    if (!src.includes(from)) { console.log(JSON.stringify({ skipped: true, reason: 'pattern not found' })); process.exit(3); }
    const mutated = src.split(from).join(to);
    if (where === 'pop') {
      /* 서비스도 돌연변이 popularity 를 쓰도록 둘 다 같은 폴더에 사본으로 */
      popPath = path.join(LIVE, `.mutant-pop-${process.pid}.mjs`);
      svcPath = path.join(LIVE, `.mutant-svc-${process.pid}.mjs`);
      fs.writeFileSync(popPath, mutated);
      fs.writeFileSync(svcPath, SVC_SRC.replace("from './artist-popularity.mjs'", `from './.mutant-pop-${process.pid}.mjs'`));
    } else if (where === 'cc') {
      ccPath = path.join(LIVE, `../../.mutant-cc-${process.pid}.mjs`);
      fs.writeFileSync(ccPath, mutated);
    } else {
      svcPath = path.join(LIVE, `.mutant-svc-${process.pid}.mjs`);
      fs.writeFileSync(svcPath, mutated);
    }
  }
  const pop = await import(pathToFileURL(popPath).href);
  const svc = await import(pathToFileURL(svcPath).href);
  const cc = await import(pathToFileURL(ccPath).href);
  return { pop, svc, cc, ccSrc: fs.readFileSync(ccPath, 'utf8'), popSrc: fs.readFileSync(popPath, 'utf8') };
}
const removeMutants = () => { for (const f of [path.join(LIVE, `.mutant-pop-${process.pid}.mjs`), path.join(LIVE, `.mutant-svc-${process.pid}.mjs`), path.join(LIVE, `../../.mutant-cc-${process.pid}.mjs`)]) { try { fs.unlinkSync(f); } catch { /* none */ } } };

/* ---------- 픽스처 ---------- */
const HOUR = 3600e3, DAY = 24 * HOUR;
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
const e = (rank, artist, title = artist + ' song ' + rank) => ({ rank, title, artist });
/* updated(전역 실행 시작)는 언제나 "지금" — 나이 계산에 쓰이면 묵은 나라가 새것처럼 보이는지 잡아내려는 것. 나라 나이는 collectedAt(countryAge) */
function chartsAt(now, { runAge = 1 * HOUR, billboardAge = 2 * DAY, oriconAge = 3 * DAY, oriconCarried = false, noCountryAt = false } = {}) {
  const jpApple = [e(1, 'KR Star'), e(2, 'Duo A & Duo B'), e(3, 'Stream Star', 'Shine'), e(4, 'Twin'), e(5, 'Hanako'), e(6, 'Stream Star', 'Glow'), e(20, 'King & Prince'), e(30, 'Lone Stream'), e(40, 'Sun & Moon'), e(41, 'Sun&Moon', 'Tight')];
  return {
    updated: new Date(now).toISOString(),
    countries: {
      jp: {
        ...(noCountryAt ? {} : { collectedAt: new Date(now - runAge).toISOString() }),
        apple: jpApple,
        appleRss: jpApple.map((x) => ({ ...x })),
        youtube: [e(1, 'Yt Only'), e(2, 'Stream Star', 'Shine')],
        billboard: [e(5, 'Stream Star', 'Shine'), e(8, 'King & Prince'), e(9, 'Phys Two'), e(12, 'King&Prince', 'Tight')],
        oricon: [e(1, 'Phys One'), e(2, 'Phys Two'), e(3, '新星(Stream Star)', 'Disc')],
        combined: [{ ...e(1, 'Combo Only'), score: 1 }, { ...e(2, 'Stream Star', 'Shine'), score: 0.9 }],
        sourceMeta: {
          billboard: { ok: true, count: 3, collectedAt: new Date(now - billboardAge).toISOString(), error: null },
          oricon: oriconCarried ? { ok: false, count: 3, collectedAt: new Date(now - oriconAge).toISOString(), carriedFrom: new Date(now - oriconAge).toISOString(), error: 'HTTP 503' } : { ok: true, count: 3, collectedAt: new Date(now - oriconAge).toISOString(), error: null },
        },
      },
      kr: {
        ...(noCountryAt ? {} : { collectedAt: new Date(now - runAge).toISOString() }),
        melon: [e(1, 'KR Star (케이알스타)'), e(2, 'KR Flood')],
        genie: [e(1, 'KR Flood', 'f1'), e(2, 'KR Flood', 'f2'), e(3, 'KR Flood', 'f3'), e(4, 'KR Flood', 'f4'), e(5, 'KR Flood', 'f5'), e(6, 'KR Flood', 'f6'), e(7, 'KR Star')],
        apple: [e(1, '케이알스타')],
        appleRss: [e(1, '케이알스타')],
        youtube: [], combined: [],
        sourceMeta: {
          melon: { ok: true, count: 2, collectedAt: new Date(now - runAge).toISOString(), error: null },
          genie: { ok: true, count: 7, collectedAt: new Date(now - runAge).toISOString(), error: null },
        },
      },
    },
  };
}
const jp = (id, name, chartHits, extra = {}) => ({ id, name, nameOriginal: name, country: 'jp', appleGenre: 'J-Pop', chartHits, ...extra });
const ROSTER = [
  jp('legacy-top', 'Legacy Top', 90), jp('king', 'King', 50), jp('stream-star', 'Stream Star', 5, { aliases: ['新星'] }), jp('phys-one', 'Phys One', 1), jp('phys-two', 'Phys Two', 1),
  jp('combo-only', 'Combo Only', 0), jp('yt-only', 'Yt Only', 0), jp('king-prince', 'King&Prince', 2), jp('duo-a', 'Duo A', 0), jp('duo-b', 'Duo B', 0),
  jp('twin-1', 'Twin One', 0, { aliases: ['Twin'] }), jp('twin-2', 'Twin Two', 0, { aliases: ['Twin'] }), jp('hana', 'Hana', 0), jp('lone-stream', 'Lone Stream', 0), jp('sunmoon', 'SunMoon', 0), jp('sun', 'Sun', 0),
  { id: 'kr-star', name: 'KR Star', nameOriginal: 'KR Star', country: 'kr', appleGenre: 'K-Pop', chartHits: 3, aliases: ['케이알스타'] },
  { id: 'kr-flood', name: 'KR Flood', nameOriginal: 'KR Flood', country: 'kr', appleGenre: 'K-Pop', chartHits: 9 },
];
/* 순수 함수용 roster 모양(서버 roster() 가 만드는 origin·names) */
const asRoster = (rows) => rows.map((a) => ({ ...a, origin: a.country, names: [a.name, a.nameOriginal, ...(a.aliases || [])].filter(Boolean) }));

/* 수집기: 나라별 부분 저장 중·실패 시 손대지 않은 나라는 이전 시각을 유지하고, 현재 인기 계산은 그 나라를 새것으로 보지 않는다 */
async function collectorTimestamps({ pop, cc, ccSrc, popSrc, roster, NOW }) {
  const m = cc.liveSourceMeta([e(1, 'X')], '2026-11-02T16:00:00.000Z');
  assert.deepEqual(m, { ok: true, count: 1, collectedAt: '2026-11-02T16:00:00.000Z', error: null });
  assert.equal(cc.liveSourceMeta([], '2026-11-02T16:00:00.000Z', 'HTTP 500').collectedAt, null, 'empty source has no collection time');
  /* 주간 이어쓰기: 원래 받은 시각 그대로(재수집 시각으로 바꾸지 않는다) */
  const prevAt = new Date(NOW - 5 * DAY).toISOString();
  const carried = cc.settleWeeklySource('billboard', [], { billboard: [e(1, 'X')], sourceMeta: { billboard: { ok: true, collectedAt: prevAt } } }, { now: NOW, error: 'HTTP 503' });
  assert.equal(carried.meta.collectedAt, prevAt); assert.equal(carried.meta.carriedFrom, prevAt);
  /* buildCountry 는 네트워크라 실행하지 않는다 — 반환부가 Apple/RSS/YouTube 원천 시각과 성공 후 나라 시각을 남기는지 원문으로 확인 */
  const src = ccSrc;
  for (const needle of ['sourceMeta.apple = liveSourceMeta(apple, appleAt);', 'sourceMeta.appleRss = liveSourceMeta(rss, rssAt, rssErr);', 'sourceMeta.youtube = liveSourceMeta(youtube, youtubeAt);', "sourceMeta, collectedAt: new Date().toISOString() };"]) assert.ok(src.includes(needle), 'buildCountry stamps: ' + needle);
  assert.ok(!/charts\?\.updated|\.updated\b/.test(popSrc.split('export function sourceFreshness')[1].split('const entryValue')[0]), 'sourceFreshness never reads charts.updated');

  const old = chartsAt(NOW - 5 * DAY);          // 5일 전 기록(나라 collectedAt·멜론/지니 메타 모두 5일 전)
  const prev = JSON.parse(JSON.stringify(old));
  const out = { updated: new Date(NOW).toISOString(), countries: { ...prev.countries } };   // main 과 같은 출발점
  const freshJp = chartsAt(NOW).countries.jp;
  const snapshots = [];
  await cc.collectCountries(out, prev, {
    countries: [{ code: 'jp', label: 'JP' }, { code: 'kr', label: 'KR' }],
    build: async (c) => { if (c.code === 'kr') throw new Error('melon blocked'); const { label, ...rest } = freshJp; void label; return { ...rest, sourceMeta: { ...rest.sourceMeta, apple: cc.liveSourceMeta(rest.apple, rest.collectedAt), appleRss: cc.liveSourceMeta(rest.appleRss, rest.collectedAt) } }; },
    save: async (o) => { snapshots.push(JSON.parse(JSON.stringify(o))); },
    log: () => {},
  });
  assert.equal(snapshots.length, 1, 'only the successful country triggers a partial save');
  for (const snap of [snapshots[0], out]) {
    assert.equal(snap.countries.kr.collectedAt, prev.countries.kr.collectedAt, 'untouched/failed country keeps its old collectedAt');
    assert.deepEqual(snap.countries.kr.sourceMeta, prev.countries.kr.sourceMeta, 'untouched/failed country keeps its old source meta');
    const krSrc = pop.sourceFreshness(snap, 'kr', NOW);
    assert.ok(krSrc.filter((s) => s.status !== 'excluded').every((s) => s.status === 'stale'), 'in-progress/failed KR is not freshened by global updated: ' + krSrc.map((s) => s.key + ':' + s.status).join(','));
    const jpSrc = pop.sourceFreshness(snap, 'jp', NOW);
    assert.equal(jpSrc.find((s) => s.key === 'apple').status, 'fresh'); assert.equal(jpSrc.find((s) => s.key === 'apple').timeBasis, 'source');
    const kr = pop.rankArtists({ rows: roster.filter((a) => a.origin === 'kr'), roster, charts: snap, now: NOW });
    assert.equal(kr.meta.basis, 'stored-chart-hits', 'stale KR falls back with metadata, not current');
  }
  /* 이전 기록에 나라 시각이 없던 나라(구 스키마) → unknown */
  const legacy = JSON.parse(JSON.stringify(out));
  delete legacy.countries.kr.collectedAt; delete legacy.countries.kr.sourceMeta;
  assert.ok(pop.sourceFreshness(legacy, 'kr', NOW).filter((s) => s.status !== 'excluded').every((s) => s.status === 'unknown'), 'legacy country without timestamps is unknown');
}

async function suite({ pop, svc, cc, ccSrc, popSrc }) {
  const NOW = Date.parse('2026-11-02T16:30:00Z');
  const roster = deepFreeze(asRoster(ROSTER));
  const jpRows = deepFreeze(roster.filter((a) => a.origin === 'jp'));
  const fresh = deepFreeze(chartsAt(NOW));
  const r = pop.rankArtists({ rows: jpRows, roster, charts: fresh, now: NOW });
  const ids = r.ordered.map((a) => a.id);
  const P = (id) => r.popularity(id);

  /* 1. 기준·출처 시각 */
  assert.equal(r.meta.basis, 'current-charts');
  const src = Object.fromEntries(r.meta.countries[0].sources.map((s) => [s.key, s]));
  assert.equal(src.apple.timeBasis, 'country'); assert.equal(src.billboard.timeBasis, 'source');
  assert.equal(src.billboard.status, 'fresh'); assert.equal(src.combined.status, 'excluded'); assert.equal(src.youtube.status, 'excluded');
  assert.equal(src.combined.used, false); assert.equal(src.youtube.used, false);

  /* 2. 현재 인기 중심 순서 — 저장 chartHits(90·50) 행은 현재 차트에 없으면 점수 있는 행 뒤 */
  assert.equal(ids[0], 'stream-star', 'streaming+composite consensus artist leads: ' + ids.join(','));
  const scored = ids.filter((id) => P(id));
  assert.ok(scored.every((id) => ids.indexOf(id) < ids.indexOf('legacy-top')) && ids.indexOf('legacy-top') < ids.indexOf('king'), 'unscored rows follow scored rows, keeping stored chartHits order among themselves');
  assert.equal(P('legacy-top'), null); assert.equal(P('king'), null, '"King" must not take "King & Prince" entries');

  /* 3. combined·youtube 이중집계 금지 */
  assert.equal(P('combo-only'), null, 'combined-only artist gets no score'); assert.equal(P('yt-only'), null, 'youtube-only artist gets no score');
  const withoutCombined = pop.rankArtists({ rows: jpRows, roster, charts: { ...fresh, countries: { ...fresh.countries, jp: { ...fresh.countries.jp, combined: [], youtube: [] } } }, now: NOW });
  assert.equal(withoutCombined.popularity('stream-star').score, P('stream-star').score, 'removing combined/youtube does not change scores');

  /* 4. apple·appleRss = 한 family. 같은 곡이 두 피드에 있어도 한 번 */
  const appleOnly = pop.rankArtists({ rows: jpRows, roster, charts: { ...fresh, countries: { ...fresh.countries, jp: { ...fresh.countries.jp, appleRss: [] } } }, now: NOW });
  assert.equal(appleOnly.popularity('stream-star').score, P('stream-star').score, 'appleRss duplicate of apple adds nothing');
  assert.equal(P('stream-star').families.apple.entries, 2);
  assert.deepEqual(Object.keys(P('stream-star').families).sort(), ['apple', 'billboard', 'oricon']);

  /* 5. 피지컬 한 차트 1위만으로 상위 못 채움 */
  assert.equal(P('phys-one').physicalOnly, true); assert.ok(P('phys-one').score <= 0.03, 'physical-only #1 is heavily damped: ' + P('phys-one').score);
  assert.ok(ids.indexOf('lone-stream') < ids.indexOf('phys-one'), 'single streaming #30 outranks physical-only #1');
  assert.ok(ids.indexOf('king-prince') < ids.indexOf('phys-two'), 'two-family consensus outranks physical #2 + composite #9');
  assert.equal(P('phys-two').consensus, 0.4);

  /* 6. 신원: 정확 일치·별칭·괄호, 모호·부분문자열·협업 오탐 방지 */
  assert.ok(P('king-prince'), 'team name with & matched as a whole');
  assert.equal(P('king-prince').families.billboard.entries, 2, 'canonical "King&Prince" matches both "King & Prince" and "King&Prince" without splitting');
  assert.equal(P('king-prince').families.apple.entries, 1);
  assert.ok(P('duo-a') && P('duo-b') && P('duo-a').score > P('duo-b').score, 'collab: lead full credit, second half credit');
  assert.equal(P('twin-1'), null); assert.equal(P('twin-2'), null);
  assert.ok(r.meta.countries[0].stats.ambiguous >= 1);
  assert.equal(P('hana'), null, 'Hanako is not Hana');
  assert.equal(P('sunmoon'), null, '"Sun & Moon" / "Sun&Moon" collab is not the roster act SunMoon'); assert.ok(P('sun'), 'collab lead still credited');
  assert.equal(P('sun').families.apple.entries, 2, '"Sun&Moon" without spaces is split like "Sun & Moon"');
  assert.equal(P('stream-star').families.oricon.bestRank, 3, 'confirmed alias inside parentheses');
  assert.ok(!ids.includes('kr-star'), 'edition rows only'); assert.equal(P('kr-star'), null, 'KR artist on a JP chart is not credited to the JP ranking');

  /* 7. KR: 같은 곡 flood 는 체감(best + 0.25×다음 4곡), 다출처 합의가 이긴다 */
  const krRows = roster.filter((a) => a.origin === 'kr');
  const kr = pop.rankArtists({ rows: krRows, roster, charts: fresh, now: NOW });
  assert.deepEqual(kr.ordered.map((a) => a.id), ['kr-star', 'kr-flood']);
  assert.equal(kr.popularity('kr-star').streamingFamilies, 3); assert.equal(kr.popularity('kr-flood').families.genie.entries, 6);

  /* 8. 묵은·미확인 출처는 현재라고 주장하지 않는다 */
  const stale = pop.rankArtists({ rows: jpRows, roster, charts: chartsAt(NOW, { runAge: 3 * DAY, billboardAge: 10 * DAY, oriconAge: 9 * DAY, oriconCarried: true }), now: NOW });
  assert.equal(stale.meta.basis, 'stored-chart-hits'); assert.equal(stale.meta.current, false);
  assert.deepEqual(stale.ordered.map((a) => a.id), [...jpRows].sort((a, b) => b.chartHits - a.chartHits).map((a) => a.id), 'falls back to legacy stored order');
  assert.ok(stale.ordered.every((a) => stale.popularity(a.id) === null));
  assert.deepEqual(stale.meta.countries[0].sources.filter((s) => s.used).map((s) => s.key), []);
  const partial = pop.rankArtists({ rows: jpRows, roster, charts: chartsAt(NOW, { billboardAge: 10 * DAY }), now: NOW });
  assert.equal(partial.meta.countries[0].sources.find((s) => s.key === 'billboard').status, 'stale');
  assert.ok(!('billboard' in partial.popularity('stream-star').families), 'stale billboard not in evidence');
  const carried = pop.rankArtists({ rows: jpRows, roster, charts: chartsAt(NOW, { oriconCarried: true }), now: NOW });
  assert.equal(carried.meta.countries[0].sources.find((s) => s.key === 'oricon').status, 'carried');
  /* 전역 updated 는 지금인데 나라 collectedAt 이 없음 → apple unknown (updated 로 되살리지 않는다) */
  const unknown = pop.rankArtists({ rows: jpRows, roster, charts: chartsAt(NOW, { noCountryAt: true }), now: NOW });
  const uApple = unknown.meta.countries[0].sources.find((s) => s.key === 'apple');
  assert.equal(uApple.status, 'unknown'); assert.equal(uApple.collectedAt, null); assert.equal(uApple.timeBasis, null);
  assert.equal(unknown.popularity('stream-star').families.apple, undefined, 'apple without own/country timestamp is not used');
  /* 전역 updated 는 지금, 나라는 3일 전 → apple stale (전역 갱신이 나라 나이를 새로 만들지 않는다) */
  const oldCountry = pop.rankArtists({ rows: jpRows, roster, charts: chartsAt(NOW, { runAge: 3 * DAY }), now: NOW });
  assert.equal(oldCountry.meta.countries[0].sources.find((s) => s.key === 'apple').status, 'stale');
  assert.equal(oldCountry.meta.countries[0].sources.find((s) => s.key === 'appleRss').status, 'stale');
  assert.equal(oldCountry.popularity('stream-star').families.apple, undefined);
  assert.ok(oldCountry.popularity('stream-star').families.billboard, 'billboard keeps its own fresh source time');
  await collectorTimestamps({ pop, cc, ccSrc, popSrc, roster, NOW });
  const none = pop.rankArtists({ rows: jpRows, roster, charts: null, now: NOW });
  assert.equal(none.meta.basis, 'stored-chart-hits');

  /* 9. 입력 불변(얼린 입력으로 위가 모두 통과) + 같은 입력 같은 결과 */
  assert.deepEqual(pop.rankArtists({ rows: jpRows, roster, charts: fresh, now: NOW }).ordered.map((a) => a.id), ids);
  const summary = pop.homeRankingSummary({ ...r });
  assert.equal(summary.coverCandidateLimit, 16); assert.equal(summary.coverMaxArtists, 8);
  assert.deepEqual(summary.top.map((x) => x.id), ids.slice(0, 16));

  /* ---------- 실제 서비스 경로 ---------- */
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline test'); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lilac-artist-pop-'));
  const writes = [];
  const rosterFile = deepFreeze(ROSTER.map((a) => ({ ...a })));
  const before = JSON.stringify(rosterFile);
  let chartsNow = chartsAt(Date.now());
  const s = svc.createLiveService({
    dbDir: dir,
    readJson: async (key, fb) => (key === 'artists' ? rosterFile : fb),
    writeJson: async (key) => { writes.push(key); },
    getCharts: async () => chartsNow,
    portraitCollector: async (input) => ({ artistId: input.artistId, status: 'unavailable', reason: 'test' }),
    artistPhotoLookup: async () => null,
    displayNameCollectors: { ko: async () => [], ja: async () => null },
    artworkFetcher: async () => null,
  });
  try {
    const out = await s.artists({ edition: 'kr' });
    const order = out.items.map((x) => x.id);
    assert.equal(order[0], 'stream-star', 'service artists() current order: ' + order.join(','));
    assert.ok(order.indexOf('legacy-top') > order.indexOf('lone-stream'));
    assert.ok(!order.includes('kr-star'));
    assert.equal(out.items[0].popularity.basis, 'current-charts'); assert.equal(out.items[0].popularity.rank, 1);
    assert.equal(out.items.find((x) => x.id === 'legacy-top').popularity, null);
    assert.equal(out.items[0].chartHits, 5, 'existing fields kept');
    assert.equal(out.ranking.basis, 'current-charts'); assert.equal(out.ranking.coverCandidateLimit, 16);
    assert.equal(JSON.stringify(rosterFile), before, 'stored roster untouched');
    chartsNow = chartsAt(Date.now(), { runAge: 3 * DAY, billboardAge: 10 * DAY, oriconAge: 9 * DAY });
    const old = await s.artists({ edition: 'kr' });
    assert.equal(old.ranking.basis, 'stored-chart-hits');
    assert.deepEqual(old.items.map((x) => x.id).slice(0, 3), ['legacy-top', 'king', 'stream-star'], 'stale charts -> legacy stored order');
    chartsNow = chartsAt(Date.now());
    const h = await s.home({ edition: 'kr' });
    assert.deepEqual(h.artists.map((x) => x.id), order, 'home artists follow the same order');
    assert.deepEqual(h.coverArtists.map((x) => x.id), order, 'cover pool follows the current ranking');
    assert.equal(h.artistRanking.basis, 'current-charts'); assert.equal(h.artistRanking.coverMaxArtists, 8);
    assert.deepEqual(h.artistRanking.top.map((x) => x.id), order.slice(0, 16));
    assert.equal(h.artistRanking.formula, undefined);
    assert.ok(!writes.includes('artists'), 'ranking never writes the roster: ' + writes.join(','));
    assert.equal(JSON.stringify(rosterFile), before, 'stored roster untouched after home');
  } finally {
    globalThis.fetch = realFetch;
    s.dispose();
    try { const { flushAllKv } = await import('../backend/lib/live/cache.mjs'); await flushAllKv(); } catch { /* none */ }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (MUTATION) {
  let code = 0;
  try { await suite(await loadModules()); console.log(JSON.stringify({ survived: true })); } catch (err) { console.log(JSON.stringify({ survived: false, why: String(err?.message || err).slice(0, 160) })); code = 1; } finally { removeMutants(); }
  process.exit(code);
}

try { await suite(await loadModules()); } finally { removeMutants(); }
console.log('PASS artist popularity: current multi-source order, combined/youtube excluded, apple feeds one family, physical-only damped, exact/alias identity without collab/substring/ambiguous false positives, stale/unknown -> stored-order fallback with metadata, frozen inputs, service artists/home/cover order, no roster writes');

const failures = [];
for (const name of Object.keys(MUTATIONS)) {
  const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, ARTIST_POP_MUTATION: name }, encoding: 'utf8', timeout: 120000 });
  const line = (run.stdout || '').trim().split('\n').pop() || '';
  let res = null; try { res = JSON.parse(line); } catch { /* none */ }
  if (run.status === 1 && res && res.survived === false) console.log(`  killed  ${name} — ${res.why}`);
  else failures.push(`${name}: ${run.status === 3 ? 'pattern missing' : res?.survived ? 'SURVIVED' : 'bad run ' + run.status + ' ' + (run.stderr || '').slice(0, 200)}`);
}
if (failures.length) { console.error('NEGATIVE CONTROL FAILURES:\n' + failures.join('\n')); process.exit(1); }
console.log(`PASS negative controls: ${Object.keys(MUTATIONS).length}/${Object.keys(MUTATIONS).length} mutations killed`);
process.exit(0);
