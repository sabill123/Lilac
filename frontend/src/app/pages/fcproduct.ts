import {guide,absent,caveat, mainIndex} from '../membership/guides';
import {cover,matchGuide,sideNoRefund,region,receipt,guideBody,provenance,ticketNotes,sourceLinks} from '../membership/desk';
import {ticketNow, ticketTimeReady} from '../ui';
import {related} from '../pilot/common';
import {renewal} from '../pilot/agenda';
import { assistanceHtml, mountAssistance } from '../assistance';
import type { AssistanceContext } from '../assistance';
import { fanclubCacheNotice } from './fanclub';
import { judge, readFit, fitForm, fitTag, fitReasons, bindFit } from '../membership/fit';
import type { FanclubCache } from './fanclub';
import { safeExternal } from './_safety';
/* 가입 안내: 검토한 자료는 팀과 공식 주소가 모두 맞을 때 사용한다. 자동 수집 누락 시 날짜를 명시해 별도로 제공한다. */
import { api } from '../../api';
import { howtoBox } from './howto';
import { themeAttrs } from '../artist-theme';
import { state } from '../state';
import { t, getLocale } from '../i18n';
import { esc, icon, money, errorState, notFoundState, skeletonRows } from '../ui';
import { withUtm, approx, fcWindowRow } from '../fanclub';
import type { Fanclub, FcFacts } from '../fanclub';
import { platformOf, guideSteps, payKo, srcLinks, clubName, displayName, PLATFORM_NAME, CHECKED } from '../fcguide';
import type { Amt, Residence, GuideFacts } from '../fcguide';
import { likeBtn, shareBtn, bindSocial, avatar } from '../social';
import { cleanPays, summaryRows, summaryHtml, prepCards, prepHtml, platKey, platformNotesHtml, PLATFORM_KNOW, KNOW_CHECKED } from '../fcknow';
import type { Evidence, Verdict } from '../fcknow';
import SHOTS from '../fcshots.json';
import type { Target } from '../social';
import { ct } from '../cm-i18n';

type Facts = FcFacts & { residence?: Residence | null; overseasJoin?: string | null; image?: string | null; period?: string | null; ogTitle?: string | null; fees: FcFacts['fees'] & { free?: boolean }; evidence?: Evidence | null; verdict?: Verdict | null; evidencePages?: string[]; globalSite?: { url: string; label: string } | null; salesPolicy?: { quote: string; seller: string | null; sellerAddress: string | null; url: string; checkedAt?: string } | null };
interface Profile { id: string | null; name: string; names: string[]; origin: string; photo: { picture?: string } | null; artwork: string | null; fanclub: (Fanclub & { cache?: FanclubCache | null }) | null }

const KO = {
  crumbs: '팬클럽', official: '공식 팬클럽', residence: '거주지', resQ: '어디에 사시나요? 사는 곳에 따라 코스와 금액이 다릅니다.', course: '코스', ovs: '해외 (한국 등)', jp: '일본',
  annual: '연회비', annualShip: '연회비 · 특전 우편 발송', annualNoShip: '연회비 · 특전 발송 없음', monthly: '월회비', free: '무료 회원',
  perYear: '/ 1년', perMonth: '/ 1개월', seePage: '가입 페이지 기준', period: '회원 기간', pay: '결제', renew: '자동 갱신', renewYes: '신용카드 결제는 자동 갱신',
  lang: '가입 화면', langKo: '한국어 지원(자동 번역)', langJa: '일본어', windows: '선행 접수', windowsN: '마감 전 {n}건', windowsNone: '자동 확인 불가 · 공지 참조',
  join: '공식 사이트에서 가입하기', joinOvs: '해외 거주자로 가입하기', note: '결제와 가입은 팬클럽 공식 사이트에서 진행됩니다. Lilac은 가입을 대신하지 않습니다.',
  tabHow: '가입 방법', tabFee: '요금·결제', tabNote: '유의사항', tabWin: '선행 접수', tabQna: '문의', tabCheck: '가입 조건', tabPrep: '준비물',
  checkH: '한국에서 가입할 수 있나요', prepH: '가입 준비물', platH: '{p} 공통 규칙', globalBtn: '해외 팬용 사이트',
  src: '출처', feeTable: '거주지별 요금', col: ['', '해외 거주 (한국)', '일본 거주'],
  noteH: '가입 전에 확인하세요', notFound: '이 아티스트의 공식 팬클럽을 찾지 못했습니다.',
  nLocked: '거주지 코스를 잘못 고르면 탈퇴 후 다시 가입해야 하고, 낸 회비는 돌려받지 못합니다.',
  nReal: '반드시 본인 명의로 가입합니다. 선행 신청 때 신청자와 회원 정보가 다르면 접수되지 않습니다.',
  nDebit: '체크카드·선불카드는 동작을 보장하지 않습니다. 해외 결제가 되는 신용카드를 준비하세요.',
  nRenew: '신용카드로 낸 회비는 자동 갱신됩니다. 끄는 기한은 팬클럽 마이페이지 안내를 따르세요.',
  nShip: '회원증 등 특전의 해외 발송은 "특전 우편 발송" 코스에서만 됩니다.',
  nJpOnly: '일본에 거주하고 일본 국내 우편으로 받을 수 있는 주소가 있어야 가입할 수 있습니다(회원 규약).',
  nLimits: '해외 거주 회원은 일부 서비스(굿즈 구매 등)가 제한될 수 있다고 안내되어 있습니다.',
  nCheck: '요금·조건은 팬클럽이 바꿀 수 있습니다. Lilac은 가입 페이지와 FAQ를 주기적으로 다시 읽어 바뀌면 이 화면에 반영합니다.',
  qnaH: '가입 질문과 후기', qnaGo: '팬클럽 가입 게시판', qnaAsk: '질문 쓰기', qnaEmpty: '아직 이 팬클럽에 관한 글이 없습니다.',
  imgSrc: '이미지: 공식 팬클럽 사이트', checked: '{d} 확인',
  wvPay: 'JAPAN 샵: 신용카드·일본 편의점·PayPay 등 / GLOBAL 샵: 국내 카드·간편결제 (Weverse 고객센터)',
};
const JA: typeof KO = {
  crumbs: 'ファンクラブ', official: '公式ファンクラブ', residence: 'お住まい', resQ: 'お住まいはどちらですか？ コースと金額が変わります。', course: 'コース', ovs: '日本以外', jp: '日本',
  annual: '年会費', annualShip: '年会費・特典発送あり', annualNoShip: '年会費・特典発送なし', monthly: '月会費', free: '無料会員',
  perYear: '/ 1年', perMonth: '/ 1か月', seePage: '入会ページ参照', period: '会員期間', pay: '支払い', renew: '自動継続', renewYes: 'クレジットカードは自動継続',
  lang: '入会ページ', langKo: '韓国語あり', langJa: '日本語', windows: '先行受付', windowsN: '締切前 {n}件', windowsNone: '自動確認不可・公式参照',
  join: '公式サイトで入会', joinOvs: '海外在住で入会', note: '支払いと入会は公式サイトで行います。Lilacは入会を代行しません。',
  tabHow: '入会方法', tabFee: '会費・支払い', tabNote: '注意事項', tabWin: '先行受付', tabQna: '質問', tabCheck: '入会の条件',  tabPrep: '準備',
  checkH: '入会の条件', prepH: '入会前の準備', platH: '{p} 共通ルール', globalBtn: '海外ファン向けサイト',
  src: '出典', feeTable: 'お住まい別の会費', col: ['', '海外在住', '日本在住'],
  noteH: '入会前にご確認ください', notFound: '公式ファンクラブが見つかりませんでした。',
  nLocked: '居住地コースを誤って選ぶと退会しないと変更できず、返金もありません。',
  nReal: '必ず本人名義で登録してください。先行申込時に申込者と会員情報が違うと受け付けられません。',
  nDebit: 'デビット・プリペイドカードは動作保証外です。',
  nRenew: 'クレジットカードは自動継続です。',
  nShip: '会員証など特典の海外発送は「特典発送あり」コースのみ。',
  nJpOnly: '日本国内に居住し、国内郵便で届く住所が必要です(会員規約)。',
  nLimits: '海外会員は一部サービスが異なります。',
  nCheck: '会費・条件は変更されることがあります。Lilacは入会ページとFAQを定期的に読み直し、変更があれば反映します。',
  qnaH: '入会の質問とレポ', qnaGo: 'ファンクラブ入会掲示板', qnaAsk: '質問する', qnaEmpty: 'このファンクラブについての投稿はまだありません。',
  imgSrc: '画像: 公式ファンクラブサイト', checked: '{d} 確認',
  wvPay: 'クレジットカード・コンビニ・PayPayほか(JAPANショップ、Weverseヘルプ)',
};

/* 회원 기간 원문 → 한국어 */
function periodKo(p: string | null | undefined) {
  if (!p) return '';
  if (getLocale() === 'ja') return p;
  if (/入会月を含む\s*12\s*[ヵヶかカケ]月/.test(p)) return '가입한 달 포함 12개월';
  if (/入会日(?:より|から)\s*365\s*日/.test(p)) return '가입일부터 365일';
  if (/翌年同月同日まで/.test(p)) return '가입일부터 1년(다음 해 같은 날까지)';
  if (/翌年同月末日まで/.test(p)) return '다음 해 같은 달 말일까지';
  if (/入会を承認した日の翌月1日から\s*1\s*年/.test(p)) return '입회 승인 다음 달 1일부터 1년';
  if (/ご?入会月の翌年の月末まで/.test(p)) return '가입한 달의 다음 해 같은 달 말일까지';
  /* 번역 규칙이 없는 표기는 원문 그대로 두되 원문임을 알린다 */
  return `${p} (원문)`;
}

interface Opt { key: string; label: string; sub?: string; amt: Amt | null; per: 'y' | 'm'; free?: boolean }

export async function renderFanclubProduct(root: HTMLElement, alive: () => boolean, artistId: string) {
  const L = getLocale() === 'ja' ? JA : KO;
  root.innerHTML = `<div class="page fcpd detail-fanclub"><div class="pdp">${'<div class="sk sk-block"></div>'.repeat(2)}</div></div>`;
  let missing = false;
  const [live, fx] = await Promise.all([
    api(`/api/live/artist?id=${encodeURIComponent(artistId)}&edition=${state.edition}`).catch((e) => { missing = e?.status === 404; return null; }) as Promise<Profile | null>,
    api('/api/live/fx').catch(() => null),
    ticketTimeReady(),
  ]);
  if (!alive()) return;
  if ((live as { error?: string } | null)?.error === 'not found') missing = true;
  const saved=guide(artistId);
  const unavailable=!!saved&&(!live?.name||!live.fanclub||live.fanclub.found===false||!(live.fanclub.entry||live.fanclub.home));
  const p:Profile|null=unavailable&&saved?{id:artistId,name:live?.name||saved.name,names:live?.names||[saved.name],photo:live?.photo||null,artwork:live?.artwork||null,origin:live?.origin||saved.origin||(saved.ovs?'jp':'kr'),fanclub:{name:saved.club,entry:saved.entry,home:saved.entry,platform:null,facts:null,windows:[],tours:[],cache:{state:'stale'}}}:live;
  if (!p?.name && missing) { root.innerHTML = notFoundState('fanclub'); return; }
  if (!p?.name) {
    root.innerHTML = related(artistId)+errorState(t('err.generic'));
    root.querySelector('[data-retry]')?.addEventListener('click', () => renderFanclubProduct(root, alive, artistId));
    return;
  }
  const fc = p.fanclub;
  const ja0 = getLocale() === 'ja';
  if (!p || !fc || fc.found === false || !(fc.entry || fc.home)) {
    /* 찾지 못한 팀도 빈 화면으로 두지 않는다: 조사 결과(없음·확인 못 함)와 다음에 할 일을 보여 준다 */
    const no = absent(artistId);
    const nm = displayName(p.name, p.names || []);
    const srcs = sourceLinks(no?.sources || []);
    const board = `#/community/${encodeURIComponent(artistId)}/write?tpl=ask`;
    root.innerHTML = `<div class="page fcpd detail-fanclub"><section class="me-none zn-seq">
      <p class="me-none-k">${esc(nm)}</p>
      <h1>${esc(no?.kind === 'closed' ? (ja0 ? '現在は募集期間外です' : '지금은 모집 기간이 아닙니다') : no?.kind === 'none' ? (ja0 ? '公式ファンクラブは確認できませんでした' : '운영 중인 공식 팬클럽을 확인하지 못했습니다') : no ? (ja0 ? '公式ファンクラブの案内を確認できませんでした' : '공식 팬클럽 안내를 확인하지 못했습니다') : L.notFound)}</h1>
      ${no ? `<p class="me-none-why">${esc(no.reason[ja0 ? 1 : 0])}</p><p class="me-how">${esc(no.checked.replaceAll('-', '.'))} · ${ja0 ? '調査した日時点の内容です。' : '조사한 날 기준입니다.'}</p>${srcs ? `<p class="me-srcs"><b>${ja0 ? '確認した公式ページ' : '확인한 공식 페이지'}</b>${srcs}</p>` : ''}` : `<p class="me-none-why">${ja0 ? '公式サイトの「FANCLUB」「MEMBERSHIP」「入会」リンクから入会案内をご確認ください。' : '공식 사이트의 「FANCLUB」「MEMBERSHIP」「入会」 링크에서 입회 안내를 확인해 보세요.'}</p>`}
      <ol class="me-none-next"><li><span>01</span><div>${ja0 ? '公式サイトと公式SNSのプロフィールにあるリンクだけを使ってください。検索広告や代行サイトは公式ではありません。' : '공식 사이트와 공식 SNS 프로필에 걸린 링크만 사용하세요. 검색 광고나 대행 사이트는 공식이 아닙니다.'}</div></li><li><span>02</span><div>${ja0 ? '入会案内で「日本以外にお住まいの方」「海外」の記載と支払い方法を先に確認します。' : '입회 안내에서 「日本以外にお住まいの方」「海外」 표기와 결제 수단을 먼저 확인합니다.'}</div></li><li><span>03</span><div>${ja0 ? '見つけた公式ページや入会体験は掲示板で共有できます。' : '찾은 공식 페이지나 가입 경험은 게시판에 남겨 다른 팬과 나눌 수 있습니다.'}</div></li></ol>
      <p class="me-none-acts"><a class="btn btn-solid" href="${board}">${ja0 ? '掲示板で質問する' : '게시판에 질문하기'}</a><a class="btn btn-line" href="#/fanclub">${esc(L.crumbs)}</a></p>
      ${related(artistId)}${fanclubCacheNotice(fc?.cache)}</section></div>`;
    return;
  }
  const f = (fc.facts || { fees: null, overseas: 'unknown', payments: [], languages: [] }) as Facts;
  const plat = platformOf(fc);
  const ja = getLocale() === 'ja';
  const res = f.residence || null;
  const pk = platKey(fc.platform || f.platform, fc.entry || fc.home || '');
  const vo = f.verdict?.overseas || null;
  const ovsState = plat === 'familyclub' ? 'no' : f.overseas === 'yes' || f.overseas === 'no' ? f.overseas : vo === 'limited' ? 'limited' : vo || (pk && PLATFORM_KNOW[pk]?.overseas?.v === 'yes' ? 'yes' : pk && PLATFORM_KNOW[pk]?.overseas?.v === 'no' ? 'no' : 'unknown');
  const saleOpen = ((fc as { saleOpen?: boolean | null }).saleOpen ?? (f as { saleOpen?: boolean | null }).saleOpen) ?? null;
  const aname = displayName(p.name, p.names || []);
  const g=matchGuide({artistId,found:true,entry:fc.entry||'',saleOpen,photo:null});
  const cav = g ? undefined : caveat(artistId);
  const club = g?.club || cav?.club || clubName(fc.name || f.name) || (plat === 'weverse' ? 'Weverse Membership' : `${aname} ${L.official}`);
  const photo = p.photo?.picture || p.artwork || null;
  const image = f.image || photo;
  document.title = `${club} · ${aname} · Lilac`;

  /* 옵션: 거주지 → 코스 */
  const courses = (side: 'ovs' | 'jp'): Opt[] => {
    if(g)return (g[side]||g.jp).map((o,i)=>({key:String(i),label:o.title[+ja],amt:null,per:o.monthly?'m':'y'}));
    const c = res ? (side === 'ovs' ? res.overseas : res.jp) : null;
    if (c) {
      const out: Opt[] = [];
      if (c.annual) out.push({ key: 'a', label: c.annualShip ? L.annualNoShip : L.annual, amt: c.annual, per: 'y' });
      if (c.annualShip) out.push({ key: 'as', label: L.annualShip, sub: c.shipFee ? `+${c.shipFee.cur === 'USD' ? `${c.shipFee.v} USD` : money(c.shipFee.v, 'JPY')}` : '', amt: c.annualShip, per: 'y' });
      out.push({ key: 'm', label: L.monthly, amt: c.monthly, per: 'm' });
      return out;
    }
    const fe = f.fees;
    if (fe?.free) return [{ key: 'f', label: L.free, amt: { v: 0, cur: 'JPY' }, per: 'y', free: true }];
    const out: Opt[] = [];
    if (fe?.annual || !fe?.monthly) out.push({ key: 'a', label: L.annual, amt: fe?.annual ? { v: fe.annual, cur: 'JPY' } : null, per: 'y' });
    if (fe?.monthly) out.push({ key: 'm', label: L.monthly, amt: { v: fe.monthly, cur: 'JPY' }, per: 'm' });
    return out;
  };
  const hasRes = g?!!g.ovs:!!(res && res.jp);
  let side: 'ovs' | 'jp' = g?region(g):ja && state.edition === 'jp' && hasRes ? 'jp' : 'ovs';
  let sel = g ? mainIndex(g[side] || g.jp) : 0;
  const amtText = (a: Amt | null, free = false) => (free ? L.free : a ? (a.cur === 'USD' ? `${a.v} USD` : money(a.v, 'JPY')) : L.seePage);

  const at=ticketNow();
  const windows = (fc.windows || []).filter((w) => !w.trade && at!==null && w.closesAt && Date.parse(w.closesAt)>at && !fc.cache?.lastError && fc.cache?.state!=='stale');
  const tg: Target = { kind: 'fanclub', ref: artistId, snap: { title: club, artist: p.name, artistId, image: image || undefined, platform: PLATFORM_NAME[plat] } };
  const specs = () => {
    const pay = res ? (side === 'ovs' ? res.overseas : res.jp) : null;
    const rows: [string, string][] = [];
    if (f.period) rows.push([L.period, periodKo(f.period)]);
    const pl = pay ? pay.payments : f.payments || [];
    if (pl.length) rows.push([L.pay, `${payKo(cleanPays(pl)).join(', ')}${pay?.debitNg ? ` (${t('fc.debitNg')})` : ''}`]);
    else if (plat === 'weverse') rows.push([L.pay, L.wvPay]);
    if (res?.autoRenew) rows.push([L.renew, L.renewYes]);
    /* languages 미수집을 "일본어"로 단정하지 않는다 */
    rows.push([L.lang, f.languages?.includes('한국어') ? L.langKo : f.languages?.length ? f.languages.join(', ') : (ja ? '未確認(原文で確認)' : '미확인(원문 확인)')]);
    rows.push([L.windows, windows.length ? L.windowsN.replace('{n}', String(windows.length)) : L.windowsNone]);
    return rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  };
  const flags = [
    fc.cache?.lastError||fc.cache?.state==='stale'?'<li>'+(ja?'条件の再確認が必要':'가입 조건 재확인 필요')+'</li>':ovsState === 'yes' ? `<li class="ok">${esc(t('fc.overseas.yes2'))}</li>` : ovsState === 'no' ? `<li class="ng">${esc(t('fc.overseas.no2'))}</li>` : ovsState === 'limited' ? `<li>${esc(ja ? '海外は動作保証外' : '해외 이용 보증 안 함')}</li>` : plat === 'weverse' ? `<li>${esc(t('fc.overseas.wv'))}</li>` : `<li>${esc(t('fc.overseas.unknown2'))}</li>`,
    PLATFORM_NAME[plat] ? `<li>${esc(PLATFORM_NAME[plat])}</li>` : '',
    saleOpen === false ? `<li class="ng">${esc(t('fc.saleClosed'))}</li>` : '',
    f.fees && (f.fees as { taxIncluded?: boolean | null }).taxIncluded === false ? `<li>${esc(t('fc.taxExcl'))}</li>` : '',
  ].join('');

  const steps = guideSteps(plat, { ...f, overseas: ovsState === 'limited' ? 'unknown' : ovsState } as GuideFacts, `「${club}」`, fx, { isExample: !/mrsgreenapple\.com|WS266SX9B4/.test(fc.entry || '') });
  /* 이 팬클럽 자신의 가입 페이지 캡처(다른 팬클럽 화면을 예시로 쓰지 않는다) */
  const own = (SHOTS as Record<string, { at: string; shots: Record<string, { src: string; w: number; h: number }> }>)[artistId];
  if (own) {
    const capOf = (what: string) => ja ? `${club} ${what} · ${own.at.replace(/-/g, '.')} 撮影` : `${club} ${what} · ${own.at.replace(/-/g, '.')} 캡처`;
    const put = (i: number, key: string, what: string) => { const s = own.shots[key]; if (i >= 0 && s && !steps[i].img) steps[i].img = { src: s.src, w: s.w, h: s.h, cap: capOf(what) }; };
    put(0, 'top', ja ? '入会ページ' : '가입 페이지');
    put(steps.findIndex((s) => /요금|회비|会費/.test(s.h)), 'fee', ja ? '会費の案内' : '요금 안내');
    put(steps.findIndex((s) => /신규 입회|계정|Plus member ID|アカウント|入会手続き/.test(s.h)), 'join', ja ? '入会ページ(下部)' : '가입 페이지 아래쪽');
  }
  const notes = [res?.residenceLocked ? L.nLocked : '', res?.overseasLimits ? L.nLimits : ''].filter(Boolean);
  const cell = (a: Amt | null | undefined) => (a ? `<b>${a.cur === 'USD' ? `${a.v} USD` : money(a.v, 'JPY')}</b>${a.cur === 'JPY' && approx(a.v, fx) ? `<small>${esc(approx(a.v, fx))}</small>` : ''}` : `<span class="muted">${esc(L.seePage)}</span>`);
  const feeTable = res ? `<table class="pdp-table"><thead><tr>${L.col.map((c, i) => (i === 2 && !res.jp ? '' : `<th scope="col">${esc(c)}</th>`)).join('')}</tr></thead><tbody>
      <tr><th scope="row">${esc(L.annual)}</th><td>${cell(res.overseas.annual)}${res.overseas.annualShip ? `<span class="sub">${esc(L.annualShip)} ${res.overseas.annualShip.cur === 'USD' ? `${res.overseas.annualShip.v} USD` : money(res.overseas.annualShip.v, 'JPY')}</span>` : ''}</td>${res.jp ? `<td>${cell(res.jp.annual)}</td>` : ''}</tr>
      <tr><th scope="row">${esc(L.monthly)}</th><td>${cell(res.overseas.monthly)}</td>${res.jp ? `<td>${cell(res.jp.monthly)}</td>` : ''}</tr>
      <tr><th scope="row">${esc(L.pay)}</th><td>${esc(payKo(res.overseas.payments).join(', ') || '-')}</td>${res.jp ? `<td>${esc(payKo(res.jp.payments).join(', ') || '-')}</td>` : ''}</tr>
    </tbody></table>` : `<table class="pdp-table"><tbody>${courses('ovs').map((o) => `<tr><th scope="row">${esc(o.label)}</th><td>${o.free ? `<b>${esc(L.free)}</b>` : cell(o.amt)}</td></tr>`).join('')}${f.fees?.joinFee ? `<tr><th scope="row">${esc(t('fc.joinFee'))}</th><td>${cell({ v: f.fees.joinFee, cur: 'JPY' })}</td></tr>` : ''}${f.fees?.handlingFee ? `<tr><th scope="row">${esc(t('fc.handlingFee'))}</th><td>${cell({ v: f.fees.handlingFee, cur: 'JPY' })}</td></tr>` : ''}${f.fees?.annual && f.fees?.joinFee ? `<tr><th scope="row">${esc(t('fc.firstYear'))}</th><td>${cell({ v: f.fees.annual + f.fees.joinFee + (f.fees.handlingFee || 0), cur: 'JPY' })}<span class="sub">${esc(t('fc.firstYear.sub'))}</span></td></tr>` : ''}${(f.payments || []).length ? `<tr><th scope="row">${esc(L.pay)}</th><td>${esc(payKo(f.payments).join(', '))}</td></tr>` : ''}</tbody></table>`;
  const srcUrl = f.url || fc.entry || fc.home || '';
  /* 세금 표기: 수집된 값만. 모르면 미확인으로 둔다 */
  const taxIncl = (f.fees as { taxIncluded?: boolean | null } | null)?.taxIncluded;
  const taxRow = `<tr><th scope="row">${ja ? '税' : '세금'}</th><td${res?.jp ? ' colspan="2"' : ''}>${taxIncl === true ? esc(ja ? '税込（原文表記）' : '세금 포함(원문 표기)') : taxIncl === false ? esc(ja ? '税別（原文表記）' : '세금 별도(원문 표기)') : `<span class="muted">${esc(ja ? '未確認・原文で確認' : '미확인 · 원문에서 확인')}</span>`}</td></tr>`;
  const feeTableFull = feeTable.replace(/<\/tbody><\/table>$/, `${taxRow}</tbody></table>`);
  const rowsAll = summaryRows({ evidence: f.evidence || null, verdict: f.verdict || null, overseas: ovsState, platform: pk, payments: (res?.overseas?.payments?.length ? res.overseas.payments : f.payments) || [], payKo, residence: res, pagesRead: f.evidencePages, club: `「${club}」`, entry: f.url || fc.entry || null });
  /* 가입 페이지가 "본인 명의 등록"을 요구(residence.realName)하는데 본인 확인 판정이 비어 있으면
   * "안내 없음"으로 모순되게 보여 주지 않는다. 같은 가입 페이지 출처로 원문 의미만 옮긴다. */
  const rowsName = res?.realName && !f.verdict?.realName ? rowsAll.map((r) => r.key === 'name' ? { ...r, tone: 'warn' as const, status: ja ? '本人名義で登録' : '본인 명의로 가입', text: L.nReal, ev: [], src: srcUrl ? [{ ko: '이 팬클럽 가입 페이지', ja: '入会ページ', url: srcUrl }] : undefined } : r) : rowsAll;
  /* Weverse 상품 注意事項의 판매 대상 문장: 원문 인용 + 같은 화면의 판매자 표기만. 한국 거주자 가능/불가는 판정하지 않는다 */
  const sp = f.salesPolicy && safeExternal(f.salesPolicy.url) ? f.salesPolicy : null;
  const rows = sp && ovsState !== 'yes' && ovsState !== 'no' ? rowsName.map((r) => r.key === 'ovs' ? { ...r, tone: 'warn' as const, status: ja ? '販売対象の記載あり' : '판매 대상 제한 문구 있음', text: (ja ? `商品ページの注意事項: 「${sp.quote}」` : `상품 페이지 주의사항에 "이 상품은 판매자가 속한 국가·지역에 사는 고객에게 판매됩니다"라고 적혀 있습니다.`) + (sp.seller ? (ja ? ` 販売者表記: ${sp.seller}${sp.sellerAddress ? `（${sp.sellerAddress}）` : ''}。` : ` 같은 화면의 판매자 표기: ${sp.seller}${sp.sellerAddress ? ` (${sp.sellerAddress})` : ''}.`) : '') + (ja ? '' : ' 한국 거주자가 살 수 있는지는 이 문장만으로 판단하지 않았습니다. 구매 전에 원문과 다른 국가 샵(GLOBAL 등) 멤버십을 확인하세요.'), ev: [{ quote: sp.quote, url: sp.url }], src: undefined } : r) : rowsName;
  const feeFor = res?.overseas?.annual ? { v: res.overseas.annual.v, per: 'y' as const, cur: res.overseas.annual.cur } : f.fees?.annual ? { v: f.fees.annual, per: 'y' as const } : f.fees?.monthly ? { v: f.fees.monthly, per: 'm' as const } : null;
  const showPrep = !g && !ja && ovsState !== 'no';
  const pkName = pk || '';
  /* 부제: og:title 에서 사이트 이름을 뺀 팬클럽 쪽 표기 ("… OFFICIAL SITE｜OFFICIAL FAN CLUB 「Ringo Jam」" → 뒤쪽) */

  const assistanceContext:AssistanceContext={kind:'fanclub',artistId,artistName:aname,title:club,url:fc.entry||fc.home||'',image:image||undefined};
  root.innerHTML = `<div class="page fcpd detail-fanclub me-desk" data-band="${esc(artistId)}" ${themeAttrs({ id: artistId, name: p.name })}>
    <nav class="crumbs" aria-label="breadcrumb"><a href="#/fanclub">${esc(L.crumbs)}</a>${icon('i-chev-r', 'ic xs')}<a href="#/artist/${encodeURIComponent(artistId)}">${esc(aname)}</a></nav>
    <section class="pdp">
      <div class="pdp-media">
        ${cover(artistId,g?.name||aname,club,g?.photo||photo||f.image)}
        <div class="me-actions"><a class="btn btn-solid" data-detail-scroll href="#pdpHow">${L.tabHow}${icon('i-chev-r')}</a><a class="btn btn-line pdp-join" id="pdpJoin" target="_blank" rel="noopener noreferrer" data-fc-track="join" data-artist="${esc(artistId)}"></a></div>
        <div class="me-domain"><span id="meHost"></span>${g?.credit?'<a href="'+esc(g.credit)+'" target="_blank" rel="noopener noreferrer">'+(ja?'写真の出典':'사진 출처')+'</a>':''}</div>
      </div>
      <div class="pdp-info">
        <div class="me-heading"><h2>${ja?'会費と支払い':'회비와 결제 방법'}</h2>${likeBtn(tg, 'is-box')}${shareBtn(null, `#/fanclub/${encodeURIComponent(artistId)}`, `${club} · ${p.name}`, 'is-box icon-only')}</div>
        <section class="fit-box" aria-label="${ja?'自分の条件での入会可否':'내 조건으로 본 가입 가능 여부'}"><div data-fit-result aria-live="polite"></div>${fitForm(readFit())}</section>
        ${unavailable?'<p class="me-offline">'+(ja?'自動取得できないため、確認日付きの案内を表示しています。':'자동 조회가 되지 않아 확인 날짜가 있는 안내를 표시합니다.')+'</p>':''}
        ${g?'':fanclubCacheNotice(fc.cache)+'<ul class="pdp-flags">'+flags+'</ul>'}
        <div class="pdp-opts">
          ${hasRes ? `<div class="pdp-opt"><p class="pdp-opt-h pdp-opt-q">${esc(L.resQ)}</p><div class="pdp-seg" role="radiogroup" aria-label="${esc(L.residence)}">${(['ovs', 'jp'] as const).map((s) => `<button type="button" role="radio" data-side="${s}" tabindex="${s === side ? 0 : -1}" aria-checked="${s === side}">${esc(s === 'ovs' ? L.ovs : L.jp)}</button>`).join('')}</div></div>` : ''}
          <div class="pdp-opt"><p class="pdp-opt-h">${esc(L.course)}</p><div class="pdp-courses" id="pdpCourses" role="radiogroup" aria-label="${esc(L.course)}"></div></div>
        </div>
        <div class="pdp-price" aria-live="polite" aria-atomic="true"><b id="pdpPrice"></b><span id="pdpPer"></span><small id="pdpKrw"></small></div>
        <div id="meReceipt" aria-live="polite"></div>
        <dl class="pdp-spec" id="pdpSpec" ${g?'hidden':''}></dl>
        <div class="me-jumps"><a data-assist-scroll href="#pdpAssist">${ja?'入力例':'입력 예시'}</a><a data-detail-scroll href="#pdpQna">${L.tabQna}</a>${related(artistId)}</div>
        ${cav ? `<div class="me-caveat" role="note"><p>${esc(cav.text[ja ? 1 : 0])}</p><p class="me-how">${esc(cav.checked.replaceAll('-', '.'))}${cav.sources.length ? ' · ' + sourceLinks(cav.sources) : ''}</p></div>` : ''}
        <p class="pdp-note">${esc(L.note)}</p>
      </div>
    </section>
    <nav class="pdp-tabs" id="pdpTabs" aria-label="${esc(ja ? '入会ガイド' : '가입 안내')}"><a href="#pdpHow" class="on">${esc(L.tabHow)}</a><a href="#pdpFee">${esc(L.tabFee)}</a><a href="#pdpCheck">${esc(L.tabCheck)}</a>${showPrep ? `<a href="#pdpPrep">${esc(L.tabPrep)}</a>` : ''}<a href="#pdpAssist">${ja?'入力サポート':'입력 도움'}</a><a href="#pdpWin">${esc(L.tabWin)}</a><a href="#pdpQna">${esc(L.tabQna)}</a></nav>
    <div class="pdp-detail">
      <section class="pdp-sec" id="pdpHow">
        <h2>${esc(L.tabHow)}${!g&&PLATFORM_NAME[plat] ? `<span>${esc(PLATFORM_NAME[plat])} · ${esc(L.checked.replace('{d}', CHECKED.replace(/-/g, '.')))}</span>` : ''}</h2>
        ${g?'<div id="meSteps"></div>':`<ol class="psteps">${steps.map((s, i) => `<li class="pstep">
          <div class="pstep-t"><h3>${i + 1}. ${esc(s.h)}</h3>${s.p.map((x) => `<p>${esc(x)}</p>`).join('')}${s.warn ? `<p class="pstep-warn">${icon('i-info', 'ic xs')}${esc(s.warn)}</p>` : ''}${s.src?.length || s.links?.length ? `<p class="pstep-src">${esc(L.src)} ${[...(s.links || []), ...srcLinks(s.src)].map((x) => `<a href="${esc(safeExternal(x.url))}" target="_blank" rel="noopener">${esc(x.label)}${icon('i-ext', 'ic xs')}</a>`).join('')}</p>` : ''}</div>
          ${s.img ? `<figure class="pstep-img"><a href="${esc(s.img.src)}" target="_blank" rel="noopener"><img src="${esc(s.img.src)}" alt="${esc(s.h)}" width="${s.img.w}" height="${s.img.h}" loading="lazy" decoding="async"></a><figcaption>${esc(s.img.cap)}</figcaption></figure>` : ''}
        </li>`).join('')}</ol>`}
        ${g&&own?`<details class="me-guide-shots"><summary>${ja?'公式画面の例':'공식 화면 예시'} · ${esc(own.at)}</summary>${Object.entries(own.shots).map(([key,x])=>`<a href="${esc(x.src)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(x.src)}" width="${x.w}" height="${x.h}" alt="${esc(club+' · '+key)}"></a>`).join('')}</details>`:''}
        <div class="me-jumps"><a data-assist-scroll href="#pdpAssist">${ja?'入力例と翻訳':'입력 예시와 번역'}</a><a data-detail-scroll href="#pdpWin">${L.tabWin}</a></div>
      </section>
      <section class="pdp-sec" id="pdpFee"><h2>${esc(L.tabFee)}</h2>${g?'<div id="meAll"></div>':`${feeTableFull}<p class="src-note">${esc(t('fc.source'))} <a href="${esc(safeExternal(srcUrl))}" target="_blank" rel="noopener">${esc(srcUrl.replace(/^https?:\/\//, '').slice(0, 60))}</a>${!ja && fx?.jpyKrw ? ` · ${esc(t('fcp.fx', { v: (fx.jpyKrw * 100).toFixed(0) }))}` : ''}</p>`}</section>
      <section class="pdp-sec" id="pdpCheck">
        ${g?`<h2>${L.tabCheck}</h2><p id="meRegion"></p>${!unavailable&&fc.cache?.lastError?fanclubCacheNotice(fc.cache):''}`:`
        <h2>${esc(L.checkH)}<span>${esc(L.checked.replace('{d}', KNOW_CHECKED.replace(/-/g, '.')))}</span></h2>
        ${summaryHtml(rows)}
        ${notes.length ? `<ul class="pdp-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        ${f.globalSite ? `<p class="fck-global"><a class="btn btn-line" href="${esc(safeExternal(f.globalSite.url))}" target="_blank" rel="noopener">${esc(L.globalBtn)}${icon('i-ext', 'ic xs')}</a></p>` : ''}
        ${pk && PLATFORM_KNOW[pk] ? `<h3 class="fck-h3">${esc(L.platH.replace('{p}', pkName))}</h3>${platformNotesHtml(pk)}` : ''}
      `}</section>
      ${showPrep ? `<section class="pdp-sec" id="pdpPrep"><h2>${esc(L.prepH)}</h2>${prepHtml(prepCards(feeFor, fx))}</section>` : ''}
      <div class="fcp-howto">${howtoBox({ id: artistId, name: p.name, origin: (p as { origin?: string }).origin }, club, { officialOnly: true })}</div>
      <section id="pdpAssist" class="pdp-sec"><p class="detail-boundary">${ja?'入会資格は公式サイトでご確認ください。入力内容は公式サイトに送信されません。':'가입 자격은 공식 사이트에서 확인하세요. 입력한 내용은 공식 사이트에 전송되지 않습니다.'}</p>${assistanceHtml(assistanceContext)}</section>
      <p class="pdp-change">${ja?'会費と条件は変わるため、最新の公式案内を優先してください。':'요금과 조건은 변경될 수 있어요. 최신 공식 안내를 우선하세요.'}</p>
      <section class="pdp-sec" id="pdpWin"><h2>${esc(L.tabWin)}</h2>${related(artistId)}${renewal(club,artistId)}${windows.length ? `<ul class="tlist">${windows.map((w) => fcWindowRow(w, { id: artistId, name: p.name })).join('')}</ul>` : `<p class="side-empty">${esc(t('fc.noWindows'))}</p>`}</section>
      <section class="pdp-sec" id="pdpQna"><h2>${esc(L.qnaH)}</h2><div id="pdpQnaList">${skeletonRows(2, 'sk-line')}</div>
        <p class="pdp-qna-act"><a class="btn btn-line" href="#/community/fanclub?q=${encodeURIComponent(club)}">${esc(L.qnaGo)}</a><a class="btn btn-solid" href="#/community/fanclub/write">${esc(L.qnaAsk)}</a></p></section>
    </div>
    <div class="pdp-bar"><a data-detail-scroll class="btn btn-line" href="#pdpHow">${L.tabHow}</a><a class="btn btn-solid lg" id="pdpJoin2" target="_blank" rel="noopener" data-fc-track="join" data-artist="${esc(artistId)}"></a></div>
  </div>`;

  mountAssistance(root,assistanceContext,{alive});
  root.querySelectorAll<HTMLAnchorElement>('[data-assist-scroll],[data-detail-scroll]').forEach(link => link.addEventListener('click',e=>{e.preventDefault();root.querySelector(link.getAttribute('href')!)?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});}));
  const paintFit = (fit = readFit()) => {
    const r = judge({ overseas: ovsState, stale: !!(fc.cache?.lastError || fc.cache?.state === 'stale'), saleOpen, weverse: plat === 'weverse', verdict: f.verdict as never, debitNg: res?.overseas?.debitNg, guide: g, openNoPhone: windows.some((w) => w.noJpPhone) }, fit);
    root.querySelector('[data-fit-result]')!.innerHTML = `<p>${fitTag(r)}</p>${fitReasons(r)}`;
  };
  paintFit();
  /* 사는 곳을 바꾸면 아래 요금표의 거주 구분도 같이 바꾼다 */
  bindFit(root, (fit) => { paintFit(fit); root.querySelector<HTMLButtonElement>(`[data-side="${fit.live === 'jp' ? 'jp' : 'ovs'}"]`)?.click(); });
  const paint = () => {
    const list = courses(side);
    if (sel >= list.length) sel = 0;
    const o = list[sel];
    const plans=g?.[side];const current=plans?.[sel];
    root.querySelector('#pdpCourses')!.innerHTML = list.map((x, i) => `<button type="button" role="radio" class="pdp-course" data-i="${i}" tabindex="${i === sel ? 0 : -1}" aria-checked="${i === sel}"><span><b>${esc(x.label)}</b>${x.sub ? `<em>${esc(x.sub)}</em>` : ''}</span><strong>${esc(plans?.[i]?.price || (x.free ? L.free : amtText(x.amt)))}${x.amt && !x.free ? `<small>${esc(x.per === 'y' ? L.perYear : L.perMonth)}</small>` : ''}</strong></button>`).join('');
    root.querySelector('#pdpPrice')!.textContent = current?'':o ? (o.free ? L.free : amtText(o.amt)) : L.seePage;
    if(g&&current&&plans){
      root.querySelector('#meReceipt')!.innerHTML=receipt(g,current,side);
      root.querySelector('#meSteps')!.innerHTML=guideBody(g,side,current)+ticketNotes(g)+provenance(g);
      root.querySelector('#meAll')!.innerHTML=plans.map(x=>`<article><h3>${esc(x.title[+ja])} · ${esc(x.price)}</h3>${receipt(g,x,side)}</article>`).join('');
      root.querySelector('#meRegion')!.textContent=side==='ovs'?(ja?'登録画面で居住国を選択できる場合のみ。':'등록 화면에서 거주국을 선택할 수 있어야 합니다. ')+(sideNoRefund(artistId)?(ja?'居住区分を間違えて入会すると退会しないと変更できず、返金もされません。':'거주 구분을 잘못 골라 가입하면 탈퇴해야 바꿀 수 있고 환불되지 않습니다.'):(ja?'居住区分は決済前に必ずご確認ください。':'거주 구분은 결제 전에 꼭 다시 확인하세요.')):g&&!g.ovs&&g.overseas==='yes'?(ja?'確認した公式案内に、居住地別の会費は記載されていませんでした。海外からの入会条件は下の公式記載と、各公演の先行条件をご確認ください。':'확인한 공식 안내에는 거주지별 회비가 따로 적혀 있지 않았습니다. 해외 가입 조건은 아래 공식 안내를, 선행 조건은 공연별 공지를 확인하세요.'):(ja?'日本向けの案内です。本人名義で登録し、チケットの条件は各公演で確認してください。':'일본 거주 기준 안내입니다. 본인 명의로 등록하고 선행 조건은 공연별로 확인하세요.');
    }
    root.querySelector('#pdpPer')!.textContent = o?.amt && !o.free ? (o.per === 'y' ? L.perYear : L.perMonth) : '';
    const krw = o?.amt && o.amt.cur === 'JPY' && !o.free ? approx(o.amt.v, fx) : '';
    root.querySelector('#pdpKrw')!.textContent = krw && fx?.date ? krw+' · '+fx.date : krw;
    root.querySelector('#pdpSpec')!.innerHTML = g?'':specs()||'';
    if(!g){const fe=f.fees;const bill=o?.per==='y'&&o.amt?.cur==='JPY'&&!res&&!o.free&&fe?.joinFee?money(o.amt.v+fe.joinFee+(fe.handlingFee||0),'JPY'):'';
      root.querySelector('#meReceipt')!.innerHTML=`<div class="me-summary">${bill?esc((ja?'初年度の判明分 ':'첫해 확인된 비용 ')+bill+' · '):''}${esc(ja?'公式の「会費」「支払方法」で手数料・自動継続を確認。':'공식 사이트의 会費(회비)와 支払方法(결제 방법)에서 수수료·자동 갱신을 확인하세요.')}</div>`;
    }
    /* Weverse 는 멤버십 상품 화면으로 바로 */
    const base = plat === 'weverse' && /shop\.weverse\.io\/.*\/sales\//.test(f.url || '') ? f.url : fc.entry || fc.home;
    const url = g?g.entry:withUtm(base,'fanclub_join');
    const label=ja?'公式サイト':'공식 사이트';
    root.querySelector('#meHost')!.textContent=safeExternal(url)?new URL(safeExternal(url)).hostname:'';
    for (const id of ['#pdpJoin', '#pdpJoin2']) {
      const a = root.querySelector<HTMLAnchorElement>(id)!;
      const href = safeExternal(url);
      if (href) a.href = href; else a.removeAttribute('href');
      a.setAttribute('aria-disabled', String(!href));
      a.innerHTML = `${esc(label)}${icon('i-ext', 'ic xs')}`;
    }
    root.querySelectorAll<HTMLButtonElement>('.pdp-course').forEach((b) => b.addEventListener('click', () => { sel = Number(b.dataset.i); paint(); root.querySelector<HTMLButtonElement>('.pdp-course[aria-checked="true"]')?.focus(); }));
  };
  paint();
  root.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((b) => b.addEventListener('click', () => {
    side = b.dataset.side as 'ovs' | 'jp';
    sel = g ? mainIndex(g[side] || g.jp) : 0;
    root.querySelectorAll<HTMLButtonElement>('[data-side]').forEach((x) => { x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === b ? 0 : -1; });
    paint();
  }));
  root.querySelectorAll<HTMLElement>('[role="radiogroup"]').forEach(group => group.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const radios = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const index = radios.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || !radios.length) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? radios.length - 1 : (index + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1) + radios.length) % radios.length;
    radios[next].click(); group.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }));
  /* 탭: 스크롤 위치에 맞춰 표시 */
  const tabs = Array.from(root.querySelectorAll<HTMLAnchorElement>('#pdpTabs a'));
  tabs.forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); root.querySelector(a.getAttribute('href')!)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); }));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) tabs.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#${en.target.id}`)); }), { rootMargin: '-45% 0px -50% 0px' });
    const sections = Array.from(root.querySelectorAll('.pdp-sec'));
    sections.forEach((s) => io.observe(s));
    let mounted = sections.some((s) => s.isConnected);
    const cleanup = new MutationObserver(() => {
      if (sections.some((s) => s.isConnected)) mounted = true;
      else if (mounted || !alive()) { io.disconnect(); cleanup.disconnect(); }
    });
    cleanup.observe(document.body, { childList: true, subtree: true });
  }
  void bindSocial(root);

  /* 문의: 팬클럽 가입 게시판에서 이 팬클럽 이름이 들어간 글 */
  api(`/api/community/b/fanclub?${new URLSearchParams({ page: '1', q: club, field: 'all' })}`).then((r: { items: { no: number; title: string; nick: string; anon: boolean; tag: string | null; at: string; cmt: number; up: number }[] }) => {
    if (!alive()) return;
    const box = root.querySelector('#pdpQnaList');
    if (!box) return;
    const rows = (r.items || []).slice(0, 5);
    box.innerHTML = rows.length ? `<ul class="qna-list">${rows.map((x) => `<li><a href="#/community/fanclub/${x.no}">${avatar(x.nick, x.anon, 32)}<span><b>${esc(x.title)}</b><small>${esc(x.nick)} · ${x.cmt ? `${ct('post.cmt')} ${x.cmt}` : ''}</small></span></a></li>`).join('')}</ul>` : `<p class="side-empty">${esc(L.qnaEmpty)}</p>`;
  }).catch(() => { if (alive()) { const box = root.querySelector('#pdpQnaList'); if (box) box.innerHTML = `<p class="side-empty">${esc(t('err.generic'))}</p>`; } });
}
