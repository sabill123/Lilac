#!/usr/bin/env node
/** 2026-12 리뉴얼 계약: 한일 길잡이 자료, 아티스트 테마 대비, 번호 페이지, 보던 자리 기억, 문구 경계.
 *  실제 모듈을 그대로 불러 검사한다. 네트워크·계정·DB 쓰기 없음. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';

const APP = new URL('../frontend/src/app/', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, APP), 'utf8');
function load(file, deps = {}, globals = {}) {
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const ctx = vm.createContext({ console, URL, URLSearchParams, encodeURIComponent, setTimeout, clearTimeout, ...globals });
  const exports = {};
  vm.runInContext(`(function(exports,require){${js}\n})`, ctx)(exports, (n) => { if (!(n in deps)) throw Error(`unexpected import ${n} in ${file}`); return deps[n]; });
  return exports;
}
let passed = 0;
const pass = (m) => { passed++; console.log(`PASS ${m}`); };

/* ── 1. 한일 길잡이 자료 ── */
const H = load('howto-data.ts');
{
  const urls = new Set();
  const banned = /대리\s*구매|구매\s*대행|양도|티켓\s*팝니다|代行|譲ります|転売/;
  /* 티켓 재판매·구매 대행 업체가 운영하는 사이트 — 정보 글이라도 싣지 않는다 */
  const resaleHosts = /(^|\.)(tixvoy\.com|japanconcerttickets\.com|viagogo\.[a-z.]+|stubhub\.[a-z.]+|ticketjam\.jp|ticket\.co\.jp|buyee\.jp|zenmarket\.jp|ticketbay\.co\.kr)$/;
  for (const s of H.SOURCES) {
    assert.match(s.url, /^https:\/\/[^\s]+$/, `https 주소: ${s.url}`);
    assert.ok(!urls.has(s.url), `중복 주소: ${s.url}`); urls.add(s.url);
    assert.ok(['kr2jp', 'jp2kr'].includes(s.dir) && s.title.trim() && s.by.trim(), `필수 값: ${s.url}`);
    if (s.date) assert.match(s.date, /^\d{4}-\d{2}(-\d{2})?$/, `날짜 형식: ${s.url}`);
    assert.ok(!banned.test(s.title), `대행·양도 글은 싣지 않는다: ${s.title}`);
    assert.ok(!resaleHosts.test(new URL(s.url).hostname), `재판매·대행 업체 사이트는 싣지 않는다: ${s.url}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(s.title + s.by), `그림 문자 없음: ${s.title}`);
    if (s.kind === 'youtube') assert.match(s.url, /^https:\/\/www\.youtube\.com\/(watch\?v=|shorts\/)[\w-]{11}$/, `유튜브 주소: ${s.url}`);
  }
  assert.match(H.CHECKED, /^\d{4}-\d{2}-\d{2}$/);
  for (const dir of ['kr2jp', 'jp2kr']) {
    const topics = H.TOPICS.filter((t) => t.dir === dir);
    assert.ok(topics.length >= 3, `${dir} 주제 3개 이상`);
    for (const t of topics) assert.ok(H.sourcesFor(dir, t.id).length >= 1, `${dir}/${t.id} 에 확인된 글이 1개 이상`);
  }
  pass(`howto sources: ${H.SOURCES.length} verified-format entries, unique https URLs, dated, no resale/proxy titles, every topic covered`);

  const hosts = new Set(['search.naver.com', 'section.cafe.naver.com', 'www.youtube.com', 'x.com', 'www.google.com', 'www.google.co.jp', 'note.com', 'search.yahoo.co.jp']);
  for (const lang of ['ko', 'ja']) {
    const links = H.searchLinks('아이묭 & <팬클럽>', lang);
    assert.ok(links.length >= 4, `${lang} 검색 창구 4개 이상`);
    for (const l of links) {
      const u = new URL(l.url);
      assert.equal(u.protocol, 'https:'); assert.ok(hosts.has(u.hostname), `허용한 검색 사이트만: ${u.hostname}`);
      assert.ok(!/[<>\s]/.test(l.url), '검색어는 인코딩된다');
      assert.ok(l.label.ko && l.label.ja);
    }
  }
  /* 로스터에 없는 새 아티스트도 손대지 않고 검색 창구가 만들어진다 */
  const q = H.artistQueries({ name: 'Brand New Band 2027', origin: 'jp' }, 'New Club');
  assert.ok(q.some((x) => x.lang === 'ko') && q.some((x) => x.lang === 'ja') && q.every((x) => x.q.includes('Brand New Band 2027') || x.q.includes('New Club')));
  const qk = H.artistQueries({ name: 'NEWGROUP', nameKo: '뉴그룹', nameJa: 'ニューグループ', origin: 'kr' });
  assert.ok(qk.some((x) => x.lang === 'ja' && /ニューグループ|NEWGROUP/.test(x.q)) && qk.some((x) => x.lang === 'ko'));
  pass('howto search: allow-listed hosts only, encoded queries, unknown artists get KO+JA queries automatically');
}

/* ── 2. 아티스트 테마 ── */
{
  const T = load('artist-theme.ts', { './ui': { photoSrc: (src) => src } });
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (c) => { const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const cr = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const check = (th, who) => {
    for (const k of ['accent', 'on', 'ink', 'soft', 'line', 'deep']) assert.match(th[k], /^#[0-9a-f]{6}$/, `${who}.${k}`);
    assert.ok(cr(th.on, th.accent) >= 4.5, `${who}: 포인트 색 위 글자 대비 ${cr(th.on, th.accent).toFixed(2)}`);
    assert.ok(cr(th.ink, '#ffffff') >= 4.5, `${who}: 흰 바탕 위 포인트 글자 대비`);
    assert.ok(cr(th.ink, th.soft) >= 4.5, `${who}: 옅은 바탕 위 포인트 글자 대비 ${cr(th.ink, th.soft).toFixed(2)}`);
    assert.match(th.motif, /^url\("data:image\/svg\+xml,/, `${who}: 무늬는 내장 SVG`);
  };
  const sig = [['mrs-green-apple', 'mga'], ['Mrs. GREEN APPLE', 'mga'], ['YOASOBI'], ['米津玄師'], ['Official髭男dism'], ['あいみょん'], ['BTS'], ['NewJeans'], ['IU'], ['aespa']];
  for (const [name, key] of sig) { const th = T.themeOf({ name }); assert.equal(th.signature, true, `${name} 대표 테마`); if (key) assert.equal(th.key, key); check(th, name); }
  assert.ok(T.SIGNATURE_KEYS.length >= 12 && new Set(T.SIGNATURE_KEYS).size === T.SIGNATURE_KEYS.length, '대표 테마 12팀 이상, 키 중복 없음');
  assert.equal(T.themeLabel(T.themeOf({ name: 'Mrs. GREEN APPLE' }), false), '풋사과');
  for (let i = 0; i < 300; i++) { const th = T.themeOf({ id: `unknown-artist-${i}`, name: `무명 ${i}` }); assert.equal(th.signature, false); check(th, `auto-${i}`); }
  assert.deepEqual(T.themeOf({ id: 'same-id' }), T.themeOf({ id: 'same-id' }), '같은 아티스트는 늘 같은 색');
  const attrs = T.themeAttrs({ name: 'Mrs. GREEN APPLE' });
  assert.ok(/ data-th="mga" data-th-sig style="--th:#[0-9a-f]{6};/.test(attrs) && !/"[^"]*"[^=\s>]*"/.test(attrs.replace(/^ data-th="[^"]*"( data-th-sig)? style="[^"]*"$/, '')), '속성 문자열이 안전하게 닫힌다');
  pass('artist theme: 10 signature lookups + 300 automatic themes meet 4.5:1 on accent/white/soft, deterministic, inline-SVG motifs');
}

/* ── 3. 번호 페이지 ── */
{
  const P = load('pager.ts', { './i18n': { getLocale: () => 'ko' }, './ui': { esc: (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), icon: (n) => `<i data-ic="${n}"></i>` } });
  assert.equal(JSON.stringify(P.pageWindow(1, 1)), JSON.stringify([1]));
  assert.equal(JSON.stringify(P.pageWindow(1, 3)), JSON.stringify([1, 2, 3]));
  assert.equal(JSON.stringify(P.pageWindow(6, 20)), JSON.stringify([1, '…', 4, 5, 6, 7, 8, '…', 20]));
  assert.equal(JSON.stringify(P.pageWindow(20, 20)), JSON.stringify([1, '…', 18, 19, 20]));
  assert.equal(P.pagerHtml(1, 1, () => '#'), '', '한 쪽뿐이면 그리지 않는다');
  const html = P.pagerHtml(2, 3, (p) => `#/community/x?page=${p}&q="a"`, 68);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.ok(html.includes('page=1') && html.includes('page=3') && html.includes('&quot;a&quot;') && html.includes('전체 68건') && html.includes('<b>2</b> / 3'));
  assert.ok(/aria-disabled="true"/.test(P.pagerHtml(1, 3, () => '#')) && /aria-disabled="true"/.test(P.pagerHtml(3, 3, () => '#')), '처음·끝에서는 화살표가 꺼진다');
  pass('pager: window shapes, single-page hidden, one aria-current, escaped hrefs, total and mobile n/N text, disabled ends');
}

/* ── 4. 보던 자리 기억 ── */
{
  const mk = () => {
    const mem = new Map(); const handlers = {};
    const sessionStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
    const history = { state: null, scrollRestoration: 'auto', replaceState(s) { this.state = s; } };
    const window = { scrollY: 0, innerHeight: 800, addEventListener: (k, f) => { (handlers[k] ||= []).push(f); }, scrollTo({ top }) { this.scrollY = top; } };
    const document = { documentElement: { scrollHeight: 5000 } };
    const fire = (k) => (handlers[k] || []).forEach((f) => f());
    return { sessionStorage, history, window, document, fire, mem };
  };
  const env = mk();
  const N = load('nav-memory.ts', {}, { sessionStorage: env.sessionStorage, history: env.history, window: env.window, document: env.document });
  assert.equal(env.history.scrollRestoration, 'manual');
  /* 목록에 처음 들어옴 */
  assert.deepEqual({ ...N.navEnter() }, { back: false, y: 0 });
  const listIdx = env.history.state.lilacNav;
  const a = N.listMemory('concerts', { region: '', shown: 24 });
  assert.equal(a.shown, 24);
  a.region = '関東'; a.shown = 72; a.save();
  env.window.scrollY = 3800; env.fire('scroll');
  /* 상세로 이동(새 기록 항목) */
  env.history.state = null;
  assert.deepEqual({ ...N.navEnter() }, { back: false, y: 0 });
  assert.notEqual(env.history.state.lilacNav, listIdx);
  assert.equal(N.listMemory('concerts', { region: '', shown: 24 }).shown, 24, '새로 들어간 화면은 처음 값');
  env.window.scrollY = 120; env.fire('scroll');
  /* 뒤로 가기 */
  env.history.state = { lilacNav: listIdx };
  const back = N.navEnter();
  assert.deepEqual({ ...back }, { back: true, y: 3800 });
  const b = N.listMemory('concerts', { region: '', shown: 24 });
  assert.deepEqual({ region: b.region, shown: b.shown }, { region: '関東', shown: 72 }, '필터와 펼친 개수가 돌아온다');
  assert.equal(N.listMemory('news', { shown: 8 }).shown, 8, '다른 목록의 값과 섞이지 않는다');
  assert.equal(N.listMemory('concerts', { region: '', shown: '24' }).shown, '24', '형이 다른 저장값은 버린다');
  N.navRestoreScroll(back.y, () => true);
  assert.equal(env.window.scrollY, 3800, '스크롤 위치 복원');
  env.window.scrollY = 0; N.navRestoreScroll(back.y, () => false);
  assert.equal(env.window.scrollY, 0, '다른 화면으로 넘어갔으면 건드리지 않는다');
  /* 같은 화면 다시 그리기(언어 변경 등): 맨 위에서 시작하지만 목록 상태는 유지 */
  assert.deepEqual({ ...N.navEnter() }, { back: false, y: 0 });
  assert.equal(N.listMemory('concerts', { region: '', shown: 24 }).shown, 72);
  /* 저장소를 못 쓰는 환경에서도 동작 */
  const broken = mk(); broken.sessionStorage.getItem = () => { throw Error('denied'); }; broken.sessionStorage.setItem = () => { throw Error('denied'); }; broken.history.replaceState = () => { throw Error('denied'); };
  const N2 = load('nav-memory.ts', {}, { sessionStorage: broken.sessionStorage, history: broken.history, window: broken.window, document: broken.document });
  assert.deepEqual({ ...N2.navEnter() }, { back: false, y: 0 });
  const c = N2.listMemory('x', { shown: 8 }); c.shown = 16; c.save();
  pass('nav memory: new entry starts fresh, back restores filters/more-count/scroll, lists isolated, type-guarded, same-entry rerender, storage-denied safe');
}

/* ── 5. 화면 연결·문구 경계 ── */
{
  const main = read('main.ts');
  const cssImports = [...main.matchAll(/^import '\.\/([\w-]+\.css)';/gm)].map((m) => m[1]);
  assert.deepEqual(cssImports.slice(-3), ['renewal.css', 'zen.css', 'layout-system.css'], 'renewal.css 다음에는 작성·읽기 화면 층(zen.css), 맨 끝에 화면 공통 배치 층(layout-system.css)만 온다');
  assert.ok(/case 'howto': await renderHowto\(root, alive, a\)/.test(main) && /r: 'howto', href: '#\/howto'/.test(main));
  assert.ok(/const nav = navEnter\(\);/.test(main) && /if \(nav\.back\) navRestoreScroll\(nav\.y, alive\)/.test(main));
  const community = read('pages/community.ts');
  assert.ok(/pagerHtml\(r\.page, r\.pages,/.test(community) && !/feed-more|pager-prev/.test(community), '게시판은 번호 페이지');
  assert.ok(/themeAttrs\(b\.artist\)/.test(community) && /refsHtml\(p\.body\)/.test(community) && /rel="nofollow ugc noopener noreferrer"/.test(community));
  assert.ok(/howtoBox\(/.test(read('pages/artists.ts')) && /howtoBox\(/.test(read('pages/fcproduct.ts')));
  assert.ok(/listMemory\(/.test(read('pages/concerts.ts')) && /listMemory\('news'/.test(read('pages/news.ts')));
  /* Lilac 은 대행하지 않는다: 새 화면에 대행으로 읽히는 약속이 없어야 하고, 경계 문구는 있어야 한다 */
  const fresh = ['pages/howto.ts', 'pages/community.ts', 'howto-data.ts'].map(read).join('\n');
  assert.ok(!/구매\s*도우미|결제\s*도움|대신\s*(예매|결제|가입)해\s*드|代行いたし|代わりに(購入|予約)し/.test(fresh + main), '대행으로 읽히는 문구 없음');
  assert.ok(/예매·(가입·)?결제를 대신하지 않습니다/.test(fresh) && /代行しません/.test(fresh), '대신하지 않는다는 안내');
  assert.ok(/대리 구매·양도 거래 글은 올릴 수 없습니다/.test(community));
  const css = read('renewal.css');
  assert.ok(!/background-clip:\s*text|text-shadow|\p{Extended_Pictographic}/u.test(css.replace(/[↗]/g, '')), '그라데이션 글자·글자 발광·그림 문자 없음');
  assert.ok(/@media \(prefers-reduced-motion: reduce\)/.test(css) && /@media \(max-width: 720px\)/.test(css) && /\.pg-b \{[^}]*min-width: 44px; height: 44px/.test(css), '움직임 줄이기·휴대폰 규칙·44px 조작 영역');
  pass('wiring: renewal.css last, #/howto route+nav, numbered pager, themed boards, how-to boxes, list memory, non-agency wording, no gradient text/glow/emoji');
}
{
  const community = read('pages/community.ts'), howto = read('pages/howto.ts');
  const sections = [community, howto, read('pages/artists.ts'), read('pages/home.ts')].join('\n');
  assert.doesNotMatch(sections,/FAN BOARD|FAN GUIDE|rn-eyebrow|fb-hero-copy|fb-fab|fb-compose|ah-tiles|hw-no|hw-lead|hwb-lead|h-release-note|h-fc-intro|themeLabel\(/);
  assert.match(community,/=== 'cards' \? 'cards' : 'rows'/);
  assert.match(community,/no-threads/);
  assert.match(howto,/params.get\('topic'\)/); assert.match(howto,/params.get\('kind'\)/);
  assert.match(howto,/esc\(s.title\)/); assert.match(howto,/esc\(site\)/); assert.match(howto,/esc\(s.by\)/);
  assert.match(howto,/CHECKED.replace/);
  pass('reading order: no duplicate intro stacks, list first, empty board, addressable source filters and provenance');
}
console.log(`\n${passed} checks passed`);
