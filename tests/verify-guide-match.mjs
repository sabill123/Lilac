#!/usr/bin/env node
/** 팬클럽 가이드: 자동 조회 결과와 검토 자료 연결, 거주지 표시, 자료 형식, 사진 축소 주소 규칙. 네트워크 없음. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
const APP = new URL('../frontend/src/app/', import.meta.url), read = (p) => fs.readFileSync(new URL(p, APP), 'utf8');
const load = (file, deps, globals = {}) => { const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText; const exports = {}; vm.runInContext(`(function(exports,require){${js}\n})`, vm.createContext({ console, URL, URLSearchParams, ...globals }))(exports, (n) => { if (!(n in deps)) throw Error(`${file}: ${n}`); return deps[n]; }); return exports; };
const more = JSON.parse(read('membership/more.json')); let lang = 'ko';
const guides = load('membership/guides.ts', { './more.json': more }), bill = load('membership/bill.ts', {});
const desk = load('membership/desk.ts', { '../ui': { esc: String, icon: () => '', photoSrc: (s) => s, photoFallback: () => '', PHOTO_ERROR: '' }, '../pages/_safety': { safeExternal: String }, '../i18n': { getLocale: () => lang }, './guides': guides, './bill': bill });
let n = 0; const check = (name, fn) => { fn(); n++; console.log('ok', name); };
const row = (artistId, entry, o = {}) => ({ artistId, found: true, entry, photo: null, ...o });
check('확인한 공식 사이트 어느 쪽 주소로 찾아도 검토 자료를 쓴다', () => {
  assert.equal(desk.matchGuide(row('yorushika', 'https://secure.plusmember.jp/yorushika/1/regist/manual/'))?.club, more.guides.yorushika.club, 'Plus member 공용 등록 주소');
  assert.ok(desk.matchGuide(row('yorushika', 'https://sp.yorushika.com/feature/entry')));
  assert.equal(desk.matchGuide(row('yorushika', 'https://fan-made.example/yorushika')), undefined, '모르는 사이트에는 붙이지 않는다');
  assert.equal(desk.matchGuide(row('yorushika', 'https://secure.plusmember.jp/other-club/1/regist/')), undefined, '공용 등록 사이트라도 다른 클럽 주소면 붙이지 않는다');
  for (const id of ['radwimps', 'official髭男dism']) assert.equal(desk.matchGuide(row(id, `https://secure.plusmember.jp/${id}/1/`)), undefined, '확인해 적어 둔 등록 주소가 없는 팀');
  assert.equal(desk.matchGuide(row('radwimps', more.guides.radwimps.sources.find((u) => u.includes('faq.')))), undefined, '출처로만 쓴 사이트는 가입 주소로 보지 않는다');
  assert.equal(desk.matchGuide(row('yorushika', 'https://sp.yorushika.com/feature/entry', { saleOpen: false })), undefined);
});
check('거주지 구분이 없고 해외 가입을 받는 팀은 「일본 거주자」로 표시하지 않는다', () => {
  for (const [id, g] of Object.entries(more.guides)) { const common = !g.ovs && g.overseas === 'yes'; lang = 'ko'; assert.equal(desk.areaLabel(g, 'jp'), common ? '공식 표기 회비' : '일본 거주자', id); lang = 'ja'; assert.equal(desk.areaLabel(g, 'jp'), common ? '公式記載の会費' : '日本在住', id); }
  lang = 'ko'; assert.equal(desk.areaLabel(more.guides.yorushika, 'ovs'), '일본 외 거주자');
});
check('거주 구분 환불 불가 문구는 입회 안내에 그 규정이 있는 팀에만', () => {
  const ids = [...Object.keys(more.guides), ...Object.keys(guides.reviewed)];
  assert.deepEqual([...new Set(ids)].filter(desk.sideNoRefund).sort(), ['back-number', 'mrs-green-apple', 'official髭男dism', 'vaundy', '프로미스나인'].sort());
});
check('자료 형식: 두 언어, 공식 https 출처, 확인일, 가격·세금', () => {
  for (const [id, g] of Object.entries(more.guides)) {
    assert.match(g.checked, /^2026-\d\d-\d\d$/, id); assert.ok(g.sources.length && g.sources.every((u) => /^https:\/\//.test(u)), id);
    for (const p of [...(g.jp || []), ...(g.ovs || [])]) { assert.ok(/\d/.test(p.price), id); for (const k of ['title', 'note', 'pay', 'renew']) assert.ok(p[k]?.length === 2 && p[k].every((x) => typeof x === 'string'), `${id}.${k}`); assert.ok(['in', 'ex', 'unknown'].includes(p.tax), id); }
    for (const t of [g.intro, g.ovsNote, ...(g.steps || []), ...(g.unknown || [])]) { assert.equal(t.length, 2, id); assert.doesNotMatch(t[1], /[가-힣]/, `${id} 일본어 칸에 한글`); }
  }
});
check('사진 주소: 공식 원본만 서버 축소, 음원·예매 사이트는 그대로', () => {
  const src = read('ui.ts'), a = src.indexOf('const PHOTO_W'), b = src.indexOf('/** 줄인 사진이 안 오면'); assert.ok(a > 0 && b > a);
  const js = ts.transpileModule(src.slice(a, b), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, ex = {}; vm.runInNewContext(js, { exports: ex, URL, encodeURIComponent, safeImage: (v) => (/^https:\/\//.test(v || '') ? new URL(v).href : '') });
  const f = ex.photoSrc, O = 'https://artist.example/a b.jpg?v=1&x=2';
  assert.equal(f(O, 32), '/api/live/img?w=160&u=' + encodeURIComponent(new URL(O).href)); assert.match(f(O, 481), /w=960&/); assert.match(f(O, 5000), /w=1600&/);
  for (const u of ['https://is1-ssl.mzstatic.com/a/600x600bb.jpg', 'https://ticketimage.interpark.com/p.gif', 'https://t.pia.jp/x.jpg']) assert.equal(f(u, 480), u);
  assert.equal(f('https://cdn-images.dzcdn.net/images/artist/h/1000x1000-000000-80-0-0.jpg', 160), 'https://cdn-images.dzcdn.net/images/artist/h/250x250-000000-80-0-0.jpg'); for (const v of ['', null, 'javascript:alert(1)', 'http://a.example/x.jpg']) assert.equal(f(v, 480), '');
});
console.log(`PASS guide match (${n} checks)`);
