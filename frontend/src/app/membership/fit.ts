/* 내 조건으로 가입할 수 있는지 — 공식 문구에서 읽은 값만으로 판정한다.
 *  · ok    공식 안내가 해외 거주자 가입을 받는다고 적었고, 내 조건과 부딪히는 문구가 없다
 *  · check 적혀 있지 않거나(미확인) 조건부다. 무엇을 확인해야 하는지 함께 알려 준다
 *  · no    공식 안내가 내 조건을 받지 않는다고 적었다
 * 카드 승인, 티켓 선행 신청 자격, 배송은 가입 가능 여부와 별개다. 판정에 섞지 않고 따로 적는다. */
import { state } from '../state';
import { getLocale } from '../i18n';
import { esc } from '../ui';
import type { Guide } from './guides';

export interface Fit { live: 'kr' | 'jp'; phone: boolean; pay: 'credit' | 'debit' }
export type FitLevel = 'ok' | 'check' | 'no';
export interface FitInput {
  overseas: 'yes' | 'no' | 'limited' | 'unknown' | string;
  stale?: boolean; saleOpen?: boolean | null; weverse?: boolean;
  verdict?: { overseasCard?: boolean | null; debitNg?: boolean | null; phoneJp?: boolean | null; shipOverseasNo?: boolean | null } | null;
  debitNg?: boolean; guide?: Guide;
  /* 지금 받는 접수 중 일본 번호가 필요 없다고 적힌 것이 있는지 */
  openNoPhone?: boolean;
}
export interface FitResult { level: FitLevel; label: string; reasons: { tone: 'ok' | 'warn' | 'ng' | 'info'; text: string }[] }

const KEY = 'lilac.fit.v1';
const l = (ko: string, ja: string) => (getLocale() === 'ja' ? ja : ko);

export function defaultFit(): Fit { return { live: state.edition === 'jp' ? 'jp' : 'kr', phone: state.edition === 'jp', pay: 'credit' }; }
export function readFit(): Fit {
  const d = defaultFit();
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!v || typeof v !== 'object') return d;
    return { live: v.live === 'jp' || v.live === 'kr' ? v.live : d.live, phone: typeof v.phone === 'boolean' ? v.phone : d.phone, pay: v.pay === 'debit' ? 'debit' : 'credit' };
  } catch { return d; }
}
export function saveFit(f: Fit) { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* 저장하지 못해도 이 화면에서는 쓴다 */ } }

const debitText = (g?: Guide) => !!g && [...(g.ovs || []), ...g.jp].some((p) => /체크[^.]*(불가|보장)/.test(p.pay[0]));
/** 가이드(사람이 확인)와 자동 수집이 다르면 가이드를 따른다 */
export function overseasOf(x: FitInput): 'yes' | 'no' | 'limited' | 'unknown' {
  const g = x.guide;
  if (g?.ovs) return 'yes';
  if (g?.overseas === 'yes' || g?.overseas === 'no') return g.overseas;
  if (g?.level) return 'unknown';
  if (x.stale) return 'unknown';
  return x.overseas === 'yes' || x.overseas === 'no' || x.overseas === 'limited' ? x.overseas : 'unknown';
}

export function judge(x: FitInput, fit: Fit): FitResult {
  const reasons: FitResult['reasons'] = [];
  let level = 'ok' as FitLevel;
  const down = (to: FitLevel) => { if (level !== 'no') level = to; };
  const label = (): string => level === 'ok' ? l('가입 가능', '入会可') : level === 'no' ? (x.saleOpen === false ? l('모집 마감', '受付終了') : l('가입 불가', '入会不可')) : l('확인 필요', '要確認');
  if (x.saleOpen === false) { down('no'); reasons.push({ tone: 'ng', text: l('지금은 새 회원을 받는 기간이 아닙니다.', '現在は新規入会の受付期間外です。') }); }
  if (fit.live === 'kr') {
    const o = overseasOf(x);
    if (o === 'yes') reasons.push({ tone: 'ok', text: l('해외 거주자도 가입할 수 있다고 공식 안내에 적혀 있습니다.', '海外在住でも入会できると公式案内に記載があります。') });
    else if (o === 'no') { down('no'); reasons.push({ tone: 'ng', text: l('일본 거주자만 가입할 수 있다고 안내합니다.', '日本在住者のみと案内されています。') }); }
    else if (o === 'limited') { down('check'); reasons.push({ tone: 'warn', text: l('해외에서의 이용은 보장하지 않는다고 적혀 있습니다. 가입 전에 공식 문의처에 물어보세요.', '海外での利用は保証外と記載されています。入会前に公式窓口へご確認ください。') }); }
    else { down('check'); reasons.push({ tone: 'warn', text: x.stale ? l('가입 조건을 확인한 지 하루가 넘었습니다. 공식 가입 화면에서 다시 확인하세요.', '入会条件の確認から1日以上経っています。公式画面で再確認してください。') : x.weverse ? l('Weverse 계정으로 가입합니다. 결제 전에 판매 지역에 한국이 포함되는지 확인하세요.', 'Weverseアカウントで入会します。決済前に販売対象の地域をご確認ください。') : l('해외 거주자가 가입할 수 있는지 공식 안내에 적혀 있지 않습니다. 가입 화면에서 주소 국가를 한국으로 고를 수 있는지 먼저 보세요.', '海外在住者の入会可否は公式案内に記載がありません。登録画面で居住国を選べるか先にご確認ください。') }); }
    if (!fit.phone && x.verdict?.phoneJp) reasons.push(x.openNoPhone
      ? { tone: 'info', text: l('티켓 신청에 일본 전화번호가 필요한 접수가 있습니다. 지금 받는 접수 중 해외 거주자용은 번호가 필요 없다고 적혀 있습니다.', '日本の電話番号が必要な受付があります。現在受付中の海外在住者向けは番号不要と記載されています。') }
      : { tone: 'warn', text: l('티켓 신청이나 앱 인증에 일본 전화번호가 필요하다고 적혀 있습니다. 가입하더라도 선행 신청은 못 할 수 있습니다.', 'チケット申込・アプリ認証に日本の電話番号が必要と記載されています。入会できても先行に申し込めない場合があります。') });
  }
  if (fit.live === 'jp' && x.saleOpen !== false && !(x.stale && !x.guide)) reasons.push({ tone: 'info', text: l('일본 거주자를 막는 문구는 없습니다. 모집 기간과 결제수단은 공식 가입 화면에서 확인하세요.', '日本在住者を制限する記載はありません。募集期間と決済方法は公式の入会画面でご確認ください。') });
  if (fit.live === 'jp' && x.stale && !x.guide) { down('check'); reasons.push({ tone: 'warn', text: l('가입 조건을 확인한 지 하루가 넘었습니다. 공식 가입 화면에서 다시 확인하세요.', '入会条件の確認から1日以上経っています。公式画面で再確認してください。') }); }
  if (fit.pay === 'debit' && (x.verdict?.debitNg || x.debitNg || debitText(x.guide))) { down('check'); reasons.push({ tone: 'warn', text: l('체크카드는 쓸 수 없거나 결제를 보장하지 않습니다. 신용카드를 준비하세요.', 'デビットカードは利用不可または動作保証外です。クレジットカードをご用意ください。') }); }
  else if (fit.live === 'kr' && level !== 'no') reasons.push({ tone: 'info', text: x.verdict?.overseasCard ? l('해외 발급 카드에 관한 안내가 있습니다. 승인 여부는 카드사에 따라 다릅니다.', '海外発行カードに関する記載があります。承認はカード会社によって異なります。') : l('한국에서 발급한 카드가 승인되는지는 적혀 있지 않습니다. 해외 결제가 켜진 카드를 쓰세요.', '韓国発行カードの承認可否は記載がありません。海外決済が有効なカードをお使いください。') });
  if (fit.live === 'kr' && level !== 'no' && x.verdict?.shipOverseasNo) reasons.push({ tone: 'info', text: l('우편으로 보내는 특전은 일본 주소로만 발송합니다.', '郵送の特典は日本国内のみです。') });
  if (x.guide?.caution) { down('check'); reasons.push({ tone: 'warn', text: x.guide.caution[+(getLocale() === 'ja')] }); }
  return { level, label: label(), reasons };
}

export const fitTag = (r: FitResult) => `<span class="fit-tag is-${r.level}">${esc(r.label)}</span>`;
export const fitText = (f: Fit) => [f.live === 'kr' ? l('한국 거주', '韓国在住') : l('일본 거주', '日本在住'), f.live === 'kr' ? (f.phone ? l('일본 번호 있음', '日本の番号あり') : l('일본 번호 없음', '日本の番号なし')) : '', f.pay === 'debit' ? l('체크카드', 'デビット') : l('신용카드', 'クレジット')].filter(Boolean).join(' · ');

/* 조건은 이 기기에만 저장한다. 서버로 보내지 않는다 */
export function fitForm(f: Fit, open = false) {
  const set = (name: string, legend: string, opts: [string, string, boolean][]) => `<fieldset><legend>${legend}</legend><div>${opts.map(([v, text, on]) => `<label><input type="radio" name="${name}" value="${v}"${on ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>`;
  return `<details class="fit-form" data-fit${open ? ' open' : ''}><summary><span>${l('내 조건', '自分の条件')}</span><b data-fit-text>${esc(fitText(f))}</b><em>${l('바꾸기', '変更')}</em></summary><form>
    ${set('live', l('사는 곳', 'お住まい'), [['kr', l('한국', '韓国'), f.live === 'kr'], ['jp', l('일본', '日本'), f.live === 'jp']])}
    ${set('phone', l('일본 전화번호', '日本の電話番号'), [['0', l('없음', 'なし'), !f.phone], ['1', l('있음', 'あり'), f.phone]])}
    ${set('pay', l('결제할 카드', '決済カード'), [['credit', l('신용카드', 'クレジット'), f.pay === 'credit'], ['debit', l('체크카드', 'デビット'), f.pay === 'debit']])}
    <p>${l('이 기기에만 저장됩니다.', 'この端末にのみ保存されます。')}</p></form></details>`;
}
export function bindFit(root: HTMLElement, onChange: (f: Fit) => void) {
  const form = root.querySelector<HTMLFormElement>('[data-fit] form');
  form?.addEventListener('change', () => {
    const d = new FormData(form);
    const f: Fit = { live: d.get('live') === 'jp' ? 'jp' : 'kr', phone: d.get('phone') === '1', pay: d.get('pay') === 'debit' ? 'debit' : 'credit' };
    saveFit(f);
    root.querySelector('[data-fit-text]')!.textContent = fitText(f);
    onChange(f);
  });
  form?.addEventListener('submit', (e) => e.preventDefault());
}
export const fitReasons = (r: FitResult) => `<ul class="fit-why">${r.reasons.map((x) => `<li class="is-${x.tone}">${esc(x.text)}</li>`).join('')}</ul>`;
