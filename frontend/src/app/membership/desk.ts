import { esc, icon, photoSrc, photoFallback, PHOTO_ERROR } from '../ui';
import { safeExternal } from '../pages/_safety';
import { getLocale } from '../i18n';
import { guide, reviewDate, mainPlan, isJoinFee } from './guides';
import type { Guide, Plan, Side, Text } from './guides';
import { bill } from './bill';
const l = (ko: string, ja: string) => (getLocale() === 'ja' ? ja : ko);
const tr = (pair: Text) => l(...pair);
export const stamp = (g?: Guide) => (g?.checked || reviewDate).replaceAll('-', '.');
export function outdated(g?: Guide) {
  return Date.now() - Date.parse((g?.checked || reviewDate) + 'T00:00:00+09:00') > 7 * 86400000;
}
export function region(g: Guide): Side {
  return g.ovs && getLocale() !== 'ja' ? 'ovs' : 'jp';
}
const tax = (o: Plan) => (o.tax === 'unknown' ? l('세금 포함 여부 미확인', '税込・税別は未確認') : o.tax === 'ex' || (!o.tax && o.price.startsWith('US')) ? l('세금 별도', '税別') : l('세금 포함', '税込'));
const host = (u?: string | null) => { try { return new URL(u || '').hostname.replace(/^www\./, ''); } catch { return ''; } };
/* 조사분(more.json)에 붙는 근거: 확인 방식 · 해외 거주 · 확인하지 못한 항목 · 공식 출처 */
export function provenance(g: Guide) {
  if (!g.level) return '';
  const how = g.level === 'full' ? l('공식 페이지를 직접 열어 확인한 내용입니다.', '公式ページを直接開いて確認した内容です。') : l('공식 페이지의 검색 발췌로 확인한 내용입니다. 금액과 조건은 공식 화면에서 한 번 더 확인하세요.', '公式ページの検索抜粋で確認した内容です。金額と条件は公式画面でもう一度ご確認ください。');
  const unk = (g.unknown || []).length ? `<p class="me-unknown"><b>${l('공식 근거를 찾지 못한 항목', '公式の根拠が見つからなかった項目')}</b>${(g.unknown || []).map((x) => `<span>${tr(x)}</span>`).join('')}</p>` : '';
  /* 같은 사이트의 다른 문서(입회 안내·FAQ·규약)도 각각 보여 준다 */
  const src = sourceLinks(g.sources || []);
  return `<div class="me-prov">${g.ovsNote ? `<p class="me-ovs" data-ovs="${esc(g.overseas || 'unknown')}">${tr(g.ovsNote)}</p>` : ''}<p class="me-how">${stamp(g)} · ${how}</p>${unk}${src ? `<p class="me-srcs"><b>${l('공식 출처', '公式の出典')}</b>${src}</p>` : ''}</div>`;
}
const REPORT = { match: ['공식 안내와 일치', '公式案内と一致'], part: ['일부만 공식 확인', '一部のみ公式で確認'], open: ['공식 확인 안 됨', '公式未確認'] } as const;
/* 티켓 신청 조건(공식)과 이용자 제보를 나눠 보여 준다 */
export function ticketNotes(g: Guide) {
  const t = g.tickets, r = g.reports || [];
  return (t ? `<section class="me-tk"><h3>${l('해외 거주자 티켓 신청', '海外在住者のチケット申込')}</h3><ul>${t.items.map((x) => `<li>${tr(x)}</li>`).join('')}</ul><p class="me-srcs"><b>${t.checked.replaceAll('-', '.')} ${l('공식 페이지에서 확인', '公式ページで確認')}</b>${sourceLinks(t.sources)}</p></section>` : '')
    + (r.length ? `<section class="me-tk me-rep"><h3>${l('이용자 제보', '利用者からの情報')}</h3><ul>${r.map((x) => `<li><b>${l(REPORT[x.state][0], REPORT[x.state][1])}</b>${tr(x.text)}<small>${x.at.replaceAll('-', '.')} · ${out(x.url, l('디시인사이드 댓글', 'DCInsideのコメント'))}</small></li>`).join('')}</ul></section>` : '');
}
export function sourceLinks(list: string[]) {
  const seen = new Set<string>();
  return list.filter((u) => { const k = u.split('#')[0]; if (!host(u) || !/^https:/.test(u) || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6).map((u) => out(u, sourceLabel(u))).join('');
}
function sourceLabel(u: string) {
  try { const x = new URL(u); let p = decodeURIComponent(x.pathname).replace(/\/$/, ''); if (p.length > 26) p = '/…' + p.slice(-22); return x.hostname.replace(/^www\./, '') + p; } catch { return host(u); }
}
function out(url: string, label: string, cls = '') {
  const href = safeExternal(url);
  return href
    ? `<a class="${cls}" target="_blank" rel="noopener noreferrer" href="${esc(href)}">${esc(label)}${icon('i-ext', 'ic xs')}</a>`
    : '';
}
export function picture(url?: string | null, w = 960) {
  const src = photoSrc(url, w);
  return src
    ? `<img src="${esc(src)}"${photoFallback(url, src)} alt="" decoding="async" referrerpolicy="no-referrer" onerror="${PHOTO_ERROR}">`
    : '';
}
export function cover(id: string, name: string, club: string, photo?: string | null, compact = false) {
  const g = guide(id);
  const poster = picture(g?.photo || photo);
  const t = compact ? 'b' : 'h1';
  return `<div class="me-art" data-band="${esc(id)}" translate="no">${poster}<div class="me-by"><span>${esc(name)}</span><${t} data-content-original>${esc(club)}</${t}></div></div>`;
}
type Row = {
  artistId: string;
  photo: string | null;
  entry?: string;
  found: boolean;
  saleOpen?: boolean | null;
};
/* 해외 가입을 공식으로 받는데 거주지별 회비를 찾지 못한 팀은 「일본 거주자」 값으로 읽히면 안 된다. 요금이 같다고 단정하지도 않는다 */
export function areaLabel(g: Guide, side: Side) {
  if (side === 'ovs') return l('일본 외 거주자', '日本国外在住');
  return !g.ovs && g.overseas === 'yes' ? l('공식 표기 회비', '公式記載の会費') : l('일본 거주자', '日本在住');
}
/* 거주 구분을 잘못 골라 가입하면 탈퇴해야 하고 환불되지 않는다고 입회 안내에 적은 팀(2026-12-23 원문 확인). 적혀 있지 않은 팀에는 쓰지 않는다 */
const NO_REFUND_SIDE = new Set(['back-number', '프로미스나인', 'mrs-green-apple', 'official髭男dism', 'vaundy']);
export const sideNoRefund = (id: string) => NO_REFUND_SIDE.has(id);
export function matchGuide(x: Row) {
  const g = guide(x.artistId);
  /* 직접 검토한 팀은 주소가 같을 때만, 조사분은 같은 공식 사이트이거나 확인해 적어 둔 등록 주소(register) 아래일 때 쓴다 */
  const known = () => host(x.entry) === host(g!.entry) || (!!g!.register && (x.entry || '').startsWith(g!.register));
  return x.found && x.saleOpen !== false && g && (x.entry === g.entry || (!!g.level && known())) ? g : undefined;
}
export function shelf(rows: Row[]) {
  const items = rows
    .filter((x) => matchGuide(x))
    .sort((a, b) => Number(!guide(a.artistId)?.photo) - Number(!guide(b.artistId)?.photo));
  if (!items.length) return '';
  return `<section class="me-shelf" aria-label="${l('가입 가이드', '入会ガイド')}">${items
    .slice(0, 2)
    .map((x) => {
      const g = guide(x.artistId)!,
        side = region(g),
        o = mainPlan(g[side]!);
      return `<a class="me-feature" data-band="${esc(x.artistId)}" href="#/fanclub/${encodeURIComponent(x.artistId)}">${cover(x.artistId, g.name, g.club, x.photo, true)}<div class="me-stub"><span>${outdated(g) ? l('지난 자료 · ', '前回確認分・') : ''}${areaLabel(g, side)} · ${tr(o.title)}<strong>${o.price} <small>${tax(o)}</small></strong></span><b>${l('가입 방법', '入会方法')}${icon('i-go')}</b></div></a>`;
    })
    .join('')}</section>`;
}
export function amount(g: Guide) {
  const o = mainPlan(g[region(g)]!);
  return `<b>${o.price}</b><span>${tr(o.title)} · ${tax(o)}</span>`;
}
export function joinUrl(g: Guide, side: Side, existing = false) {
  if (!g.plus) return g.entry;
  const held = existing && g.plus !== 'mga';
  return `https://secure.plusmember.jp/${g.plus}/1/regist/entry/fc_emtg_${held ? 'login' : 'regist'}?${side === 'ovs' ? 'fc_foreign_reg=1' + (g.plus === 'mga' ? '' : '&lang=ja') : 'lang=ja'}`;
}
export function guideBody(g: Guide, side: Side, o: Plan) {
  const overseas = side === 'ovs';
  const idChoice = g.plus && g.plus !== 'mga';
  const area = overseas
    ? '日本以外にお住まいの方'
    : g.plus === 'produce101s2'
      ? '日本国内にお住まいの方'
      : '日本にお住まいの方';
  const steps =
    g.steps ||
    ([
      [
        `공식 입회 안내에서 「${area}」(${overseas ? '일본 외 거주' : '일본 거주'})를 선택하세요.`,
        `入会案内で「${area}」を選択。`,
      ],
      idChoice
        ? [
            'Plus member ID가 있으면 「お持ちの方」, 처음이면 「お持ちでない方」를 선택하고 이메일을 확인하세요.',
            'Plus member IDの有無で「お持ちの方」「お持ちでない方」を選択し、メールを確認。',
          ]
        : [
            '「新規入会はこちら」를 열고 본인 이메일을 사용하세요. 기존 회원이라면 먼저 로그인 상태를 확인하세요.',
            '「新規入会はこちら」へ。本人のメールを使用。既存会員は先にログイン状況を確認。',
          ],
      overseas
        ? [
            '등록 국가 목록에 실제 거주국이 있는지 확인하세요. 영문명과 주소는 본인 정보로 입력하고, 국가를 선택할 수 없으면 중단하세요.',
            '実際の居住国を選べるか確認。本人の氏名と住所を登録し、居住国を選べない場合は手続きを中止。',
          ]
        : [
            '회원 정보에 본인 명의와 실제 일본 거주지 주소를 입력하세요.',
            '会員情報に本人名義と実際の日本の住所を登録。',
          ],
      [
        `「${o.title[1]}」에 해당하는 코스와 배송 여부를 확인하세요. 결제 후 공식 마이페이지에서 회원 상태와 만료일을 확인하세요.`,
        `「${o.title[1]}」に該当するコースと発送の有無を確認。決済後はマイページで会員状態と期限を確認。`,
      ],
    ] as Text[]);
  return `<p class="me-intro">${tr(g.intro)}</p><p class="me-choice">${areaLabel(g, side)} · ${tr(o.title)} · ${o.price} (${tax(o)})</p><ol class="me-path">${steps.map((x, i) => `<li><span>0${i + 1}</span><div>${tr(x)}${i === 0 ? out(g.entry, l('공식 입회 안내', '公式の入会案内')) : ''}${i === 1 && g.plus === 'mga' ? out(joinUrl(g, side), overseas ? l('일본 외 거주자 · 신규 입회', '日本国外・新規入会') : l('일본 거주자 · 신규 입회', '日本国内・新規入会')) : ''}${i === 1 && idChoice ? `<div>${out(joinUrl(g, side), l('ID 없음 · 신규', 'IDなし・新規'))}${out(joinUrl(g, side, true), l('ID 있음 · 로그인', 'IDあり・ログイン'))}</div>` : ''}</div></li>`).join('')}</ol>`;
}
/* 공식 문구에 「A + B」로 적힌 금액을 줄로 나눠 보여 준다. 합계가 공식에 없으면 더한 값임을 밝힌다 */
function billHtml(o: Plan, plans: Plan[] = []) {
  const join = plans.find(isJoinFee);
  /* 입회금이 별도 줄로 적힌 팀: 연 단위 회비를 고르면 「입회금 + 회비」로 첫 결제를 보여 준다 */
  const b = bill(o.price, [tr(o.note), tr(o.title)]) || (join && join !== o && !o.monthly && !isJoinFee(o) ? bill(`${tr(join.title).replace(/[（(].*$/, '')} ${join.price} + ${tr(o.title).replace(/[（(].*$/, '')} ${o.price}`, []) : null);
  if (!b) return '';
  return `<div class="me-bill"><b>${l('첫 결제 내역', '初回のお支払い内訳')}</b><ul>${b.lines.map((x) => `<li><span>${esc(x.label)}</span><em>${esc(x.amount)}</em></li>`).join('')}<li class="sum"><span>${b.stated ? l('합계', '合計') : l('합계 (더한 값)', '合計（計算値）')}</span><em>${esc(b.total)}</em></li></ul>${b.stated ? '' : `<small>${l('공식 페이지에는 항목별 금액만 적혀 있어 Lilac이 더했습니다. 결제 화면의 금액을 확인하세요.', '公式ページには項目ごとの金額のみ記載されているため、Lilacが合算しました。決済画面の金額をご確認ください。')}</small>`}</div>`;
}
/* 내역으로 옮긴 「A + B」 문장은 설명에서 한 번 더 읽히지 않게 뺀다 */
function rest(o: Plan) {
  const note = tr(o.note), b = bill(o.price, [note, tr(o.title)]);
  if (!b) return note;
  const m = note.match(/^[^。]*?[+＋][^。]*?(?:\.(?=\s|$)|。)\s*/);
  return m && b.lines.every((x) => m[0].replace(/\s+/g, '').includes(x.amount)) ? note.slice(m[0].length) : note;
}
export function receipt(g: Guide, o: Plan, side: Side) {
  const entry = g.entry;
  const area = areaLabel(g, side);
  return `<div class="me-price-detail${o.conflict ? ' me-conflict' : ''}"><p>${outdated(g) ? l('이전 확인 금액 · 공식 사이트에서 재확인', '前回の金額・公式で要確認') + ' · ' : ''}${area} · ${tax(o)}${o.conflict ? ' · ' + l('공식 가격 불일치', '公式記載に相違あり') : ''}</p>${g.caution ? `<p class="me-caution" role="note">${tr(g.caution)}</p>` : ''}${billHtml(o, g[side] || [])}${rest(o) ? `<strong>${rest(o)}</strong>` : ''}<dl><dt>${l('결제', '支払い')}</dt><dd>${tr(o.pay)}</dd><dt>${l('갱신', '継続')}</dt><dd>${tr(o.renew)}</dd></dl><div class="me-sources">${out(entry, l('회비 원문', '入会ページ'))}${g.source ? out(g.source, l('공식 FAQ·결제', '公式FAQ・決済')) : ''}${g.extra ? out(g.extra, l('가입 규정·절차', '規約・手続き')) : ''}<span>${l('자료 확인', '確認日')} ${stamp(g)}</span></div></div>`;
}
