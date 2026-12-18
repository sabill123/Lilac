import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:5467/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const prices = {
  vaundy: ['US$80', 'US$95', 'US$6 / US$5'],
  'mrs-green-apple': ['¥6,050', '¥7,150', '¥550'],
  'back-number': ['US$75', 'US$5'],
  ini: ['US$60', 'US$5'],
  ive: ['¥6,850'],
  aespa: ['¥6,700'],
  ateez: ['¥6,600', '¥7,040', '¥550'],
};
const b = await chromium.launch({ channel: 'chrome' });
const errors = [];
let cases = 0;
try {
  for (const locale of ['ko-KR', 'ja-JP']) {
    const p = await b.newPage({ locale, reducedMotion: 'reduce' });
    p.setDefaultTimeout(14500);
    p.on('pageerror', (e) => errors.push(e.message));
    const go = async (route) => {
      await p.goto(base.href + '#/' + route, { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('#page.is-ready');
    };
    await go('fanclub');
    await p.waitForSelector('#fcQuery');
    const term = locale === 'ko-KR' ? '바운디' : 'DIVE JAPAN';
    await p.fill('#fcQuery', term);
    assert.ok(await p.locator('.fct:visible').count(), term);
    assert.equal(await p.locator('.me-shelf:visible').count(), 0);
    await p.click('#fcReset');
    assert.ok(await p.locator('.me-feature').count());
    for (const [id, want] of Object.entries(prices)) {
      await go('fanclub/' + id);
      await p.waitForSelector(`.me-desk[data-band="${id}"] #meSteps li`);
      assert.equal(await p.locator('#meSteps li').count(), 4);
      const ovs = p.locator('[data-side="ovs"]');
      if (await ovs.count()) await ovs.click();
      const course = p.locator('.pdp-course');
      assert.equal(await course.count(), want.length, id);
      for (let i = 0; i < want.length; i++) {
        await course.nth(i).click();
        assert.ok((await p.innerText('#meSteps')).includes(want[i]), id + ':' + i);
        assert.ok((await p.innerText('#meReceipt')).length > 25);
      }
      if (id === 'vaundy') assert.ok((await p.innerText('#meReceipt')).includes('FAQ'));
      for (const width of [320, 375, 414, 768, 1280]) {
        await p.setViewportSize({ width, height: 844 });
        const failure = await p.evaluate(() => {
          const fail = [];
          if (document.body.scrollWidth > innerWidth + 1) fail.push('overflow');
          for (const el of document.querySelectorAll(
            '.me-actions a, .pdp-course, .pdp-seg button, #meSteps a',
          )) {
            const r = el.getBoundingClientRect();
            if (r.left < 0 || r.right > innerWidth + 1 || r.height < 43.9 || r.width < 43.9)
              fail.push([el.innerText, r.x, r.width, r.height]);
          }
          return fail;
        });
        assert.deepEqual(failure, [], id + locale + width + JSON.stringify(failure));
        cases++;
      }
      const anchors = await p
        .locator('#meSteps a, #pdpJoin, #meReceipt a')
        .evaluateAll((ls) => ls.map((a) => [a.href, a.target, a.rel]));
      assert.ok(
        anchors.every(
          ([href, target, rel]) =>
            href.startsWith('https://') && target === '_blank' && rel.includes('noopener'),
        ),
      );
      if (await ovs.count()) {
        assert.ok(anchors.some(([url]) => url.includes('fc_foreign_reg=1')));
        await p.click('[data-side=jp]');
        assert.equal(await p.locator('#meSteps [href*="fc_foreign_reg"]').count(), 0);
        assert.ok((await p.innerText('#meSteps')).includes('¥'));
      }
      await p.click('.me-actions [data-detail-scroll]');
      assert.ok(p.url().endsWith('fanclub/' + id));
      const top = await p.locator('#pdpHow').boundingBox();
      assert.ok(top.y >= 0 && top.y < 270, JSON.stringify(top));
    }
    await p.route('**/api/live/fanclub-list?*', (r) => r.abort());
    await p.route('**/api/live/artist?*', (r) => r.abort());
    await go('fanclub');
    await p.waitForSelector('.me-offline');
    assert.ok((await p.locator('.fct').count()) >= 3);
    await go('fanclub/vaundy');
    await p.waitForSelector('.me-offline');
    assert.equal(await p.locator('#pdpJoin').getAttribute('href'), 'https://member.vaundy.jp/feature/entry');
    console.log(locale, 'PASS search, courses, navigation, missing API');
    await p.close();
  }
} finally {
  await b.close();
}
assert.deepEqual(errors, []);
console.log('PASS membership layout cases', cases);
