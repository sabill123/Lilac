import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import sources from '../frontend/src/app/pilot/sources.json' with { type: 'json' };
const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:5467/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const b = await chromium.launch({ channel: 'chrome' });
const proof = process.env.PILOT_SCREENSHOTS;
const errors = [];
try {
  for (const locale of ['ko-KR', 'ja-JP']) {
    const p = await b.newPage({ locale, viewport: { width: 1024, height: 900 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(6500);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (r) =>
      new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort(),
    );
    if (!process.env.REAL_TIME)
      await p.route('**/api/time*', (r) =>
        r.fulfill({
          json: {
            epochMs: Date.parse('2026-12-18T23:00:00+09:00'),
            timeZone: 'Asia/Seoul',
            utcOffsetMinutes: 540,
          },
        }),
      );
    if (!process.env.REAL_TIME)
      await p.route('**/api/live/notice-check', (r) =>
        r.fulfill({
          json: Object.fromEntries(
            Object.entries(sources).map(([k, v]) => [
              k,
              { state: 'same', at: Date.parse('2026-12-18T22:58:00+09:00'), hash: v.hash },
            ]),
          ),
        }),
      );
    const go = async (route) => {
      await p.goto(base.href + '#/' + route, { waitUntil: 'domcontentloaded' });
    };
    await go('plan/vaundy-tokyo');
    await p.waitForSelector('[data-save-round]');
    for (const [key, val] of Object.entries({
      region: 'kr',
      plan: 'month',
      count: '2',
      phone: 'no',
      card: 'yes',
      app: 'yes',
      age: 'yes',
    }))
      await p.selectOption(`select[name=${key}]`, val);
    const submit = async () => {
      await p.click('.pl-form button');
      return p.locator('[data-verdict]').evaluateAll((els) => els.map((el) => el.dataset.verdict));
    };
    const result = await submit();
    console.log(locale, result);
    assert.deepEqual(result, ['conditional', 'upcoming']);
    await p.selectOption('[name=region]', 'jp');
    assert.equal((await submit())[0], 'blocked');
    await p.selectOption('[name=region]', 'kr');
    await p.selectOption('[name=plan]', 'year');
    assert.equal((await submit())[0], 'eligible');
    if (proof) {
      await p.setViewportSize({ width: 1024, height: 1160 });
      await p
        .locator('.pl-compare')
        .evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 82));
      await p.screenshot({ path: `${proof}/${locale}-compare.jpg` });
    }
    await p.selectOption('[data-show]', { index: 1 });
    await p.click('[data-save-round=premium]');
    await p.waitForSelector('[data-saved] a');
    await p.click('[data-save-round=premium]');
    await p.click('[data-saved] a');
    await p.waitForSelector('#agenda article');
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#agenda article');
    assert.equal(await p.locator('#agenda article').count(), 5);
    await p.locator('[data-field=alert]').first().check();
    await p.waitForSelector('[data-field=alert]:checked');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-export]')]);
    const payload = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(payload, /BEGIN:VALARM/);
    assert.match(payload, /DTSTART:20280212T070000Z/);
    assert.equal(payload.match(/BEGIN:VEVENT/g).length, 5);
    await p.locator('[data-field=done]').first().check();
    await p.waitForSelector('[data-field=done]:checked');
    if (proof) {
      await p
        .locator('#agenda')
        .evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 82));
      await p.screenshot({ path: `${proof}/${locale}-agenda.jpg` });
    }
    await p.locator('[data-remove]').first().click();
    await p.waitForFunction(() => document.querySelectorAll('#agenda article').length === 4);
    for (const [path, selector] of [
      ['plan/ringojam-shadows', '[data-verdict=closed]'],
      ['plan/taeyeon-fly-seoul', '[data-verdict=closed]'],
      ['search?q=Vaundy', '.pl-list'],
      ['plan/vaundy-tokyo', '.pl-form'],
      ['my', '#agenda article'],
    ]) {
      await go(path);
      await p.waitForSelector(selector);
      for (const width of [320, 375, 414, 768, 1280]) {
        await p.setViewportSize({ width, height: 840 });
        const check = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (check > 1) errors.push([locale, path, width, check]);
      }
    }
    await p.route('**/api/live/notice-check', (r) =>
      r.fulfill({ json: { tokyo: { state: 'changed', at: Date.now(), hash: 'new' } } }),
    );
    await go('plan/vaundy-tokyo');
    await p.waitForSelector('.pl-form');
    await p.waitForSelector('[data-verdict=unknown]');
    assert.equal(await p.locator('[data-save-round]').count(), 0);
    await p.route('**/api/live/home?*', (r) => r.abort());
    await go('');
    await p.waitForSelector('.pl-list');
    assert.ok(await p.locator('.pl-list a[target=_blank]').count());
    console.log(locale, 'PASS guest, calendar, changed notice, fallback');
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally {
  console.log('errors', errors);
  await b.close();
}
