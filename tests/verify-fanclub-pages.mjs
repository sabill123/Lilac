// 검색·공유용 정적 팬클럽 가이드: 앱과 같은 자료에서 만들고, 주소·언어 표시·근거 링크가 맞는지 본다.
import assert from 'node:assert/strict';
import { loadGuides, guidePage, indexPage, sitemap, pathOf, SITE } from '../frontend/fanclub-pages.mjs';
let pass = 0; const check = (name, ok) => { assert.ok(ok, name); pass++; };
const items = await loadGuides();
check('직접 검토 7팀 + 조사 22팀', items.length === 29 && items.filter((x) => x.direct).length === 7);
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
check('팀별 페이지 58개: 주소·언어·근거·금액·확인일', true);
const conflict = guidePage(items.find((x) => x.id === 'vaundy'), 0, []);
check('금액이 서로 다른 코스는 경고를 붙인다', conflict.includes('공식 페이지끼리 금액이 다릅니다') && conflict.includes('US$6 / US$5'));
const noOvs = guidePage(items.find((x) => x.id === 'snow-man'), 0, []);
check('해외 코스가 없는 팀은 규정 메모를 보여 주고 순서 아닌 내용을 순서로 쓰지 않는다', noOvs.includes('회원규약') && !noOvs.includes('<ol class="steps">'));
check('악성 문자열은 태그로 들어가지 않는다', !guidePage({ id: 'x', checked: '2026-12-22', direct: false, g: { name: '<img src=x onerror=1>', club: '"><script>', entry: 'javascript:alert(1)', intro: ['a', 'b'], jp: [{ title: ['t', 't'], price: '<b>', note: ['', ''], pay: ['', ''], renew: ['', ''] }], sources: ['http://plain.example/', 'https://ok.example/'] } }, 0, []).match(/<img|"><script>|javascript:|href="http:/));
const sm = sitemap(items);
check('사이트맵: 홈 + 목록 2 + 팀별 58, 예시 도메인 없음', (sm.match(/<loc>/g) || []).length === 61 && !sm.includes('example') && sm.includes('<lastmod>2026-12-22</lastmod>'));
console.log(`PASS fanclub static pages: ${pass} checks`);
