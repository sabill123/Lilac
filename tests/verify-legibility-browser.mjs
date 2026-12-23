// 가시성: 글씨와 바탕의 대비, 입력칸 테두리·안내글, 가장 작은 글씨, 커뮤니티 가수 줄 칸 너비, 아티스트 테마색이 흰 읽기 면으로 새지 않는지를 실제 화면에서 잰다.
// 사진 위 글씨는 화면 값만으로 확정할 수 없어 이 시험의 통과 조건에서 빼고, 그림자·가림막이 걸려 있는지만 본다.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const req = createRequire(import.meta.url);
const { chromium } = req('playwright');
const audit = req('./lib/legibility-audit.js');
const base = new URL(process.argv[2] || 'http://127.0.0.1:5467/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const b = await chromium.launch({ channel: 'chrome' });
let cases = 0;
const open = async (p, path) => {
  await p.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('main.is-ready, #page.is-ready', { timeout: 14500 }).catch(() => {});
  await p.evaluate(async () => { const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 70)); } window.scrollTo(0, 0); await new Promise((r) => setTimeout(r, 700)); });
};
try {
  // 1) 커뮤니티 첫 화면 가수 줄: 모든 칸과 사진이 실제 너비를 갖고, 줄이 옆으로 넘치지 않는다
  for (const w of [360, 390, 700, 920, 1060, 1440]) {
    const p = await b.newPage({ viewport: { width: w, height: 844 }, locale: 'ko-KR', reducedMotion: 'reduce' });
    await open(p, '#/community'); await p.waitForSelector('#hubGrid > *', { state: 'attached' });
    const g = await p.evaluate(() => { const ul = document.querySelector('#hubGrid'); return { over: ul.scrollWidth - ul.clientWidth, cells: [...ul.children].map((li) => Math.round(li.getBoundingClientRect().width)), imgs: [...ul.querySelectorAll('.fb-at-img')].map((i) => Math.round(i.getBoundingClientRect().width)) }; });
    assert.ok(g.cells.length >= 4, `${w} 가수 줄 칸 수 ${g.cells.length}`);
    assert.ok(Math.min(...g.cells) >= 64, `${w} 가수 줄에 좁은 칸: ${g.cells.join(',')}`);
    assert.ok(Math.min(...g.imgs) >= 64, `${w} 가수 사진 너비: ${g.imgs.join(',')}`);
    assert.ok(g.over <= 1, `${w} 가수 줄 옆으로 넘침 ${g.over}px`);
    cases++; await p.close();
  }
  // 2) 화면별 대비·테두리·안내글·가장 작은 글씨
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, locale: 'ko-KR', reducedMotion: 'reduce' });
    p.setDefaultTimeout(14500);
    for (const path of ['#/fanclub', '#/fanclub/vaundy', '#/fanclub/mrs-green-apple', '#/community', '#/community/fanclub', '#/concerts', '#/howto', '#/login', '#/signup', '#/search?q=vaundy', '#/artists', '#/news', '#/goods', '#/chart', '#/assist']) {
      await open(p, path);
      const list = Object.entries(await p.evaluate(audit)).map(([k, v]) => ({ k, ...v }));
      const say = (a) => a.map((x) => `${x.r} ${x.fg}/${x.bg} ${x.fs}px ${x.k} "${x.t}"`).join(' | ');
      const low = list.filter((x) => /대비/.test(x.f) && !x.img && !x.dis);
      assert.equal(low.length, 0, `${w} ${path} 바탕과 대비 4.5:1(큰 글씨 3:1) 미만: ${say(low)}`);
      const edge = list.filter((x) => x.f === '테두리' && !x.dis);
      assert.equal(edge.length, 0, `${w} ${path} 입력칸 테두리 3:1 미만: ${say(edge)}`);
      const ph = list.filter((x) => x.f === '안내글');
      assert.equal(ph.length, 0, `${w} ${path} 입력칸 안내글 4.5:1 미만: ${say(ph)}`);
      const tiny = list.filter((x) => x.fs > 0 && x.fs < 11);
      assert.equal(tiny.length, 0, `${w} ${path} 11px보다 작은 글씨: ${say(tiny)}`);
      cases++;
    }
    // 3) 아티스트 테마색이 입력 도움의 흰 읽기 면으로 새지 않는다
    for (const id of ['vaundy', 'mrs-green-apple']) {
      await open(p, '#/fanclub/' + id);
      const bg = await p.evaluate(() => { const e = document.querySelector('#page .assistance'); return e ? getComputedStyle(e).backgroundColor : null; });
      if (bg !== null) assert.equal(bg, 'rgb(255, 255, 255)', `${w} ${id} 입력 도움 바탕 ${bg}`);
      cases++;
    }
    // 4) 아티스트 화면: 사진 위 글씨에 그림자가 있고, 더 보기 화살표가 두 번 그려지지 않는다
    await open(p, '#/artist/mrs-green-apple');
    const a = await p.evaluate(() => ({
      photo: !!document.querySelector('.ah-hero.is-photo'),
      shadow: [...document.querySelectorAll('.ah-hero.is-photo :is(h1, .ah-alt, .ah-links a, .ah-credit)')].map((e) => getComputedStyle(e).textShadow),
      twice: [...document.querySelectorAll('#page a.more')].filter((e) => e.querySelector('.ic') && !['none', 'normal'].includes(getComputedStyle(e, '::after').content)).length,
      more: document.querySelectorAll('#page a.more').length,
    }));
    if (a.photo) assert.ok(a.shadow.length > 0 && a.shadow.every((s) => s && s !== 'none'), `${w} 사진 위 글씨 그림자 없음: ${a.shadow.join(' / ')}`);
    assert.ok(a.more > 0, `${w} 더 보기 링크 없음`);
    assert.equal(a.twice, 0, `${w} 더 보기 화살표가 두 번 그려진 링크 ${a.twice}개`);
    cases++; await p.close();
  }
  console.log(`verify-legibility-browser: ${cases} cases passed`);
} finally { await b.close(); }
