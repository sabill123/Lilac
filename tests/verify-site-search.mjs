/* 사이트 안에서 답 찾기: 처음 온 사람이 실제로 칠 법한 말이 알맞은 안내로 이어지고, 모르는 말에는 답을 지어내지 않는다.
   색인은 화면에 나오는 가이드·FAQ·자료실 문단으로 만들어지므로, 문단이 없어지면 이 시험이 먼저 알려 준다. */
import assert from 'node:assert/strict'; import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from '../frontend/node_modules/esbuild/lib/main.js';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), dir = mkdtempSync(path.join(os.tmpdir(), 'lilac-search-'));
const el = { lang: 'ko', dataset: {} };
Object.assign(globalThis, { window: globalThis, localStorage: { getItem: () => null, setItem() {} }, location: { hash: '', search: '', pathname: '/', hostname: 'x', href: 'http://x/' }, document: { documentElement: el, cookie: '', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {} }) }, addEventListener() {} });
let n = 0;
try {
  const out = await build({ absWorkingDir: root, entryPoints: ['frontend/src/app/site-search.ts'], bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'error', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' } });
  const file = path.join(dir, 's.mjs'); writeFileSync(file, out.outputFiles[0].text);
  const { findAnswers, unknownName, buildDocs, answersHtml, asksJoin } = await import(pathToFileURL(file).href);
  const hrefs = (q, ja, o = {}) => findAnswers(q, { ja, edition: ja ? 'jp' : 'kr', ...o }).map((x) => x.href);
  /* [검색어, 앞의 세 답 안에 있어야 하는 곳] */
  const KO = [['팬클럽 가입 방법', '#/guide/fc'], ['일본 팬클럽 가입하는법', '#/guide/fc'], ['선행이 뭐예요', '#/guide/jp?at=1'], ['추첨이 뭔가요', '#/guide/jp?at=1'], ['티켓피아', '#/guide/jp?at=5'], ['티켓피아 전화번호 인증', '#/guide/jp?at=5'], ['콘서트 예매', '#/guide/jp'], ['일본 콘서트 가고 싶은데 어떻게 해요', '#/guide/jp'], ['연회비', '#/fanclub'], ['로치케', '#/howto/kr2jp?topic=account'], ['배송대행', '#/guide/fc/familyclub'], ['한국 카드로 결제되나요', '#/guide/fc?at=prep-0'], ['일본 번호 없는데', '#/guide/fc?at=prep-3'], ['후리가나', '#/guide/fc?at=prep-2'], ['편의점 발권', '#/guide/jp?at=1'], ['e+ 가입', '#/guide/jp?at=3'], ['이플러스 회원가입', '#/guide/jp?at=3'], ['취소 수수료', '#/guide/kr?at=2'], ['티켓 양도', '#/guide/fc?at=prep-4'], ['목록에 없는 팀', '#/guide/fc?at=2'], ['차트', '#/chart'], ['뉴스', '#/news'], ['굿즈', '#/goods'], ['일본어 번역', '#/assist'], ['질문하고 싶어요', '#/community/fanclub']];
  const JA = [['ファンクラブ 入会方法', '#/guide/fc'], ['韓国 コンサート チケット 取り方', '#/guide/kr'], ['メロンチケット 本人認証', '#/guide/kr?at=2'], ['NOL World 登録', '#/howto/jp2kr?topic=account'], ['Weverse GLOBAL JAPAN 違い', '#/howto/jp2kr?topic=fc'], ['선예매', '#/guide/kr?at=0'], ['キャンセル料', '#/guide/kr?at=3'], ['年会費 いくら', '#/fanclub'], ['チャート', '#/chart'], ['グッズ', '#/goods']];
  for (const [rows, ja] of [[KO, false], [JA, true]]) for (const [q, want] of rows) { const got = hrefs(q, ja); assert.ok(got.slice(0, 3).includes(want), `${q} → ${want} 이어야 하는데 ${got.join(' ') || '없음'}`); n++; }
  for (const [q, ja] of [['스파이에어', false], ['노래방 추천', false], ['asdf', false], ['날씨', false], ['하나', false], ['', false], ['!!!', false], ['スパイエアー', true], ['天気', true]]) { assert.deepEqual(hrefs(q, ja), [], `${q}: 모르는 말에 답을 지어내지 않는다`); n++; }
  /* 말투가 달라도 알아들은 말로 답하고, 못 알아들은 말이 있으면 그렇다고 표시한다 */
  for (const [q, want] of [['추첨이랑 선착이 뭐가 달라요', '#/guide/jp?at=2'], ['앨범 어디서 사요', '#/goods'], ['저기요 팬클럽은 대체 어떻게 드는 건가요', '#/guide/fc'], ['콘서트 표 구하는 요령 좀', '#/guide/jp']]) { const got = hrefs(q, false); assert.ok(got.includes(want), `${q} → ${want}: ${got.join(' ') || '없음'}`); n++; }
  assert.ok(findAnswers('스파이에어 팬클럽', { ja: false })[0].partial && !findAnswers('팬클럽 가입 방법', { ja: false })[0].partial); n++;
  /* 못 찾은 이름만 짚는다: 문장으로 물은 말투를 팀 이름으로 오해하지 않는다 */
  for (const [q, ja, want] of [['스파이에어 팬클럽', false, '스파이에어'], ['스파이에어의 팬클럽은 어떻게 가입해요?', false, '스파이에어'], ['SPYAIR 팬클럽 가입', false, 'SPYAIR'], ['팬클럽 가입 SPYAIR', false, 'SPYAIR'], ['추첨이랑 선착이 뭐가 달라요', false, ''], ['저기요 팬클럽은 대체 어떻게 드는 건가요', false, ''], ['콘서트 표 구하는 요령 좀', false, ''], ['앨범 어디서 사요', false, ''], ['팬클럽 가입 방법', false, ''], ['한국 카드로 결제되나요', false, ''], ['スパイエアー FC', true, 'スパイエアー'], ['ファンクラブ 入会方法', true, ''], ['抽選と先着の違いを教えてください', true, '']]) { assert.equal(unknownName(q, { ja, edition: ja ? 'jp' : 'kr' }), want, q); n++; }
  assert.equal(unknownName('백넘버 연회비', { ja: false, names: ['back number'] }), ''); n++;
  /* 팀을 이미 찾았을 때: 이름·별명은 빼고 남은 물음에만 답한다 */
  assert.ok(hrefs('백넘버 연회비', false, { names: ['back number'] }).includes('#/fanclub')); assert.deepEqual(hrefs('백넘버', false, { names: ['back number'] }), []); assert.ok(asksJoin('백넘버 연회비') && asksJoin('エスパ 入会') && !asksJoin('백넘버') && !asksJoin('미세스 내한')); n += 3;
  /* 답은 모두 화면에 있는 문단이고 사이트 안 주소로만 이어진다 */
  for (const ja of [false, true]) { const docs = buildDocs(ja, 'all'); assert.ok(docs.length > 40); for (const d of docs) { assert.match(d.href, /^#\/[a-z]/); assert.ok(d.title && d.body.every((x) => x && !/undefined|\[object/.test(x)), d.href); } if (ja) assert.ok(!docs.some((d) => /[가-힣]{6,}/.test(d.title.replace(/[(（].*$/, ''))), '일본어 화면에 한국어 제목이 그대로 나오지 않는다'); n++; }
  assert.ok(!/<img/.test(answersHtml([{ href: '#/x', from: '<img>', title: '<img src=x onerror=1>', group: '', body: [], text: '<img>', score: 1, coverage: 1 }]))); n++;
  assert.ok(findAnswers('가입'.repeat(5000), { ja: false }).length >= 0); n++;
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(`site search OK (${n})`);
