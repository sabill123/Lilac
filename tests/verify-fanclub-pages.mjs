// 검색·공유용 정적 팬클럽 가이드: 앱과 같은 자료에서 만들고, 주소·언어 표시·근거 링크가 맞는지 본다.
import assert from 'node:assert/strict';
import { loadGuides, guidePage, indexPage, sitemap, pathOf, SITE } from '../frontend/fanclub-pages.mjs';
let pass = 0; const check = (name, ok) => { assert.ok(ok, name); pass++; };
const items = await loadGuides();
check('직접 검토 7팀 + 조사 25팀', items.length === 32 && new Set(items.map((x) => x.id)).size === 32 && items.filter((x) => x.direct).length === 7);
check('사이트 주소는 https 이고 예시 도메인이 아니다', /^https:\/\/[^/]+$/.test(SITE) && !SITE.includes('example'));
for (const [j, lang] of ['ko', 'ja'].entries()) {
  for (const x of items) {
    const html = guidePage(x, j, items.slice(0, 3));
    const url = SITE + pathOf(lang, x.id);
    assert.ok(html.startsWith(`<!doctype html><html lang="${lang}">`), `${x.id} ${lang} lang`);
    assert.ok(html.includes(`<link rel="canonical" href="${url.replaceAll('&', '&amp;')}">`), `${x.id} ${lang} canonical`);
    assert.ok(html.includes('hreflang="ko"') && html.includes('hreflang="ja"'), `${x.id} hreflang`);
    assert.ok(!/undefined|\[object Object\]|NaN/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), `${x.id} ${lang} 빈 값`);
    assert.ok(html.includes(x.g.name.replaceAll('&', '&amp;')) && html.includes('data-content-original'), `${x.id} 이름·원어 표기`);
    assert.ok(![...html.matchAll(/href="(http:[^"]*)"/g)].length, `${x.id} http 링크 없음`);
    assert.ok([...html.matchAll(/target="_blank" rel="([^"]*)"/g)].every((m) => m[1].includes('noopener')), `${x.id} 새 창 링크 보호`);
    const prices = [...(x.g.ovs || []), ...(x.g.jp || [])].map((p) => p.price);
    assert.ok(prices.length && prices.every((p) => html.includes(p.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'))), `${x.id} 금액 원문 그대로`);
    assert.ok(html.includes(x.checked.replaceAll('-', '.')), `${x.id} 확인일`);
  }
  const idx = indexPage(items, j);
  assert.ok(items.every((x) => idx.includes(`href="${pathOf(lang, x.id)}"`)), `${lang} 목록에 전 팀`);
}
check('팀별 페이지 64개: 주소·언어·근거·금액·확인일', true);
const conflict = guidePage(items.find((x) => x.id === 'vaundy'), 0, []);
check('금액이 서로 다른 코스는 경고를 붙인다', conflict.includes('공식 페이지끼리 금액이 다릅니다') && conflict.includes('US$6 / US$5'));
const hige = items.find((x) => x.id === 'official髭男dism');
const higeKo = guidePage(hige, 0, []), higeJa = guidePage(hige, 1, []);
check('히게단: 해외 달러 금액·세금 별도·예전 엔화 표와 다르다는 경고·W회원 제외·공식 입회 주소 (한국어·일본어)',
  ['US$60', 'US$70', '세금 별도', '공식 페이지끼리 금액이 다릅니다', 'W회원 선행', 'https://fc.higedan.com/feature/introduction_fc', 'https://fc.higedan.com/news/detail/101500'].every((t) => higeKo.includes(t)) &&
  ['US$60', 'US$70', '税別', 'W会員先行', '入会金1,100円 + 年会費5,500円'].every((t) => higeJa.includes(t)) &&
  !hige.direct && hige.g.level === 'full' && hige.g.sources.every((u) => /^https:\/\/fc\.higedan\.com\//.test(u)));
const page = (id, j) => guidePage(items.find((x) => x.id === id), j, []);
check('요루시카: 거주지별 웹·앱 회비와 체크카드 조건 (한국어·일본어)', ['5USD', '6USD', '세금 별도', '550円', '660円', '동작을 보장하지 않습니다', '2026.12.23'].every((t) => page('yorushika', 0).includes(t)) && ['5USD', '6USD', '税別', '550円', '動作保証外'].every((t) => page('yorushika', 1).includes(t)) && !page('yorushika', 0).includes('앱에서는 가입'));
check('해외 거주자 티켓 조건: 공식으로 확인한 내용만 싣고 접수가 끝났다는 것을 밝힌다. 커뮤니티 댓글은 싣지 않는다', ['해외 거주자 티켓 신청', '950엔', '모두 끝났습니다', '리세일', 'https://zutomayo.net/apicula/'].every((t) => page('zutomayo', 0).includes(t)) && ['海外在住者のチケット申込', '950円'].every((t) => page('zutomayo', 1).includes(t)) && ['+82', '선행을 이용하지 못할 수'].every((t) => page('radwimps', 0).includes(t)) && ['インバウンド先行', '팬클럽 가입은 적혀 있지 않았습니다', '2026.9.16에 끝났습니다'].every((t) => page('yorushika', 0).includes(t)) && page('yorushika', 1).includes('海外在住者のチケット申込') && ['yorushika', 'radwimps', 'zutomayo'].every((id) => [0, 1].every((j) => !/제보|利用者からの情報|dcinside/i.test(page(id, j)))));
check('즛토마요·RADWIMPS: 해외 가입 근거와 제한, 일본 거주자 표제로 쓰지 않음', ['6,600円', 'EMS', '참가하지 못할 수 있다', '신용카드 이용을 정지', 'https://zutomayo.net/faq/'].every((t) => page('zutomayo', 0).includes(t)) && ['6050円', '7,200円', '일본어뿐', 'https://faq.bokunchi.radwimps.jp/'].every((t) => page('radwimps', 0).includes(t)) && ['zutomayo', 'radwimps'].every((id) => page(id, 0).includes('<h2>공식 표기 회비</h2>') && page(id, 1).includes('<h2>公式記載の会費</h2>') && !page(id, 0).includes('<h2>일본에 사는 경우</h2>')));
const noOvs = guidePage(items.find((x) => x.id === 'snow-man'), 0, []);
check('해외 코스가 없는 팀은 규정 메모를 보여 주고 순서 아닌 내용을 순서로 쓰지 않는다', noOvs.includes('회원규약') && !noOvs.includes('<ol class="steps">'));
check('악성 문자열은 태그로 들어가지 않는다', !guidePage({ id: 'x', checked: '2026-12-22', direct: false, g: { name: '<img src=x onerror=1>', club: '"><script>', entry: 'javascript:alert(1)', intro: ['a', 'b'], jp: [{ title: ['t', 't'], price: '<b>', note: ['', ''], pay: ['', ''], renew: ['', ''] }], sources: ['http://plain.example/', 'https://ok.example/'] } }, 0, []).match(/<img|"><script>|javascript:|href="http:/));
const sm = sitemap(items);
check('사이트맵: 홈 + 목록 2 + 팀별 64 + 예매 안내 8, 예시 도메인 없음', (sm.match(/<loc>/g) || []).length === 3 + items.length * 2 + 8 && items.every((x) => sm.includes(SITE + pathOf('ko', x.id)) && sm.includes(SITE + pathOf('ja', x.id))) && !sm.includes('example') && sm.includes('<lastmod>2026-12-22</lastmod>'));
console.log(`PASS fanclub static pages: ${pass} checks`);
