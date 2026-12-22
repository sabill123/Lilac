/* 트래픽 보호 장치 검증 — CDN 캐시 대상, 큰 업로드 동시 제한, 메모리 압박 시 거절 */
import { edgePolicy, edgeCache, createGate, createPressure, isHeavy } from '../backend/lib/guard.mjs';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const check = (name, ok) => { if (ok) pass++; else { fail++; console.log('  FAIL', name); } };
const mkRes = () => { const r = new EventEmitter(); r.h = {}; r.statusCode = 200; r.set = (k, v) => { r.h[k.toLowerCase()] = v; return r; }; r.get = (k) => r.h[k.toLowerCase()]; r.removeHeader = (k) => { delete r.h[k.toLowerCase()]; }; r.json = (b) => { r.body = b; return r; }; return r; };
const run = (method, path, status, body, pre) => { const res = mkRes(); res.set('Cache-Control', 'no-store'); edgeCache()({ method, path }, res, () => {}); if (pre) res.set('Cache-Control', pre); res.statusCode = status; res.json(body); return res.h; };

check('공연 목록은 CDN 캐시 대상', edgePolicy('GET', '/api/live/concerts')?.ttl === 60);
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
rss = 400 * 1048576; check('조금 내려가도 바로 풀지 않는다(출렁임 방지)', pr.check() === true);
rss = 350 * 1048576; check('85% 아래로 내려가면 풀린다', pr.check() === false && logs.length === 2);
check('최고 사용량을 기억한다', pr.stats().peakMb === 440);
check('무거운 요청: 도우미·검색·글 올리기', isHeavy('POST', '/api/ai/writer') && isHeavy('GET', '/api/live/search') && isHeavy('POST', '/api/community/b/vaundy') && isHeavy('PUT', '/api/community/b/vaundy/3'));
check('가벼운 요청은 계속 받는다: 글 읽기·목록·로그인·홈', !isHeavy('GET', '/api/community/b/vaundy') && !isHeavy('GET', '/api/community/b/vaundy/3') && !isHeavy('POST', '/api/auth/login') && !isHeavy('GET', '/api/live/home') && !isHeavy('GET', '/api/health'));
const src = readFileSync(new URL('../backend/server.mjs', import.meta.url), 'utf8');
check('서버가 캐시·압박·업로드 제한을 실제로 건다', src.includes('app.use(edgeCache())') && src.includes('pressure.pressured()') && (src.match(/return largeBody\(req, res, next\)/g) || []).length === 2 && !/return jsonLarge\(req, res, next\);\n    \}/.test(src));
check('부하 상태는 관리 경로에만 있다', src.includes("app.get('/api/admin/load'") && !/api\/health'[^\n]*memoryUsage/.test(src));
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
