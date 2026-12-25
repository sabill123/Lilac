/* 어떻게 해야 하는지 모르고 찾아온 사람들 (실제 Chrome).
   규칙: 홈에서만 시작하고, 화면에 보이는 글자를 눌러서만 움직인다. 주소를 직접 치거나 숨은 버튼을 누르지 않는다.
   통과 = 그 사람이 알고 싶던 답이 화면에 글자로 보이거나, 하려던 일이 실제로 끝난 것.
   실행: NODE_PATH=<playwright> node tests/e2e/newcomer-personas.cjs http://127.0.0.1:5357 [shots-dir]
   READONLY=1 이면 계정·글을 만드는 사람(하늘·답해 주는 사람)을 건너뛴다. */
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const BASE = (process.argv[2] || 'http://127.0.0.1:5357').replace(/\/$/, ''), SHOTS = process.argv[3] || '', RO = process.env.READONLY === '1';
if (!RO && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) { console.error('글을 쓰는 여정은 로컬 격리 서버에서만 실행합니다. 운영 주소에는 READONLY=1 을 주세요.'); process.exit(2); }
const stamp = Date.now().toString(36), results = []; let browser;
const must = (c, m) => { if (!c) throw new Error(m); };
async function person(name, { ja = false, desktop = false } = {}, story) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), locale: ja ? 'ja-JP' : 'ko-KR' });
  const p = await ctx.newPage(), errs = []; let clicks = 0, step = '';
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 120))); p.on('dialog', (d) => d.accept().catch(() => {}));
  const ready = async () => { await p.waitForFunction(() => document.querySelector('#page')?.classList.contains('is-ready'), null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(500); };
  const me = {
    p, ja, ready, clicks: () => clicks,
    step: (s) => { step = s; },
    home: async () => { await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' }); await ready(); clicks = 0; },
    /* 보이는 글자로만 누른다. scope 는 "어디쯤 있는 것"을 가리킬 때만 쓴다 */
    click: async (text, scope = 'body') => { const l = p.locator(scope).first().locator('a:visible,button:visible,summary:visible,label:visible').filter({ hasText: text }).first(); await l.waitFor({ timeout: 15000 }).catch(() => { throw new Error(`「${text}」이(가) 화면에 보이지 않음`); }); await l.click({ timeout: 10000 }); clicks++; await p.waitForTimeout(350); await ready(); },
    menu: async (text) => { await p.locator('header').getByRole('button', { name: ja ? /メニュー/ : /메뉴/ }).last().click(); clicks++; await p.waitForTimeout(450); if (text) await me.click(text, '#productMenu'); },
    ask: async (q) => { await me.menu(); await p.locator('#menuQuery:visible').fill(q); await p.keyboard.press('Enter'); clicks++; await p.waitForTimeout(400); await ready(); },
    text: () => p.locator('#page').innerText(),
    sees: async (re, why) => { await p.waitForFunction(([s, f]) => new RegExp(s, f).test(document.querySelector('#page')?.innerText || ''), [re.source, re.flags], { timeout: 15000 }).catch(() => { throw new Error(why || `화면에 ${re} 가 보이지 않음`); }); },
    /* 눌러서 도착한 뒤 스크롤하지 않아도 보이는가 */
    onScreen: async (re, why) => { await p.waitForTimeout(400); must(await p.evaluate(([s]) => { const w = document.createTreeWalker(document.querySelector('#page'), NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!new RegExp(s).test(n.data)) continue; const r = n.parentElement.getBoundingClientRect(); if (r.height && r.top >= 40 && r.top < innerHeight - 60) return true; } return false; }, [re.source]), why || `${re} 가 첫 화면에 없음`); },
    official: async (host) => must(await p.locator(`#page a[href*="${host}"][target="_blank"]:visible`).count(), `공식 링크(${host})가 없음`),
    shot: async (n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.jpg'), type: 'jpeg', quality: 72 }); },
  };
  const tag = `${name} [${ja ? 'JA' : 'KO'}/${desktop ? '컴퓨터' : '휴대폰'}]`;
  try { const note = await story(me); const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); must(ov <= 1, `가로 넘침 ${ov}px`); must(!errs.length, 'JS 오류: ' + errs.join(' / ')); results.push([true, tag, note || '']); }
  catch (e) { results.push([false, tag, `${step ? step + ' → ' : ''}${String(e.message).split('\n')[0]} (${p.url().replace(BASE, '')})`]); await me.shot('fail-' + results.length); }
  await ctx.close();
}
const signup = async (m, nick, mail) => { await m.p.locator('#authForm [name=name]').fill(nick); await m.p.locator('#authForm [name=email]').fill(mail); await m.p.locator('#authForm [name=password]').fill('Lilac!' + stamp + 'x9'); await m.p.locator('#authForm button').click(); await m.p.waitForTimeout(1200); await m.ready(); };

(async () => {
  browser = await chromium.launch({ channel: 'chrome' }); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const desktop of [false, true]) {
    await person('민지: 일본 팬클럽을 처음 가입하려는 사람', { desktop }, async (m) => {
      m.step('홈에서 가입 가능 여부를 묻는다'); await m.home(); await m.sees(/한국에서 가입할 수 있나요/); await m.p.locator('#hStartQ').fill('바운디'); await m.click('확인하기'); await m.sees(/Vaundy/);
      m.step('팀을 눌러 비용·결제·순서를 읽는다'); await m.p.locator('#page a[href*="fanclub/vaundy"]:visible').first().click(); await m.ready(); await m.sees(/US\$80/, '한국 거주자 회비가 안 보임'); await m.sees(/신용카드/, '결제 수단이 안 보임'); await m.official('member.vaundy.jp');
      m.step('순서만 따로 알고 싶다'); await m.home(); await m.click('팬클럽 가입 순서'); await m.sees(/회원 ID를 만들고/); await m.sees(/당첨되는 것은 아닙니다/); await m.click('팀별 가입 조건과 회비 보기'); must(/#\/fanclub$/.test(m.p.url()), '팀 목록으로 이어지지 않음'); return '회비·결제·순서·공식 링크까지 도착';
    });
    await person('結衣: 日本からK-POPのFCに入りたい人', { ja: true, desktop }, async (m) => {
      m.step('메뉴 검색에 문장으로 묻는다'); await m.home(); await m.ask('ファンクラブ 入会方法'); await m.sees(/案内から見つかった答え/); await m.click('ファンクラブ入会と先行', '#sBody'); await m.sees(/新規入会/);
      m.step('팀 이름과 회비를 함께 묻는다'); await m.ask('エスパ 年会費'); await m.click('会費と入会方法', '#sBody'); await m.sees(/6,700/, '일본 거주자 회비가 안 보임');
      m.step('한국 공연 예매 방법'); await m.home(); await m.click('韓国公演のチケットの取り方'); await m.sees(/NOL World/); await m.sees(/선예매\(ソンイェメ\): 先行予約/, '화면에서 만날 한국어 풀이가 없음'); return '会費・入会・渡韓チケットまで到着';
    });
  }
  await person('지훈: 용어를 하나도 모르는 사람', {}, async (m) => {
    for (const [q, link, re] of [['선행이 뭐예요', '선행(先行)', /일반 발매보다 먼저/], ['추첨이랑 선착이 뭐가 달라요', '판매 방식', /먼저 결제한 순서/], ['편의점 발권 어떻게 해요', '발권(発券)', /종이로 받는/], ['티켓피아 전화번호 인증', '티켓피아(チケットぴあ)', /전화번호 인증이 필요/], ['체크카드 되나요', '카드: 해외 결제', /체크카드·선불카드/]]) {
      m.step(q); await m.home(); await m.ask(q); await m.sees(/안내에서 찾은 답/, '답을 하나도 못 찾음'); if (!link) continue; await m.click(link, '#sBody'); await m.onScreen(re, `답 문단이 화면에 바로 보이지 않음`);
    } return '질문 5개 모두 답 문단으로 바로 이동';
  });
  await person('서연: 일본 공연을 처음 가 보려는 사람', {}, async (m) => {
    m.step('홈에서 예매 방법'); await m.home(); await m.click('일본 공연 예매 방법'); await m.sees(/예매처 회원 가입 → 공연 찾기/); await m.sees(/일본 국내 휴대폰이 필요/); await m.sees(/eplus\.tickets/); await m.official('eplus.jp'); await m.official('t.pia.jp');
    m.step('일정으로 이어지는가'); await m.click('공연과 접수 일정 보기'); must(/concerts\/tickets/.test(m.p.url()), '접수 일정으로 가지 않음'); await m.p.locator('#page a[href*="concert/"]:visible, #page a[href*="/e/"]:visible, #page [data-ticket-key]:visible, #page a[href^="http"]:visible').first().waitFor({ timeout: 15000 }); return '순서·전화 조건·해외용 사이트·접수 일정까지 도착';
  });
  await person('수빈: 가입 없이 소식만 보고 싶은 사람', {}, async (m) => {
    m.step('소식'); await m.home(); await m.menu('소식'); await m.p.locator('#page a[target="_blank"]:visible').first().waitFor({ timeout: 15000 }); m.step('차트'); await m.menu('차트'); await m.p.locator('#page .crow:visible, #page .clist li:visible').first().waitFor({ timeout: 15000 });
    m.step('로그인 없이 팔로우'); await m.click('팬클럽', 'nav[class*="tab"], .tabbar, footer ~ nav, body'); m.step('가입 요구'); must(!/#\/(login|signup)/.test(m.p.url()), '보기만 하는데 로그인을 요구함'); m.step('로그인이 필요한지 묻는다'); await m.ask('회원가입 해야 볼 수 있나요'); await m.click('회원 가입을 해야 볼 수 있나요', '#sBody'); await m.onScreen(/로그인 없이 볼 수 있습니다/, 'FAQ 답이 펼쳐지지 않음'); return '소식·차트·로그인 필요 여부 확인';
  });
  for (const ja of [false, true]) await person(ja ? '現宇: 一覧にないアーティストを探す人' : '현우: 목록에 없는 팀을 찾는 사람', { ja }, async (m) => {
    m.step('검색'); await m.home(); await m.ask(ja ? 'スパイエアー' : '스파이에어'); await m.sees(ja ? /まだないアーティスト/ : /아직 없는 팀/); must(!/판매처에서 찾기|ショップで探す/.test(await m.text()), '없는 팀을 있는 것처럼 판매처로 보냄');
    m.step('직접 찾는 순서'); await m.click(ja ? '公式ページの探し方' : '공식 가입 화면 찾는 순서'); await m.onScreen(/「FANCLUB」「MEMBERSHIP」「入会」/, '찾는 순서가 바로 보이지 않음'); await m.click(ja ? '掲示板で質問する' : '게시판에 물어보기'); await m.sees(ja ? /ログイン/ : /로그인하세요/);
    m.step('팬클럽 목록에서도'); await m.home(); await m.menu(ja ? 'ファンクラブ' : '팬클럽'); await m.p.locator('#fcQuery').fill(ja ? 'スパイエアー' : '스파이에어'); await m.click(ja ? '一覧にないときの探し方' : '목록에 없는 팀 찾는 순서'); await m.onScreen(/「FANCLUB」/); return '없다고 알리고 직접 찾는 순서·질문으로 연결';
  });
  await person('다은: 앨범을 어디서 사는지 모르는 사람', {}, async (m) => { m.step('문장으로 묻는다'); await m.home(); await m.ask('앨범 어디서 사요'); await m.click('앨범·굿즈 판매처', '#sBody'); must(/#\/goods/.test(m.p.url()), '판매처 화면이 아님'); await m.sees(/가격·재고는 판매처 기준/); return '판매처 화면까지 도착'; });

  if (!RO) for (const ja of [false, true]) {
    const T = (k, j) => (ja ? j : k), nick = T('하늘', 'そら') + stamp.slice(-4) + (ja ? 'j' : 'k'), title = T('Vaundy 처음 가입인데 어떤 코스를 골라야 하나요 ', 'Vaundy 初めての入会、どのコースがいいですか ') + stamp, mail = (w) => `${w}-${ja ? 'ja' : 'ko'}-${stamp}@example.com`; let postUrl = '';
    const logout = async (m) => { await m.click('MY', 'nav.tabbar, body'); await m.click(T('로그아웃', 'ログアウト')); };
    const login = async (m, w) => { await m.home(); await m.menu(T('로그인', 'ログイン')).catch(async () => { await m.p.keyboard.press('Escape'); await m.click(T('로그인', 'ログイン'), 'header'); }); await m.p.locator('#authForm [name=email]').fill(mail(w)); await m.p.locator('#authForm [name=password]').fill('Lilac!' + stamp + 'x9'); await m.p.locator('#authForm button').click(); await m.p.waitForTimeout(1200); await m.ready(); };
    await person(T('하늘: 눈팅하다 처음 질문하는 사람', 'そら: 初めて掲示板で質問する人'), { ja }, async (m) => {
      m.step('게시판에서 글쓰기'); await m.home(); await m.click(T('다른 팬에게 물어보기', 'ほかのファンに質問する')); await m.click(T('글쓰기', '投稿'), '#page').catch(() => m.click(T('글쓰기', '書き込む'), '#page')); await m.click(T('로그인', 'ログイン'), '#page'); await m.click(T('회원가입', '新規登録'), '#page').catch(() => m.click(T('계정이 없', '会員登録'), '#page'));
      m.step('닉네임'); await m.sees(T(/글과 댓글에 보이는 이름/, /投稿とコメントに表示されます/), '이름 칸이 공개되는 이름인지 알 수 없음'); await signup(m, nick, mail('haneul')); await m.p.locator('.ed-title').waitFor({ timeout: 15000 });
      m.step('질문을 고르면 제목과 본문만'); await m.click(T('질문', '質問'), '.wr-heads'); must(!(await m.p.locator('.ed-more input[name=tags]').isVisible()), '질문인데 태그·시리즈 칸부터 보임'); await m.p.locator('.ed-title').fill(title); await m.p.locator('.ed-body').click(); await m.p.keyboard.type(T('도쿄 공연만 가고 싶어요.', '東京公演だけ行きたいです。')); await m.p.locator('[data-send]').click(); await m.p.waitForFunction(() => /#\/community\/fanclub\/\d+$/.test(location.hash), null, { timeout: 15000 }); await m.ready(); postUrl = m.p.url();
      m.step('답글을 어디서 볼지 알려 준다'); must((await m.p.locator('body').innerText()).includes(T('내 글과 댓글', '自分の投稿とコメント')), '등록 뒤 답글 확인 방법 안내가 없음'); await m.click('MY', 'nav.tabbar, body'); await m.sees(new RegExp(title.trim()), 'MY에 내 질문이 없음'); must(!/새 댓글 \d|新しい返信 \d/.test(await m.text()), '답이 없는데 새 댓글 표시가 있음'); return `가입 → 질문 등록 → MY에서 다시 찾음`;
    });
    await person(T('도움이: 아는 걸 답해 주는 사람', 'たすけ: 答えてくれる人'), { ja }, async (m) => {
      must(postUrl, '질문이 등록되지 않아 답할 글이 없음'); m.step('커뮤니티에서 질문을 찾는다'); await m.home(); await m.menu(T('커뮤니티', '掲示板')).catch(() => m.click(T('커뮤니티', 'コミュニティ'), '#productMenu')); await m.click(title.trim(), '#page'); m.step('답하려면 로그인'); await m.click(T('로그인하고 댓글', 'ログイン'), '#cmts'); await m.click(T('회원가입', '新規登録'), '#page').catch(() => m.click(T('계정이 없', '会員登録'), '#page')); await signup(m, T('도움이', 'たすけ') + stamp.slice(-4), mail('helper')); must(m.p.url().includes('/community/fanclub/'), '가입 뒤 읽던 글로 돌아오지 않음');
      m.step('답글'); await m.p.locator('#cmts textarea:visible').first().fill(T('월간 코스도 일반 선행에 신청할 수 있다고 안내돼 있어요. 공식 화면에서 확인해 보세요.', '公式ページで条件を確認してみてください。')); await m.click(T('등록', '投稿'), '#cmts').catch(() => m.click(/登録|送信|書き込む/, '#cmts')); await m.sees(T(/공식 화면에서 확인해/, /条件を確認してみて/)); return '질문을 찾아 답글을 남김';
    });
    await person(T('하늘: 다른 기기에서 답글을 확인하러 온 날', 'そら: 別の端末で返信を確認する日'), { ja, desktop: true }, async (m) => {
      must(postUrl, '앞 여정 실패'); m.step('다시 로그인'); await login(m, 'haneul'); m.step('커뮤니티에서 새 댓글 표시'); await m.click(T('커뮤니티', 'コミュニティ'), 'header').catch(() => m.click('掲示板', 'header')); await m.sees(T(/새 댓글 1/, /新しい返信 1/), '새 답글이 왔는지 알 수 없음'); await m.shot('reply-' + (ja ? 'ja' : 'ko')); await m.click(T('내 글과 댓글', '自分の投稿とコメント'), '#page'); await m.onScreen(new RegExp(title.trim()), '내 글이 바로 보이지 않음'); await m.shot('my-' + (ja ? 'ja' : 'ko')); m.step('답글을 읽는다'); await m.click(title.trim(), '#myTalk'); await m.sees(T(/공식 화면에서 확인해/, /条件を確認してみて/)); m.step('읽은 뒤 표시가 사라진다'); await m.p.goBack(); await m.ready(); await m.p.reload(); await m.ready(); await m.sees(new RegExp(title.trim())); must(!/새 댓글 1개|新しい返信 1件/.test(await m.text()), '읽었는데도 새 댓글로 남음'); return '새 답글 1개를 보고 읽음 → 표시 사라짐';
    });
  }
  await browser.close(); let bad = 0; for (const [ok, t, n] of results) { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${t} — ${n}`); } console.log(`\n${results.length - bad}/${results.length}`); process.exit(bad ? 1 : 0);
})();
