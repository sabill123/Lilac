/* 방문 집계 검증 — 방문자 중복 제거, 로봇 제외, 날짜 경계(KST), 입력 검증, 저장·복원, 공개 요약 범위 */
import { createMetrics } from '../backend/lib/metrics.mjs';
let pass = 0, fail = 0; const check = (n, ok) => { if (ok) pass++; else { fail++; console.log('  FAIL', n); } };
const store = new Map(); const readJson = async (k, fb) => (store.has(k) ? JSON.parse(store.get(k)) : fb); const writeJson = async (k, v) => { store.set(k, JSON.stringify(v)); };
let t = Date.UTC(2026, 11, 22, 14, 0, 0); // KST 23:00
const UA = 'Mozilla/5.0 (iPhone) Safari', mk = () => createMetrics({ readJson, writeJson, now: () => t, flushMs: 0, log: () => {} });
const m = mk();
check('사람 방문은 센다', (await m.hit({ ip: '1.1.1.1', ua: UA, route: 'fanclub', ref: 'www.threads.com', utm: 'threads' })) === true);
await m.hit({ ip: '1.1.1.1', ua: UA, route: 'community', ref: 'www.threads.com' });
await m.hit({ ip: '2.2.2.2', ua: UA, route: '', ref: '' });
check('로봇·빈 UA 는 세지 않는다', (await m.hit({ ip: '3.3.3.3', ua: 'Googlebot/2.1', route: 'fanclub' })) === false && (await m.hit({ ip: '3.3.3.3', ua: '', route: 'fanclub' })) === false && (await m.hit({ ip: '3.3.3.3', ua: 'curl/8', route: 'fanclub' })) === false);
await m.hit({ ip: '4.4.4.4', ua: UA, route: '<script>', ref: 'javascript:alert(1)', utm: 'A B<>' });
let d = (await m.detail()).days.at(-1);
check('페이지뷰 4, 방문자 3', d.views === 4 && d.visitors === 3 && d.date === '2026-12-22');
check('화면별: 잘못된 이름은 other', d.routes.fanclub === 1 && d.routes.community === 1 && d.routes.home === 1 && d.routes.other === 1 && !('<script>' in d.routes));
check('유입 경로는 첫 방문만, 잘못된 값은 direct', d.refs['threads.com'] === 1 && d.refs.direct === 2 && Object.keys(d.refs).length === 2);
check('utm 은 형식이 맞을 때만', d.utm.threads === 1 && Object.keys(d.utm).length === 1);
await m.count('signups'); await m.count('posts'); await m.count('hack');
check('가입·글 수', (await m.detail()).days.at(-1).signups === 1 && (await m.detail()).days.at(-1).posts === 1);
check('저장된다', (await m.flush()) === true && store.has('metrics'));
const raw = store.get('metrics');
check('IP·UA 원문은 저장하지 않는다', !raw.includes('1.1.1.1') && !raw.includes('iPhone'));
const m2 = mk(); await m2.hit({ ip: '1.1.1.1', ua: UA, route: 'fanclub' });
d = (await m2.detail()).days.at(-1);
check('재시작해도 같은 날 같은 방문자를 다시 세지 않는다', d.views === 5 && d.visitors === 3);
t += 3600_000 + 60_000; // KST 다음 날 00:01
await m2.hit({ ip: '1.1.1.1', ua: UA, route: 'fanclub' });
const s = await m2.summary();
check('날짜가 바뀌면 새 날로 센다(KST)', s.days.length === 2 && s.days[1].date === '2026-12-23' && s.days[1].visitors === 1);
check('공개 요약에는 합계만 있다', s.total.views === 6 && s.total.visitors === 4 && !JSON.stringify(s).includes('threads.com') && !('routes' in s.days[0]));
check('공개 유입은 네 갈래와 우리 표식의 합계만', s.campaign.threads === 1 && Object.keys(s.source).join() === 'search,direct,other' && s.source.search + s.source.direct + s.source.other === 4);
await m2.hit({ ip: '8.8.8.1', ua: UA, ref: 'm.search.naver.com' }); await m2.hit({ ip: '8.8.8.2', ua: UA, ref: 'cafe.naver.com', utm: 'buy-now' }); await m2.hit({ ip: '8.8.8.3', ua: UA, ref: 'www.google.co.kr', utm: 'dc-kinggnu' });
const s2 = await m2.summary();
check('검색만 검색으로 세고 모르는 표식은 공개하지 않는다', s2.source.search === s.source.search + 2 && s2.source.other === s.source.other + 1 && s2.campaign['dc-kinggnu'] === 1 && !('buy-now' in s2.campaign));
for (let i = 0; i < 80; i++) await m2.hit({ ip: '9.9.9.' + i, ua: UA, route: 'r' + i, ref: `site${i}.example.com` });
d = (await m2.detail()).days.at(-1);
check('종류가 많아지면 묶는다(메모리 상한)', Object.keys(d.routes).length <= 61 && d.routes._other > 0 && Object.keys(d.refs).length <= 61);
console.log(`${pass} passed, ${fail} failed`); if (fail) process.exit(1);
