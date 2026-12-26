/* 검색용 일정·가이드 페이지: 없는 접수를 있다고 하지 않는지, 원문을 바꾸지 않는지, 고장 때 빈 페이지가 남지 않는지 */
import { readFileSync } from 'node:fs';
import { mergeConcerts, openTickets, schedulePage, rss, ics, createScheduleHandler, scheduleSitemap } from '../frontend/schedule-pages.mjs';
import { howtoPage, howtoUrls, loadDocs, PAGES } from '../frontend/guide-pages.mjs';
let pass = 0, fail = 0;
const check = (n, ok) => { ok ? pass++ : (fail++, console.error('FAIL', n)); };
const now = Date.parse('2026-12-26T12:00:00+09:00'), at = (d) => `2026-12-${d}T23:59:00+09:00`;
const show = (o) => ({ id: 'a:1', title: 'Live <b>', performer: 'Vaundy', venue: '올림픽홀', startDate: '2027-01-10', url: 'https://a.example/1', providerLabel: 'NOL 티켓', ...o });
const m = mergeConcerts([show(), show({ id: 'b:1', providerLabel: '멜론티켓', url: 'https://b.example/1' }), show({ id: 'c', startDate: '2027-02-01', title: 'Other' }), show({ id: 'd', startDate: '2026-12-01', performer: 'Past', title: 'Past' }), show({ id: 'e', title: 'シャトルバス', performer: 'Bus' })], '2026-12-26');
check('같은 날 같은 공연은 한 줄, 예매처는 둘', m[0].shops.length === 2);
check('날짜가 다르면 따로', m.length === 2);
check('지난 공연과 버스표는 뺀다', !m.some((x) => /Past|バス/.test(x.title)));
const tix = [show({ id: 't1', closesAt: at(30), condition: '海外在住; 会員, のみ', overseasOk: true, lottery: true, saleType: '先行<東京>' }), show({ id: 't2', closesAt: at(20) }), show({ id: 't3', closesAt: at(29), status: 'soldout' }), show({ id: 't4', closesAt: at(28), unconfirmed: true }), show({ id: 't5', ticketOpenAt: at(27), closesAt: null })];
check('마감 지난 것·매진·확인 중은 접수 목록에서 뺀다', openTickets(tix, now).map((x) => x.id).join() === 't5,t1');
const html = schedulePage('tickets', 'ko', { items: tix, fetchedAt: '2026-12-26T02:00:00Z' }, now);
check('글자를 그대로 보여 주고 태그로 실행하지 않는다', html.includes('先行&lt;東京&gt;') && !html.includes('Live <b>'));
check('건수·확인 시각·원문 조건', html.includes('접수 2건') && html.includes('2026.12.26 11:00 확인') && html.includes('海外在住; 会員, のみ'));
check('두 언어가 서로 가리킨다', html.includes('hreflang="ja"') && html.includes('/schedule/ja/tickets/'));
check('위험한 주소는 링크로 만들지 않는다', !schedulePage('concerts', 'ko', { items: [show({ url: 'javascript:alert(1)' })] }, now).includes('javascript:'));
check('접수가 없으면 없다고 쓴다', schedulePage('tickets', 'ja', { items: [] }, now).includes('確認できている受付はありません'));
const cal = ics('ko', { items: tix }, now), lines = cal.split('\r\n');
check('캘린더 줄은 75옥텟 이하', lines.every((l) => Buffer.byteLength(l) <= 75));
check('캘린더에는 앞으로의 시작·마감만', (cal.match(/BEGIN:VEVENT/g) || []).length === 2 && cal.includes('DTSTART:20261230T145900Z') && cal.includes('DTSTART:20261227T145900Z'));
check('쉼표·세미콜론을 이스케이프', cal.replaceAll('\r\n ', '').includes('海外在住\\; 会員\\, のみ'));
check('RSS 는 진행 중 접수만', (rss('ko', { items: tix }, now).match(/<item>/g) || []).length === 2);
check('실시간 사이트맵 네 주소', (scheduleSitemap(now).match(/<loc>/g) || []).length === 4);
const run = async (url, load, method = 'GET') => { const h = {}; let body; const res = { statusCode: 0, setHeader: (k, v) => { h[k] = v; }, end: (b) => { body = b; } }; await createScheduleHandler({ load, now: () => now })({ method, url }, res); return { code: res.statusCode, h, body }; };
let r = await run('/api/schedule?lang=ko&view=concerts', async () => ({ items: [] }));
check('공연 목록이 비면 저장하지 않는 503', r.code === 503 && r.h['Cache-Control'] === 'no-store');
r = await run('/api/schedule?lang=ko&view=tickets', async () => { throw new Error('secret-host'); });
check('백엔드 오류 문구를 내보내지 않는다', r.code === 503 && !r.body.includes('secret-host'));
let asked; r = await run('/api/schedule?lang=ja&view=ics', async (...a) => { asked = a.join(); return { items: tix }; });
check('일본어는 일본판 자료', asked === 'tickets,jp' && r.h['Content-Type'].startsWith('text/calendar') && /s-maxage=1800/.test(r.h['Cache-Control']));
check('모르는 화면 404, 쓰기 405', (await run('/api/schedule?view=../x', async () => ({}))).code === 404 && (await run('/api/schedule?view=rss', async () => ({}), 'POST')).code === 405);
const docs = await loadDocs();
for (const slug of Object.keys(PAGES)) for (const j of [0, 1]) {
  const p = howtoPage(slug, j, docs), ld = JSON.parse(p.match(/ld\+json">(.*?)<\/script>/)[1]);
  check(`가이드 ${slug} ${j}`, (p.match(/<h1>/g) || []).length === 1 && p.includes(`lang="${j ? 'ja' : 'ko'}"`) && !/undefined|\[object/.test(p) && ld.inLanguage === (j ? 'ja' : 'ko'));
}
check('FAQ 구조화 자료는 화면 글과 같다', JSON.parse(howtoPage('faq', 0, docs).match(/ld\+json">(.*?)<\/script>/)[1]).mainEntity.length === docs.faqDocs(false).length);
check('가이드 주소 여덟 개', howtoUrls().flat().length === 8);
const v = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')), api = v.routes.findIndex((x) => x.src === '/api/(.*)');
for (const u of ['/schedule/ko/concerts/', '/schedule/ja/tickets', '/schedule/ko/rss.xml', '/schedule/ja/tickets.ics', '/sitemap-live.xml']) { const i = v.routes.findIndex((x) => x.src && new RegExp(`^${x.src}$`).test(u) && x.dest); check('라우트 ' + u, i >= 0 && i < api && v.routes[i].dest.startsWith('/api/schedule')); }
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
