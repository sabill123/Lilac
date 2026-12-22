/* 안내글 작성기 검증 — 서식 글 저장·수정 권한·시리즈·태그와 글쓰기 도우미의 안전장치.
   메모리 저장소로 돌린다(실제 db 와 외부 서비스를 건드리지 않는다). */
import { createCommunity } from '../backend/lib/community.mjs';
import { createAiWriter, aiConfig, photoSkeleton, formatSkeleton, htmlToMarkup, readableUrl, localTitles } from '../backend/lib/ai-writer.mjs';
import os from 'node:os';
import path from 'node:path';

let pass = 0, fail = 0;
const check = (name, ok) => { if (ok) pass++; else { fail++; console.log('  FAIL', name); } };
const store = new Map();
const readJson = async (k, fb) => (store.has(k) ? JSON.parse(store.get(k)) : fb);
const writeJson = async (k, v) => { store.set(k, JSON.stringify(v)); };
const locks = new Map();
const withLock = (key, fn) => { const prev = locks.get(key) || Promise.resolve(); const run = prev.then(fn, fn); locks.set(key, run.then(() => {}, () => {})); return run; };
const users = { a: { id: 'ua', name: '사과' }, b: { id: 'ub', name: '바나나' } };
const currentUser = async (req) => users[req.who] || null;
let clock = 1_800_000_000_000;
const realNow = Date.now; Date.now = () => clock;
const cm = createCommunity({ dbDir: path.join(os.tmpdir(), 'lilac-writer-test'), readJson, writeJson, withLock, currentUser, artistBrief: async (id) => (id === 'vaundy' ? { id, name: 'Vaundy', origin: 'jp' } : null), artistsFor: async () => [] });
const req = (who, body = {}) => ({ who, body, ip: '1.2.3.4' });
const err = async (p) => { try { await p; return null; } catch (e) { return e; } };
const tick = () => { clock += 30_000; };
const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]).toString('base64');
const png2 = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9, 9, 9]).toString('base64');

// 서식 글 저장
const long = '# 제목\n\n' + '가'.repeat(12000);
const w = await cm.write('vaundy', req('a', { fmt: 2, head: 'review', title: '연간 코스 가입기 1', body: '# 가입한 코스\n\n- 거주 국가: 한국\n\n[사진1]\n^ 결제 완료 화면\n\n| 항목 | 내용 |\n| 연간 | US$80 |', tags: ['#해외결제', '연간 코스', '해외결제', 'a', 'b', 'c', 'd'], series: '  Vaundy   가입기 ', meta: { region: 'kr', checked: '2026-12-22', source: 'https://member.vaundy.jp/feature/entry' }, images: [{ data: png, w: 10, h: 10 }] }));
const v = (await cm.view('vaundy', w.no, req('a'))).post;
check('서식 글은 fmt 2 로 저장', v.fmt === 2);
check('태그는 중복 제거·5개 제한·# 과 공백 제거', JSON.stringify(v.tags) === JSON.stringify(['해외결제', '연간코스', 'a', 'b', 'c']));
check('시리즈 이름은 한 줄로 정리', v.series === 'Vaundy 가입기');
check('출처·확인일·거주지 보존', v.meta?.region === 'kr' && v.meta?.checked === '2026-12-22' && v.meta?.source === 'https://member.vaundy.jp/feature/entry');
check('미리보기 글에는 표시 기호와 사진 설명이 없다', !/[#|^]|\[사진/.test(v.excerpt) && v.excerpt.includes('거주 국가: 한국'));
tick();
check('서식 글은 8,000자를 넘겨도 된다', !!(await cm.write('vaundy', req('a', { fmt: 2, title: '긴 글', body: long }))).no);
tick();
check('예전 형식 글은 8,000자 초과를 거절', (await err(cm.write('vaundy', req('a', { title: '긴 글', body: long }))))?.code === 'BODY_TOO_LONG');
check('서식 글도 20,000자 초과는 거절', (await err(cm.write('vaundy', req('a', { fmt: 2, title: 'x', body: '가'.repeat(20001) }))))?.code === 'BODY_TOO_LONG');
tick();
const bad = (await cm.view('vaundy', (await cm.write('vaundy', req('b', { fmt: 2, title: '출처 시험', body: '본문', meta: { region: 'mars', checked: '2026-13-45', source: 'javascript:alert(1)' } }))).no, req('b'))).post;
check('잘못된 거주지·날짜·주소는 저장하지 않는다', bad.meta === null);
tick();
const http = (await cm.view('vaundy', (await cm.write('vaundy', req('b', { fmt: 2, title: '출처 시험2', body: '본문', meta: { source: 'http://example.com/a' } }))).no, req('b'))).post;
check('https 가 아닌 출처는 저장하지 않는다', http.meta === null);

// 수정
check('비로그인 수정은 401', (await err(cm.edit('vaundy', w.no, req(null, { title: 't', body: 'b' }))))?.status === 401);
check('남의 글 수정은 403', (await err(cm.edit('vaundy', w.no, req('b', { fmt: 2, title: '가로채기', body: 'x' }))))?.status === 403);
check('남의 글은 그대로다', (await cm.view('vaundy', w.no, req('b'))).post.title === '연간 코스 가입기 1');
const keepName = v.images[0].src;
await cm.edit('vaundy', w.no, req('a', { fmt: 2, head: 'info', title: '연간 코스 가입기 1 (고침)', body: '# 고친 글\n\n[사진1]\n\n[사진2]', keep: [keepName], images: [{ data: png2, w: 5, h: 5 }], tags: ['고침'], series: 'Vaundy 가입기' }));
const e = (await cm.view('vaundy', w.no, req('a'))).post;
check('수정하면 제목·본문·말머리·태그가 바뀐다', e.title.endsWith('(고침)') && e.body.startsWith('# 고친 글') && e.head === 'info' && e.tags[0] === '고침');
check('남긴 사진이 먼저, 새 사진이 뒤', e.images.length === 2 && e.images[0].src === keepName && e.images[1].src !== keepName);
check('고친 시각이 남는다', !!e.edited);
check('출처를 지우면 사라진다', e.meta === null);
await cm.edit('vaundy', w.no, req('a', { fmt: 2, title: '연간 코스 가입기 1 (고침)', body: '# 사진 뺌', keep: ['../../etc/passwd', 'nope.png'], series: 'Vaundy 가입기' }));
check('다른 파일 이름을 남길 사진으로 끼워 넣을 수 없다', (await cm.view('vaundy', w.no, req('a'))).post.images.length === 0);
check('없는 글 수정은 404', (await err(cm.edit('vaundy', 999, req('a', { title: 't', body: 'b' }))))?.status === 404);

// 시리즈
tick();
const s2 = await cm.write('vaundy', req('a', { fmt: 2, title: '연간 코스 가입기 2', body: '둘째 글', series: 'Vaundy 가입기' }));
tick();
await cm.write('vaundy', req('b', { fmt: 2, title: '남의 같은 이름 시리즈', body: 'x', series: 'Vaundy 가입기' }));
tick();
await cm.write('vaundy', req('a', { fmt: 2, title: '익명 글', body: 'x', series: 'Vaundy 가입기', anon: true }));
const sv = (await cm.view('vaundy', s2.no, req('b'))).post;
check('시리즈는 같은 글쓴이의 공개 글만 묶는다', sv.seriesPosts.length === 2 && sv.seriesPosts.every((x) => x.title.startsWith('연간 코스 가입기')));
const anonNo = (await cm.mine(req('a'))).items.find((x) => x.title === '익명 글').no;
check('익명 글은 시리즈로 글쓴이를 드러내지 않는다', (await cm.view('vaundy', anonNo, req('b'))).post.seriesPosts.length === 0);

// 내 글 · 본문 읽기
const mine = await cm.mine(req('a'));
check('내 글 목록에는 내 글만', mine.items.length >= 3 && mine.items.every((x) => !x.title.includes('남의')));
check('비로그인은 내 글 목록 401', (await err(cm.mine(req(null))))?.status === 401);
/* 내 글 통째로 복사: 쓴 사람만 본문·태그·출처·사진 목록을 받는다 */
{
  const first = mine.items[0];
  const full = await cm.mineOne(first.board, first.no, req('a'));
  check('내 글 하나를 통째로 받는다(제목·본문·태그·사진 목록)', full.title === first.title && typeof full.body === 'string' && Array.isArray(full.tags) && Array.isArray(full.images) && full.fmt === first.fmt);
  check('익명으로 쓴 내 글도 본인은 복사할 수 있다', (await cm.mineOne('vaundy', anonNo, req('a'))).title === '익명 글');
  check('남의 글은 통째 복사 불가(404)', (await err(cm.mineOne(first.board, first.no, req('b'))))?.status === 404);
  check('비로그인은 통째 복사 401', (await err(cm.mineOne(first.board, first.no, req(null))))?.status === 401);
  check('없는 게시판·번호는 404', (await err(cm.mineOne('no-such-board', 1, req('a'))))?.status === 404 && (await err(cm.mineOne(first.board, 99999, req('a'))))?.status === 404);
}
check('없는 게시판·글은 null', (await cm.peek('nope', 1)) === null && (await cm.peek('vaundy', 999)) === null);

// 글쓰기 도우미: 설정
check('키가 없으면 꺼짐', aiConfig({}).configured === false);
check('Letsur 주소는 설정으로 인정하지 않는다', aiConfig({ LILAC_AI_URL: 'https://gw.letsur.ai/v1/chat/completions', LILAC_AI_KEY: 'k', LILAC_AI_MODEL: 'm' }).configured === false);
check('http 주소는 설정으로 인정하지 않는다', aiConfig({ LILAC_AI_URL: 'http://example.com/v1', LILAC_AI_KEY: 'k', LILAC_AI_MODEL: 'm' }).configured === false);
check('https 주소·키·모델이 모두 있으면 켜짐', aiConfig({ LILAC_AI_URL: 'https://example.com/v1/chat/completions', LILAC_AI_KEY: 'k', LILAC_AI_MODEL: 'm' }).configured === true);

// 모델 없이 만드는 틀
const sk = photoSkeleton(3, false);
check('사진 틀은 사진마다 한 단계', (sk.match(/\[사진\d\]/g) || []).length === 3 && sk.includes('## 3단계') && sk.includes('(직접 입력)'));
check('일본어 사진 틀', photoSkeleton(2, true).includes('[写真2]'));
const fs = formatSkeleton('# 가입한 코스\n\n연간 코스로 US$80 냈습니다.\n- 거주 국가: 한국\n- 결제: 신용카드 4242\n\n## 순서\n1. 거주지 선택\n| 항목 | 내용 |\n| 연간 | US$80 |', false);
check('형식 틀은 제목과 항목 이름만 남긴다', fs.includes('# 가입한 코스') && fs.includes('- 거주 국가:') && fs.includes('## 순서'));
check('형식 틀에 예시 글의 금액·내용이 남지 않는다', !fs.includes('US$80') && !fs.includes('4242') && !fs.includes('한국') && !fs.includes('거주지 선택'));
check('웹 글에서 스크립트를 버리고 제목·목록을 살린다', (() => { const m = htmlToMarkup('<html><script>steal()</script><h1>제목</h1><p>첫 문단 &amp; 둘</p><ul><li>하나</li><li>둘</li></ul><style>x{}</style></html>'); return m.includes('# 제목') && m.includes('- 하나') && m.includes('첫 문단 & 둘') && !m.includes('steal') && !m.includes('<'); })());
check('네이버 블로그 주소는 본문이 있는 주소로 바꾼다', readableUrl('https://blog.naver.com/someone/223456789012') === 'https://m.blog.naver.com/someone/223456789012');
check('http 주소는 읽지 않는다', (() => { try { readableUrl('http://example.com'); return false; } catch (x) { return x.code === 'BAD_URL'; } })());
check('틀의 빈칸은 제목 후보가 아니다', localTitles('# 한눈에 보기\n\n이 화면에서 한 일: (직접 입력)\n\nVaundy 연간 코스를 카드로 결제').titles.join('|') === 'Vaundy 연간 코스를 카드로 결제');

// 도우미 요청
const calls = [];
const mk = (env, reply) => createAiWriter({ currentUser, env, readPost: (b, n) => cm.peek(b, n), fetchText: async (u) => { calls.push(['fetch', u]); return '<h1>참고 글</h1><p>' + '본문 '.repeat(60) + '</p>'; }, fetchImpl: async (u, init) => { calls.push(['ai', u, JSON.parse(init.body)]); return reply(); } });
const off = mk({}, () => { throw new Error('must not call'); });
check('비로그인 요청은 401', (await err(off.write(req(null, { task: 'notes', notes: 'x' }))))?.status === 401);
check('모르는 작업은 400', (await err(off.write(req('a', { task: 'hack' }))))?.status === 400);
const o1 = await off.write(req('a', { task: 'photos', count: 2 }));
check('키가 없으면 틀로 답하고 모델을 부르지 않는다', o1.source === 'local' && o1.body.includes('[사진2]') && !calls.some((c) => c[0] === 'ai'));
check('키가 없으면 다듬기는 꺼져 있다', (await err(off.write(req('a', { task: 'polish', body: '충분히 긴 본문입니다. 이십 자를 넘깁니다.' }))))?.code === 'AI_OFF');
const o2 = await off.write(req('a', { task: 'style', post: { board: 'vaundy', no: w.no + 1 } }));
const o2b = await off.write(req('a', { task: 'style', url: 'https://lilac.example/#/community/vaundy/' + (w.no + 1) }));
check('내 글을 예시로 고르면 서버 안에서 읽는다(외부 호출 없음)', o2.source === 'local' && o2b.source === 'local' && o2.body.includes('# 제목') && !calls.some((c) => c[0] === 'fetch'));
await off.write(req('a', { task: 'style', url: 'https://blog.naver.com/someone/223456789012' }));
check('외부 주소는 안전한 가져오기 도구로만 읽는다', calls.some((c) => c[0] === 'fetch' && c[1] === 'https://m.blog.naver.com/someone/223456789012'));
const env = { LILAC_AI_URL: 'https://ai.example/v1/chat/completions', LILAC_AI_KEY: 'secret-key', LILAC_AI_MODEL: 'm', LILAC_AI_DAILY_PER_USER: '2', LILAC_AI_DAILY_TOTAL: '3' };
const on = mk(env, () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '```\n# 초안\n\n- 결제 수단: (직접 입력)\n```' } }] }) }));
const a1 = await on.write(req('a', { task: 'notes', notes: '연간 코스 가입' }));
const sent = calls.filter((c) => c[0] === 'ai').pop();
check('모델 답에서 코드 울타리를 벗긴다', a1.source === 'ai' && a1.body.startsWith('# 초안'));
check('모델에게 지어내지 말라는 규칙을 보낸다', /Never invent prices/.test(sent[2].messages[0].content) && sent[1] === env.LILAC_AI_URL);
check('응답에 키가 섞이지 않는다', !JSON.stringify(a1).includes('secret-key'));
await on.write(req('a', { task: 'notes', notes: '둘째' }));
const a3 = await on.write(req('a', { task: 'notes', notes: '셋째' }));
check('회원 하루 한도를 넘으면 틀로 답한다', a3.source === 'local-quota' && a3.left === 0);
await on.write(req('b', { task: 'notes', notes: 'b 첫째' }));
check('전체 하루 한도를 넘으면 다른 회원도 틀로 답한다', (await on.write(req('b', { task: 'notes', notes: 'b 둘째' }))).source === 'local-quota');
const down = mk(env, () => ({ ok: false, status: 500, json: async () => ({}) }));
check('모델이 실패하면 틀로 대신한다', (await down.write(req('a', { task: 'notes', notes: '실패 시험' }))).source === 'local-fallback');
const pics = await mk(env, () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '# x' } }] }) })).write(req('a', { task: 'photos', count: 2, images: ['data:image/jpeg;base64,AAAA', 'https://evil.example/x.jpg', 'data:text/html;base64,AAAA'] }));
const picCall = calls.filter((c) => c[0] === 'ai').pop()[2].messages[1].content;
check('사진은 이미지 데이터 주소만 모델로 보낸다', pics.source === 'ai' && Array.isArray(picCall) && picCall.filter((x) => x.type === 'image_url').length === 1);

Date.now = realNow;
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
