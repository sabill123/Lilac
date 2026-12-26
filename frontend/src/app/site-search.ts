/* 사이트 안에서 답 찾기 — 「팬클럽 가입 방법」「선행이 뭐예요」처럼 팀 이름이 아닌 말로 찾을 때.
 *
 * 색인은 따로 적지 않는다. 예매 가이드·자주 묻는 질문·자료실 주제·가입 준비물의 실제 문단을 그대로 읽어 만든다.
 * 그래서 가이드에 문단을 더하면 검색에도 바로 나오고, 없는 답을 지어내지 않는다.
 * 검색어는 밖으로 보내지 않는다(전부 브라우저 안에서 계산). */
import { getLocale } from './i18n';
import { esc, icon } from './ui';
import { guideDocs } from './pages/guide';
import type { Tab } from './pages/guide';
import { faqDocs } from './pages/about';
import { TOPICS } from './howto-data';
import { PLATFORM_KNOW, prepCards } from './fcknow';

export interface Doc { href: string; from: string; title: string; group: string; body: string[]; about?: string; weight?: number; concept?: string }
export interface Answer extends Doc { score: number; coverage: number; text: string; partial: boolean }

/* 같은 뜻으로 쓰는 말(한국어·일본어·판매처 표기). 여기 없는 말은 글자 조각으로 비교한다 */
const CONCEPT: [string, RegExp][] = [
  ['eplus', /이플러스|이프라스|eplus|e\+|イープラス/g],
  ['pia', /티켓\s*피아|치켓\s*피아|チケット\s*ぴあ|ticket\s*pia|피아|ぴあ/g],
  ['lawson', /로손\s*티켓|로치케|로치켓|로손|ローソン\s*チケット|ローチケ|l-?tike/g],
  ['nol', /놀\s*티켓|nol\s*world|nol\s*티켓|nolチケット|\bnol\b|인터파크|インターパーク|interpark/g],
  ['melon', /멜론\s*티켓|멜티|メロンチケット|melon\s*ticket(?:\s*global)?/g],
  ['yes24', /예스\s*24|yes24/g],
  ['weverse', /위버스(?:샵)?|ウィバース|weverse(?:\s*shop)?/g],
  ['plusmember', /플러스\s*멤버|plus\s*member/g],
  ['familyclub', /패밀리\s*클럽|ファミリークラブ|ファミクラ|family\s*club|스타토|starto|쟈니스|ジャニーズ/g],
  ['firstcome', /선착순?|先着/g],
  ['general', /일반\s*(?:발매|예매|판매)|一般(?:発売|販売|予約)/g],
  ['presale', /팬클럽\s*선행|fc\s*선행|선행\s*(?:접수|예매|응모|신청)?|선예매|先行(?:受付|予約|販売)?/g],
  ['lottery', /추첨|응모|당첨|당락|프리\s*오더|抽選|当選|当落|落選|プレオーダー|エントリー/g],
  ['eticket', /(?:전자|모바일|스마트폰)\s*티켓|스마치케|스마티케|スマチケ|電子\s*チケット|e-?ticket/g],
  ['issue', /발권|편의점|수령|発券|コンビニ|受け取り|受取/g],
  ['verify', /본인\s*(?:인증|확인)|여권|신분증|本人\s*(?:認証|確認)|パスポート|身分証|인증|認証/g],
  ['phone', /전화\s*번호|휴대폰(?:\s*번호)?|핸드폰|전화|번호|문자|電話番号|携帯電話|携帯|電話|番号|sms/g],
  ['debit', /체크\s*카드|선불\s*카드|デビット|プリペイド/g],
  ['pay', /결제|신용\s*카드|한국\s*카드|카드|납부|支払い?|決済|クレジットカード|クレジット|カード|払/g],
  ['fee', /연\s*회비|월\s*회비|회비|입회금|가입비|요금|가격|비용|얼마|금액|年会費|月会費|会費|入会金|料金|費用|いくら|値段/g],
  ['cancel', /취소|환불|수수료|キャンセル|返金|払い戻し|手数料/g],
  ['renew', /갱신|자동\s*결제|해지|탈퇴|自動\s*(?:更新|決済)|更新|解約|退会/g],
  ['address', /주소|住所/g],
  ['name', /후리가나|가나|영문\s*이름|로마자|이름|フリガナ|ふりがな|カナ|氏名|ローマ字|名前/g],
  ['resale', /양도|되팔|리셀|리세일|대리\s*(?:구매|가입|신청)?|대행|譲渡|転売|リセール|代行|代理/g],
  ['ship', /배송\s*대행지?|배대지|배송|발송|配送|発送|転送/g],
  ['alert', /알림|알람|푸시|お知らせメール|通知|アラート/g],
  ['mine', /답글|답변|내\s*글|내가\s*쓴|返信|自分の投稿|マイページ/g],
  ['account', /회원\s*가입|계정|아이디|会員\s*登録|アカウント|新規登録/g],
  ['fanclub', /팬클럽|팬클|팬\s*멤버십|멤버십|멤버쉽|ファンクラブ|メンバーシップ|\bfc\b/g],
  ['join', /가입|입회|入会|加入/g],
  ['overseas', /해외\s*(?:거주자?|팬)?|한국에서|일본에서|외국인|海外(?:在住)?|韓国から|日本から|外国人/g],
  ['buy', /예매|예약|티켓팅|구매|구입|사는|사려|사요|사나요|살\s*(?:수|래)|파는|팔아|판매처|구하는|구해|구할|予約|申し?込み?|購入|買い方|買え|取り方|チケッティング/g],
  ['show', /공연|콘서트|라이브|내한|단콘|투어|公演|コンサート|ライブ|来日|ツアー/g],
  ['ticket', /티켓|입장권|(?<=\s)표(?=\s|[를가는도])|チケット/g],
  ['entry', /입장|동행|얼굴\s*사진|入場|同行|顔写真/g],
  ['chart', /차트|순위|チャート|ランキング/g],
  ['news', /소식|뉴스|기사|ニュース/g],
  ['goods', /굿즈|앨범|음반|시디|씨디|\bcds?\b|グッズ|アルバム|特典|특전/g],
  ['board', /게시판|커뮤니티|글\s*쓰기|질문|물어|후기|掲示板|コミュニティ|質問|投稿|レポ/g],
  ['translate', /번역|일본어|한국어|翻訳|日本語|韓国語/g],
  ['festival', /페스티벌|페스|フェス(?:ティバル)?/g],
];
/* 뜻이 없는 물음말. 점수에 넣으면 「방법」만 맞는 엉뚱한 답이 올라온다 */
const FILLER = /하는\s*(?:방법|법|곳)|어떻게|방법|알려\s*주세요|알려\s*줘|궁금(?:해요?|합니다)?|(?:하고|싶)\s*(?:싶어요?|은데|어요)|되나요?|돼요|됩니까|하나요|해요|인가요?|이란|란\b|뭐(?:예요|에요|야|임|지|하는[가-힣]*)?|뭔(?:가요|지|데요?)?|무엇|무슨|뜻|의미|언제|어디(?:서|에서)?|필요(?:한가요|해요)?|있나요|없나요|없(?:는데|어요|이|으면)|안\s*(?:되|돼)[가-힣]*|(?:가|보)고\s*(?:싶[가-힣]*)?|싶[가-힣]*|처음(?:인데|이에요)?|좀|やり方|方法|仕方|どうやって|どうすれば|どこで?|どう|教えて(?:ください)?|とは|って何|何ですか|何|意味|ですか|ますか|でき(?:る|ます)|したい|初めて|必要|の?件/g;

const flat = (s: string) => s.normalize('NFKC').toLowerCase();
/* 글을 「뜻」과 「남은 글자 조각」으로 바꾼다 */
export function features(text: string) {
  let s = ` ${flat(text)} `;
  const out = new Set<string>();
  for (const [id, re] of CONCEPT) s = s.replace(re, () => { out.add('#' + id); return ' '; });
  /* 「회원가입」은 계정 이야기이면서 가입 이야기이기도 하다 */
  if (out.has('#account')) out.add('#join');
  s = s.replace(FILLER, ' ');
  for (const w of s.match(/[a-z0-9]+|[가-힣]+|[ぁ-ゖ]+|[ァ-ヶー]+|[一-龯々]+/g) || []) {
    if (/^[a-z0-9]/.test(w)) { if (w.length > 1) out.add(w); continue; }
    if (/^[ぁ-ゖ]/.test(w) && w.length < 3) continue;
    for (let i = 0; i + 1 < w.length; i++) out.add(w.slice(i, i + 2));
  }
  return out;
}

const L = (ko: string, ja: string) => (getLocale() === 'ja' ? ja : ko);
const PLAT_CONCEPT: Record<string, string> = { 'PLUS MEMBER': '#plusmember', Weverse: '#weverse', 'FAMILY CLUB': '#familyclub' };
const PLAT_PAGE: Record<string, string> = { 'PLUS MEMBER': 'plusmember', Weverse: 'weverse', 'FAMILY CLUB': 'familyclub' };

export function buildDocs(ja: boolean, edition: string): Doc[] {
  const docs: Doc[] = [];
  const pick = (ko: string, j: string) => (ja ? j : ko);
  const guide = guideDocs(ja), from = pick('예매 가이드', 'チケットガイド');
  for (const tab of Object.keys(guide) as Tab[]) {
    const d = guide[tab];
    docs.push({ href: `#/guide/${tab}`, from, title: d.title, group: '', body: [d.lead], about: d.blocks.map((b) => b.h).join(' ') });
    d.blocks.forEach((b, i) => {
      const href = `#/guide/${tab}?at=${i}`;
      if (b.terms) for (const x of b.items) { const n = x.indexOf(':'); docs.push({ href, from: `${from} · ${b.h}`, title: x.slice(0, n), group: '', body: [x.slice(n + 1).trim()] }); }
      else docs.push({ href, from: `${from} · ${d.title}`, title: b.h, group: d.title, body: b.items });
    });
  }
  for (const [k, v] of Object.entries(PLATFORM_KNOW)) {
    if (!v) continue;
    const facts = [v.overseas, ...(v.pay || []), ...(v.phone || []), ...(v.card || []), ...(v.other || [])].filter((x) => !!x);
    docs.push({ href: PLAT_PAGE[k] ? `#/guide/fc/${PLAT_PAGE[k]}` : '#/guide/fc', from: pick('팬클럽 시스템별 안내', 'ファンクラブのシステム別案内'), title: `${k} ${pick('팬클럽 가입', 'ファンクラブ入会')}`, group: '', weight: 0.72, concept: PLAT_CONCEPT[k], body: [pick(v.about.ko, v.about.ja), ...facts.map((x) => pick(x!.ko, x!.ja))] });
  }
  if (!ja) prepCards(null, null).forEach((c, i) => docs.push({ href: `#/guide/fc?at=prep-${i}`, from: '한국에서 가입 전 준비', title: c.h, group: '가입 준비', body: c.items }));
  faqDocs(ja).forEach(([q, a], i) => docs.push({ href: `#/faq?q=${i}`, from: pick('자주 묻는 질문', 'よくある質問'), title: q, group: '', body: [a] }));
  /* 자료실은 가려는 방향을 앞에 둔다. 주제 설명만 색인하고 바깥 글 제목은 답으로 쓰지 않는다 */
  const dir = edition === 'jp' ? 'jp2kr' : 'kr2jp';
  for (const tp of TOPICS) if (edition === 'all' || tp.dir === dir) docs.push({ href: `#/howto/${tp.dir}?topic=${tp.id}`, from: pick('가입·예매 자료실', '入会・チケット情報'), title: pick(tp.title.ko, tp.title.ja), group: '', body: [pick(tp.pain.ko, tp.pain.ja)], weight: 0.9, about: (ja ? tp.queries.ja : tp.queries.ko).join(' ') });
  const menu = pick('화면 바로 가기', '画面へ移動');
  const go: [string, string, string, string, string][] = [
    ['#/concerts/tickets', '티켓 접수 일정', 'チケット受付日程', '예매가 열리는 날짜와 접수 기간을 모아 봅니다.', '受付開始日と期間をまとめて見られます。'],
    ['#/concerts', '공연 일정', '公演日程', '내한 공연과 현지 공연을 날짜순으로 봅니다.', '来日・渡韓公演を日付順に見られます。'],
    ['#/concerts/festivals', '음악 페스티벌', '音楽フェス', '한국과 일본의 음악 페스티벌 일정입니다.', '韓国・日本の音楽フェスの日程です。'],
    ['#/fanclub', '팬클럽 가입 조건과 회비', 'ファンクラブの会費と入会条件', '팀별 회비, 거주지 조건, 결제 수단을 비교합니다.', 'アーティスト別に会費・居住国の条件・支払い方法を確認できます。'],
    ['#/chart', '음악 차트 순위', '音楽チャート', '한국과 일본의 공개 차트를 봅니다.', '日本と韓国の公開チャートを見られます。'],
    ['#/news', '아티스트 소식', 'アーティストのニュース', '내한·발매·투어 기사를 모아 봅니다.', '来日・リリース・ツアーの記事をまとめて見られます。'],
    ['#/goods', '앨범·굿즈 판매처', 'CD・グッズの販売店', '판매처별 가격과 특전을 비교합니다.', '販売店ごとの価格と特典を比較できます。'],
    ['#/assist', '번역·입력 예시', '翻訳・記入例', '가입 화면의 일본어를 옮기고 주소·이름 입력 예시를 봅니다.', '画面の文章を翻訳し、住所・氏名の記入例を確認できます。'],
    ['#/community/fanclub', '팬클럽 가입 게시판', 'ファンクラブ入会の掲示板', '가입하다 막힌 점을 질문하고 다른 팬의 글을 봅니다.', '入会でつまずいた点を質問し、ほかのファンの投稿を読めます。'],
    ['#/community/ticket', '원정·티켓 게시판', '遠征・チケットの掲示板', '예매와 원정에 대해 질문하고 후기를 봅니다.', 'チケットや遠征について質問し、レポを読めます。'],
  ];
  for (const [href, k, j, kb, jb] of go) docs.push({ href, from: menu, title: pick(k, j), group: '', body: [pick(kb, jb)] });
  return docs;
}

type Indexed = { d: Doc; title: Set<string>; side: Set<string>; body: Set<string>[]; all: Set<string> };
const cache = new Map<string, { rows: Indexed[]; df: Map<string, number> }>();
function indexed(ja: boolean, edition: string) {
  const key = `${ja}|${edition}`, hit = cache.get(key);
  if (hit) return hit;
  const rows = buildDocs(ja, edition).map((d) => {
    const title = features(d.title), side = features(`${d.group} ${d.about || ''}`), body = d.body.map((x) => features(x));
    return { d, title, side, body, all: new Set([...title, ...side, ...body.flatMap((x) => [...x])]) };
  });
  const df = new Map<string, number>();
  for (const r of rows) for (const f of r.all) df.set(f, (df.get(f) || 0) + 1);
  const made = { rows, df };
  cache.set(key, made);
  return made;
}

/* 질문에 섞인 「모르는 이름」 하나. 있으면 화면이 그 이름만 짚어 못 찾았다고 말한다.
   이름은 보통 「○○ 팬클럽」처럼 뜻이 있는 말보다 앞에 온다. 문장으로 물었을 때는 그 앞의 말만 보고, 말끝(요·는지·까)이 붙은 말은 이름으로 보지 않는다. */
const ENDING = /(?:[요까죠네니]|나|는지|은지|을지|하게|해서|하고|려고|려면|는데|은데|니다|주라|줘|봐|건가|던데)$/;
const PARTICLE = /(?:이랑|에서|으로|에게|한테|까지|부터|은|는|이|가|을|를|의|도|만|와|과|랑|로)$/;
export function unknownName(query: string, { ja = getLocale() === 'ja', edition = 'kr', names = [] as string[] } = {}): string {
  if (names.length) return '';
  const { df } = indexed(ja, edition);
  let s = ` ${flat(query).slice(0, 160)} `;
  for (const [, re] of CONCEPT) s = s.replace(re, ' \u0001 ');
  const sentence = /[?？]|(?:[요까죠]|나|니다|줘|ですか|ますか|たい|ください|の)\s*$/.test(s.replace(/\u0001/g, '')) || s.replace(FILLER, '').trim() !== s.trim();
  const words = s.replace(FILLER, ' ').split(/\s+/).filter(Boolean);
  const first = words.indexOf('\u0001');
  const seen = (w: string) => { const f = [...features(w)]; return !f.length || f.filter((x) => df.has(x)).length * 2 > f.length; };
  const pick = words.map((w, i) => ({ w: w.replace(/[^a-z0-9가-힣ァ-ヶー一-龯々]/g, ''), i })).filter(({ w, i }) => {
    if (w.length < 2 || w.includes('\u0001') || seen(w)) return false;
    const latin = /^[a-z0-9]+$/.test(w);
    if (!latin && sentence && first >= 0 && i > first) return false;
    return latin || !/[가-힣]/.test(w) || (!ENDING.test(w) && w.replace(PARTICLE, '').length > 1);
  }).map(({ w }) => (/[가-힣]/.test(w) ? w.replace(PARTICLE, '') : w));
  if (!pick.length) return '';
  /* 사용자가 쓴 표기(대문자 등)를 그대로 돌려준다 */
  const at = query.normalize('NFKC').toLowerCase().indexOf(pick[0]);
  return at < 0 ? pick[0] : query.normalize('NFKC').slice(at, at + pick[0].length);
}

/* names: 이미 찾은 팀 이름. 질문에서 빼고 남은 말로 답을 찾는다 */
export function findAnswers(query: string, { ja = getLocale() === 'ja', edition = 'kr', names = [] as string[], limit = 5 } = {}): Answer[] {
  let q = flat(query).slice(0, 160);
  for (const n of names.map(flat).filter((x) => x.length > 1).sort((a, b) => b.length - a.length)) q = q.split(n).join(' ');
  const { rows, df } = indexed(ja, edition);
  /* 팀을 찾았으면 색인에 없는 나머지 글자는 팀의 별명이다(「백넘버 연회비」의 백넘버) */
  const all = [...features(q)], known = all.filter((f) => df.has(f));
  /* 말투는 사람마다 다르다. 뜻을 알아들은 말이 하나라도 있으면 그 말로 답하고, 색인에 없는 나머지(말투·모르는 팀 이름)는
     점수에서 빼는 대신 partial 로 알려 화면이 「못 찾은 말이 있다」고 같이 말하게 한다 */
  const want = names.length || known.some((f) => f[0] === '#') ? known : all;
  const partial = !names.length && known.length < all.length;
  if (!want.length) return [];
  /* 뜻이 분명한 말이 없으면(팀 별명일 수 있다) 본문에 우연히 들어 있는 글자로 답하지 않는다 */
  const clear = want.some((f) => f[0] === '#');
  if (names.length && !clear) return [];
  /* 드문 말일수록 무겁게. 색인에 아예 없는 말(모르는 팀 이름 등)은 가장 무거워 억지 답을 막는다 */
  const idf = (f: string) => (f[0] === '#' ? 1.3 : 1) * Math.log(1 + rows.length / ((df.get(f) || 0) + 0.5)) * (f[0] !== '#' && /^[^a-z0-9]/.test(f) ? (clear ? 0.4 : 0.6) : 1);
  const total = want.reduce((n, f) => n + idf(f), 0);
  const out: Answer[] = [];
  for (const r of rows) {
    let got = 0, cover = 0;
    for (const f of want) {
      const w = r.title.has(f) ? 3 : r.side.has(f) ? 1.6 : r.all.has(f) ? 1 : 0;
      if (w) { got += idf(f) * w; cover += idf(f); }
    }
    if (!cover) continue;
    const coverage = cover / total;
    /* 제목이 질문과 딱 맞는 짧은 답을 앞에 */
    const extra = [...r.title].filter((f) => !want.includes(f)).length;
    const best = r.d.body.map((x, i) => ({ x, n: want.reduce((n, f) => n + (r.body[i].has(f) ? idf(f) : 0), 0) })).sort((a, b) => b.n - a.n)[0];
    out.push({ ...r.d, score: (got / (total * 3)) * (1 - Math.min(extra, 8) * 0.02) * (r.d.concept && want.includes(r.d.concept) ? 1 : r.d.weight || 1), coverage, text: best?.x || r.d.body[0] || '', partial });
  }
  const top = out.filter((x) => x.coverage >= 0.6 && x.score >= (clear ? 0.2 : 0.4)).sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  return top.filter((x) => x.score >= (top[0]?.score || 0) * 0.5 && !seen.has(x.href) && !!seen.add(x.href)).slice(0, limit);
}

/* 팀 이름과 함께 가입·회비를 물었는가 — 그러면 그 팀의 가입 안내가 첫 답이다 */
export const asksJoin = (q: string) => ['#fanclub', '#join', '#fee', '#pay', '#debit', '#renew', '#overseas', '#phone', '#address'].some((f) => features(q).has(f));

const cut = (s: string, n = 130) => (s.length > n ? s.slice(0, n).replace(/\s\S*$/, '') + '…' : s);
export function answersHtml(list: Answer[]) {
  if (!list.length) return '';
  return `<section class="sec s-ans" aria-label="${L('안내에서 찾은 답', '案内から見つかった答え')}"><div class="sec-head"><h2>${L('안내에서 찾은 답', '案内から見つかった答え')}</h2></div><ul data-content-original>${list.map((x) => `<li><a href="${esc(x.href)}"><small>${esc(x.from)}</small><b>${esc(x.title)}</b><span>${esc(cut(x.text))}</span>${icon('i-chev-r', 'ic xs')}</a></li>`).join('')}</ul></section>`;
}
