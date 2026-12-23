#!/usr/bin/env node
/** 이름·음역 처리가 글자 조각마다 아티스트 전체를 다시 계산하지 않는지 횟수로 본다(시간은 기계마다 달라 쓰지 않는다).
 *  2026-12-23 운영 홈에서 이 반복이 메인 스레드를 10초 넘게 막았다. 네트워크 없음. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
import { createRequire } from 'node:module';
const src = fs.readFileSync(new URL('../frontend/src/app/content-localization.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
let reads = 0; const reading = { nameReading: (n, t) => { reads++; return t === 'ko' && /[ぁ-ヿ]/.test(n) ? '읽기' + n.length : null; }, venueReading: () => null };
const load = (code) => { const e = {}; new Function('exports', 'require', code)(e, () => reading); return e; };
const M = load(js); let n = 0; const ok = (name) => { n++; console.log('ok', name); };
const people = () => Array.from({ length: 120 }, (_, i) => ({ id: 'a' + i, name: 'アーティスト' + i, nameOriginal: null, nameKo: i % 2 ? '가수' + i : null, nameJa: null }));
const list = people(); for (let i = 0; i < 500; i++) M.resolveNames(`アーティスト${i % 120} 公演 ${i}`, 'ko', list, ['曲' + i]);
assert.ok(reads <= list.length * 3, `음역 계산 ${reads}회: 글 500개에 목록 한 번 분량이어야 한다`); ok('글 500개를 처리해도 음역은 목록 한 번 분량만 계산한다');
assert.equal(M.resolveNames('アーティスト3 公演', 'ko', list), '가수3 公演'); list[3].nameKo = '바뀐이름'; assert.equal(M.resolveNames('アーティスト3 公演', 'ko', list), '바뀐이름 公演');
list.push({ id: 'new', name: '新人', nameKo: '신인' }); assert.equal(M.resolveNames('新人 公演', 'ko', list), '신인 公演'); assert.equal(M.resolveNames('アーティスト3 公演', 'ko', people()), '가수3 公演'); ok('같은 배열 안에서 이름이 바뀌거나 늘면 바로 반영하고, 다른 목록과 섞이지 않는다');
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch { console.log('skip 브라우저 검사: playwright 없음'); }
if (pw) {
  const b = await pw.chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  try {
    const run = async (code) => {
      const p = await b.newPage(); await p.route('http://lilac.test/**', (r) => r.fulfill({ contentType: 'text/html', body: '<div id="r"></div>' })); await p.goto('http://lilac.test/#/concerts');
      return p.evaluate(async (code) => {
        let reads = 0; const e = {}; let lookups = 0; const has = Set.prototype.has; Set.prototype.has = function (v) { if (typeof v === 'string' && v.startsWith('평범한 문장')) lookups++; return has.call(this, v); };
        new Function('exports', 'require', code)(e, () => ({ nameReading: () => { reads++; return null; }, venueReading: () => null }));
        const root = document.querySelector('#r'); root.innerHTML = Array.from({ length: 80 }, (_, i) => `<p>평범한 문장 ${i}</p>`).join('');
        e.installContentLocalization({ locale: () => 'ko', root, controls: () => null, storage: null, fetch: async () => new Response(JSON.stringify({ items: [{ id: 'x', name: 'アイ', nameKo: '아이' }] })) });
        await new Promise((r) => setTimeout(r, 150)); const first = lookups;
        for (let i = 0; i < 20; i++) { const s = document.createElement('i'); s.textContent = 'x' + i; root.append(s); await new Promise((r) => setTimeout(r, 5)); }
        const p = document.createElement('p'); p.textContent = 'アイ 公演'; root.append(p); await new Promise((r) => setTimeout(r, 60));
        return { first, later: lookups - first, last: p.textContent };
      }, code);
    };
    const now = await run(js); assert.ok(now.first > 0, '첫 검사는 해야 한다'); assert.equal(now.later, 0, `화면이 20번 바뀌는 동안 그대로인 글 80개를 ${now.later}번 다시 검사했다`); assert.match(now.last, /^아이 /); ok('화면이 바뀌어도 그대로인 글은 다시 검사하지 않고, 새 글은 바꾼다');
    const broken = await run(js.replaceAll('r.clean === now', 'false')); assert.ok(broken.later > 500, '고장을 넣으면 이 시험이 잡아야 한다'); ok('고장 주입: 판정 기억을 끄면 반복 검사가 드러난다');
  } finally { await b.close(); }
}
console.log(`PASS localization cost (${n} checks)`);
