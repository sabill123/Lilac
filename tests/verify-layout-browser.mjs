// 화면 배치: 머리줄·본문·제목이 같은 선에서 시작하는지, 옆으로 넘치지 않는지, 손가락 누름 영역과 구역 이동 위치를 실제 화면에서 잰다.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:5467/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const b = await chromium.launch({ channel: 'chrome' });
let cases = 0;
const wait = (p, ms) => p.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
try {
  for (const [w, h, touch] of [[360, 740, true], [390, 844, true], [768, 1024, true], [1440, 900, false], [1920, 1080, false]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, locale: 'ko-KR', reducedMotion: 'reduce', hasTouch: touch });
    p.setDefaultTimeout(14500);
    for (const path of ['#/fanclub', '#/community', '#/howto', '#/search?q=vaundy', '#/concerts', '#/login', '#/fanclub/vaundy', '#/']) {
      await p.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('main.is-ready, #page.is-ready', { timeout: 14500 }).catch(() => {});
      await wait(p, 700);
      const m = await p.evaluate(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        const left = (sel) => { const e = [...document.querySelectorAll(sel)].find(vis); return e ? Math.round(e.getBoundingClientRect().left) : null; };
        const low = (sel) => [...document.querySelectorAll(sel)].filter(vis).map((e) => Math.round(e.getBoundingClientRect().height)).filter((x) => x < 44);
        return {
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          head: left('header .brand, header a, .top a'),
          h1: left('#page :is(.page-head, .me-head, .tl-page-heading, .fb-dir-top, .hw-heading) h1, #page .tl-page-title'),
          low: { summary: low('#page details > summary'), crumbs: low('#page .crumbs a'), footer: low('.ftr-links a'), back: low('#page .browse-auth-back'), origin: [...document.querySelectorAll('#page .fb-post .fb-origin')].filter(vis).map((e) => { const a = getComputedStyle(e, '::after'); return Math.round(e.getBoundingClientRect().height - (parseFloat(a.top) || 0) - (parseFloat(a.bottom) || 0)); }).filter((x) => x < 44) },
        };
      });
      assert.equal(m.over, 0, `${w} ${path} 옆으로 넘침 ${m.over}px`);
      if (m.h1 !== null && m.head !== null) assert.ok(Math.abs(m.h1 - m.head) <= 1, `${w} ${path} 제목 시작선 ${m.h1} ≠ 머리줄 ${m.head}`);
      if (touch) for (const [k, v] of Object.entries(m.low)) assert.equal(v.length, 0, `${w} ${path} ${k} 누름 영역 44px 미만: ${v.join(',')}`);
      cases++;
    }
    // 팬클럽 상세: 구역 이동을 누르면 구역 제목이 이동 줄 바로 아래에 온다
    await p.goto(new URL('#/fanclub/vaundy', base).href, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.pdp-tabs a[href="#pdpFee"]');
    await wait(p, 600);
    const jump = await p.evaluate(async () => {
      document.querySelector('.pdp-tabs a[href="#pdpFee"]').click();
      await new Promise((r) => setTimeout(r, 1400));
      const tab = document.querySelector('.pdp-tabs').getBoundingClientRect();
      const sec = document.getElementById('pdpFee');
      const hd = (sec.querySelector('h2,h3') || sec).getBoundingClientRect();
      return { tab: Math.round(tab.bottom), head: Math.round(hd.top), body: Math.round(document.querySelector('.pdp-detail').getBoundingClientRect().left), tabs: Math.round(document.querySelector('.pdp-tabs a').getBoundingClientRect().left) };
    });
    assert.ok(jump.head >= jump.tab && jump.head - jump.tab <= 90, `${w} 구역 제목 ${jump.head} 이 이동 줄 아래 ${jump.tab} 에서 0~90px 안에 있어야 함`);
    if (w >= 1024) assert.ok(Math.abs(jump.body - jump.tabs) <= 24, `${w} 이동 줄 ${jump.tabs} 과 본문 단 ${jump.body} 시작선`);
    cases++;
    await p.close();
  }
} finally {
  await b.close();
}
console.log(`PASS layout browser: ${cases} cases`);
