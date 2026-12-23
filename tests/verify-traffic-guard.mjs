/* 트래픽 보호 장치 검증 — CDN 캐시 대상, 큰 업로드 동시 제한, 메모리 압박 시 거절 */
import { edgePolicy, edgeCache, createGate, createPressure, isHeavy, containerLimitMb, createStreamSlots } from '../backend/lib/guard.mjs';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const check = (name, ok) => { if (ok) pass++; else { fail++; console.log('  FAIL', name); } };
const mkRes = () => { const r = new EventEmitter(); r.h = {}; r.statusCode = 200; r.set = (k, v) => { r.h[k.toLowerCase()] = v; return r; }; r.get = (k) => r.h[k.toLowerCase()]; r.removeHeader = (k) => { delete r.h[k.toLowerCase()]; }; r.json = (b) => { r.body = b; return r; }; return r; };
const run = (method, path, status, body, pre) => { const res = mkRes(); res.set('Cache-Control', 'no-store'); edgeCache()({ method, path }, res, () => {}); if (pre) res.set('Cache-Control', pre); res.statusCode = status; res.json(body); return res.h; };

check('공연 목록은 CDN 캐시 대상', edgePolicy('GET', '/api/live/concerts')?.ttl === 60);
for (const p of ['home', 'artists', 'fanclub-list']) check('첫 화면은 서버가 잠들어도 하루까지 묵은 답을 준다: ' + p, edgePolicy('GET', '/api/live/' + p)?.ttl === 60 && edgePolicy('GET', '/api/live/' + p)?.swr === 86400);
for (const p of ['tickets', 'concerts']) check('접수 상태 재확인은 짧게: ' + p, edgePolicy('GET', '/api/live/' + p)?.swr === 120);
check('아티스트 상세는 CDN 캐시 대상', edgePolicy('GET', '/api/live/artist')?.ttl === 120);
for (const p of ['/api/me', '/api/community/b/vaundy', '/api/community/b/vaundy/1', '/api/community/mine', '/api/community/hub', '/api/live/assistance', '/api/live/portraits', '/api/live/display-names', '/api/live/stream', '/api/ai/writer', '/api/time', '/api/health', '/api/admin/load', '/api/likes', '/api/social/mine', '/api/live/fc-referrals', '/api/live/notice-check'])
  check(`개인·실시간 경로는 캐시하지 않는다: ${p}`, edgePolicy('GET', p) === null);
check('쓰기 요청은 캐시하지 않는다', edgePolicy('POST', '/api/live/concerts') === null);
const ok = run('GET', '/api/live/concerts', 200, { items: [] });
check('성공 응답에 s-maxage 를 붙인다', /s-maxage=60/.test(ok['cache-control']) && /s-maxage=60/.test(ok['cdn-cache-control']));
check('오류 상태는 저장되지 않는다', run('GET', '/api/live/concerts', 500, { error: 'x' })['cache-control'] === 'no-store');
const soft = run('GET', '/api/live/artist', 200, { error: 'not found' });
check('200 이어도 error 본문은 저장되지 않는다', soft['cache-control'] === 'no-store' && !soft['cdn-cache-control']);
check('처리부가 private 로 정한 응답은 건드리지 않는다', run('GET', '/api/live/artist', 200, { ok: 1 }, 'private, no-store')['cache-control'] === 'private, no-store');
check('대상이 아닌 경로는 그대로 no-store', run('GET', '/api/me', 200, { id: 1 })['cache-control'] === 'no-store');

const gate = createGate(2); const r1 = mkRes(), r2 = mkRes(), r3 = mkRes();
check('큰 업로드 2개까지 받는다', gate.enter(r1) && gate.enter(r2) && gate.active === 2);
check('세 번째는 거절', gate.enter(r3) === false && gate.active === 2);
r1.emit('finish'); r1.emit('close');
check('끝나면 자리가 한 번만 빈다', gate.active === 1 && gate.enter(r3) && gate.active === 2);
r2.emit('close'); r3.emit('close');
check('연결이 끊겨도 자리가 빈다', gate.active === 0);

let rss = 300 * 1048576; const logs = [];
const pr = createPressure({ limitMb: 430, read: () => rss, everyMs: 0, log: (m) => logs.push(m) });
check('한도 아래에서는 압박 아님', pr.check() === false);
rss = 440 * 1048576; check('한도를 넘으면 압박', pr.check() === true && pr.pressured());
rss = 425 * 1048576; check('조금 내려가도 바로 풀지 않는다(출렁임 방지)', pr.check() === true);
rss = 410 * 1048576; check('기준의 97% 아래로 내려가면 풀린다', pr.check() === false && logs.length === 2);
check('컨테이너 한도: 512MB 는 그대로, 한도 없음·비현실적 값은 512MB 로 본다', containerLimitMb(() => 512 * 1048576) === 512 && containerLimitMb(() => 0) === 512 && containerLimitMb(() => 2 ** 62) === 512);
const d = createPressure({ everyMs: 0, read: () => 434 * 1048576, log: () => {} });
check('기본 기준은 한도의 94%이고, 운영 평소 사용량(434MB)에서는 압박이 아니다', d.limitMb === Math.round(containerLimitMb() * 0.94) && (d.limitMb < 481 || d.check() === false));
check('최고 사용량을 기억한다', pr.stats().peakMb === 440);
check('무거운 요청: 도우미·검색·글 올리기', isHeavy('POST', '/api/ai/writer') && isHeavy('GET', '/api/live/search') && isHeavy('POST', '/api/community/b/vaundy') && isHeavy('PUT', '/api/community/b/vaundy/3'));
check('가벼운 요청은 계속 받는다: 글 읽기·목록·로그인·홈', !isHeavy('GET', '/api/community/b/vaundy') && !isHeavy('GET', '/api/community/b/vaundy/3') && !isHeavy('POST', '/api/auth/login') && !isHeavy('GET', '/api/live/home') && !isHeavy('GET', '/api/health'));
const src = readFileSync(new URL('../backend/server.mjs', import.meta.url), 'utf8');
check('서버가 캐시·압박·업로드 제한을 실제로 건다', src.includes('app.use(edgeCache())') && src.includes('pressure.pressured()') && (src.match(/return largeBody\(req, res, next\)/g) || []).length === 2 && !/return jsonLarge\(req, res, next\);\n    \}/.test(src));
check('작은 글은 업로드 제한을 거치지 않는다', /len <= 262144\) return jsonLarge/.test(src));
check('부하 상태는 관리 경로에만 있다', src.includes("app.get('/api/admin/load'") && !/api\/health'[^\n]*memoryUsage/.test(src));

/* 실시간 연결 자리: 닫힘 신호가 오지 않아도(프록시가 연결을 붙잡아도) 시간이 지나면 자리가 빈다 */
{
  const mk = () => { const r = new EventEmitter(); r.ended = false; r.end = () => { r.ended = true; }; return r; };
  const slots = createStreamSlots({ maxTotal: 3, maxPerKey: 2, ttlMs: 60 });
  const a1 = mk(), a2 = mk(), a3 = mk(), b1 = mk(), b2 = mk();
  check('방문자당 상한까지 받는다', slots.enter('a', mk(), a1) && slots.enter('a', mk(), a2) && slots.count('a') === 2);
  check('같은 방문자의 다음 연결은 거절', slots.enter('a', mk(), a3) === false && slots.total === 2);
  check('다른 방문자는 받는다', slots.enter('b', mk(), b1) && slots.total === 3);
  check('전체 상한을 넘으면 거절', slots.enter('c', mk(), b2) === false);
  a1.emit('close'); a1.emit('close');
  check('닫히면 자리가 한 번만 빈다', slots.count('a') === 1 && slots.total === 2);
  await new Promise((r) => setTimeout(r, 120));
  check('닫힘 신호가 없어도 최대 유지 시간이 지나면 서버가 끝내고 자리를 비운다', slots.total === 0 && slots.count('a') === 0 && a2.ended && b1.ended);
  a2.emit('close'); b1.emit('close');
  check('늦게 온 닫힘 신호로 자리 수가 음수가 되지 않는다', slots.total === 0 && slots.enter('a', mk(), mk()) && slots.total === 1);
  /* 상대 주소(group) 상한: 방문자 주소를 바꿔 가며 보내도 한 상대가 전체 자리를 다 잡지 못한다 */
  const g = createStreamSlots({ maxTotal: 10, maxPerKey: 2, maxPerGroup: 3, ttlMs: 5000 });
  const r1 = mk(), r2 = mk(), r3 = mk();
  check('주소를 바꿔도 같은 상대는 상대 상한까지만', g.enter('v1', mk(), r1, 'peer') && g.enter('v2', mk(), r2, 'peer') && g.enter('v3', mk(), r3, 'peer') && g.enter('v4', mk(), mk(), 'peer') === false && g.total === 3 && g.groupCount('peer') === 3);
  check('다른 상대는 영향받지 않는다', g.enter('v4', mk(), mk(), 'other') && g.total === 4);
  r1.emit('close'); r1.emit('close');
  check('닫히면 상대 자리도 한 번만 빈다', g.groupCount('peer') === 2 && g.enter('v5', mk(), mk(), 'peer') && g.groupCount('peer') === 3);
  check('상대 정보가 없으면 예전처럼 방문자·전체 상한만 본다', (() => { const n = createStreamSlots({ maxTotal: 2, maxPerKey: 2, maxPerGroup: 1, ttlMs: 5000 }); return n.enter('a', mk(), mk()) && n.enter('a', mk(), mk()) && n.enter('b', mk(), mk()) === false; })());
  /* 닫힘 신호가 오지 않는 프록시 뒤: 상한에 닿으면 충분히 오래된 연결을 끝내고 새 연결을 받는다 */
  let clock = 1000;
  const ev = createStreamSlots({ maxTotal: 5, maxPerKey: 2, maxPerGroup: 4, ttlMs: 60_000, evictAfterMs: 15_000, now: () => clock });
  const e1 = mk(), e2 = mk(), e3 = mk(), e4 = mk();
  ev.enter('a', mk(), e1, 'p'); clock += 1000; ev.enter('a', mk(), e2, 'p');
  check('방금 연 연결은 밀어내지 않는다(여러 창이 서로 끊는 일 방지)', ev.enter('a', mk(), e3, 'p') === false && !e1.ended && ev.count('a') === 2);
  clock += 15_000;
  check('오래된 연결을 끝내고 새 연결을 받는다', ev.enter('a', mk(), e3, 'p') && e1.ended && !e2.ended && ev.count('a') === 2 && ev.total === 2 && ev.groupCount('p') === 2);
  e1.emit('close');
  check('밀려난 연결의 늦은 닫힘 신호로 수가 틀어지지 않는다', ev.count('a') === 2 && ev.total === 2 && ev.groupCount('p') === 2);
  clock += 20_000;
  check('가장 오래된 것부터 차례로 밀려난다', ev.enter('a', mk(), e4, 'p') && e2.ended && !e3.ended && ev.count('a') === 2);
  ev.enter('b', mk(), mk(), 'p'); ev.enter('c', mk(), mk(), 'p');
  clock += 20_000;
  check('상대 상한이 찬 상태에서도 같은 상대의 오래된 연결과 맞바꾸는 것은 된다', ev.groupCount('p') === 4 && ev.enter('a', mk(), mk(), 'p') && ev.groupCount('p') === 4 && ev.total === 4);
  check('맞바꿔도 남의 상대 상한은 넘지 못한다', (() => { const x = createStreamSlots({ maxTotal: 9, maxPerKey: 1, maxPerGroup: 1, ttlMs: 60_000, evictAfterMs: 0, now: () => clock }); const o = mk(); x.enter('a', mk(), o, 'p1'); x.enter('z', mk(), mk(), 'p2'); return x.enter('a', mk(), mk(), 'p2') === false && !o.ended && x.total === 2; })());
  check('기본값은 밀어내지 않는다(기존 동작 유지)', (() => { const x = createStreamSlots({ maxTotal: 9, maxPerKey: 1, ttlMs: 60_000 }); const o = mk(); x.enter('a', mk(), o); return x.enter('a', mk(), mk()) === false && !o.ended; })());
  check('서버가 닫힘 신호 없는 연결을 맞바꾸도록 설정했다', /maxPerKey: 12, evictAfterMs: 15_000/.test(src));
  check('서버가 실시간 연결에 상대 주소 상한을 건다', /streamSlots\.enter\(clientIp\(req\), req, res, clientOf\(req\)\.peer\)/.test(src) && /maxPerGroup:/.test(src));
}
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
