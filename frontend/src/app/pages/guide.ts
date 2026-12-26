/* 예매 가이드 — 예매처 공식 도움말·상품 페이지에서 확인한 것만 적는다. 문단마다 출처 링크.
 *  일본 공연: e+ 이용 가이드·FAQ, e+ 해외 FAQ(ib.eplus.jp), e+ 스마치케 안내, 티켓피아 전화번호 인증 도움말
 *  한국 공연: NOL·멜론티켓 상품 페이지의 외국인 예매 연결, 멜론티켓 수령 안내 */
import { state } from '../state';
import { t, getLocale } from '../i18n';
import { esc, icon } from '../ui';
import { api } from '../../api';
import { platformOf, guideSteps, stepsHtml, PLATFORM_NAME, CHECKED } from '../fcguide';
import type { PlatformId, GuideFacts } from '../fcguide';
import { PLATFORM_KNOW, prepCards, prepHtml, platformNotesHtml, KNOW_CHECKED } from '../fcknow';
import type { PlatKey } from '../fcknow';
import { safeExternal } from './_safety';

import { guideDocs } from '../guide-data';
import type { Tab } from '../guide-data';
export { guideDocs };
export type { Tab };
const KO = guideDocs(false), JA = guideDocs(true);

/* 도움말 문서 형태: 왼쪽 목차, 오른쪽 본문. 팬클럽 가입은 플랫폼별 실제 화면 캡처 가이드 */
const PLATS: PlatformId[] = ['plusmember', 'weverse', 'familyclub'];
interface FcRowLite { artistId: string; artist: string; artistLatin?: string | null; found: boolean; name?: string | null; entry?: string; home?: string; platform?: string | null; overseas?: string; languages?: string[]; payments?: string[]; fees?: GuideFacts['fees']; residence?: GuideFacts['residence']; overseasJoin?: string | null }

export async function renderGuide(root: HTMLElement, sub?: string, sub2?: string, alive: () => boolean = () => true) {
  const ja = getLocale() === 'ja';
  const order: Tab[] = state.edition === 'jp' ? ['kr', 'fc', 'jp'] : ['jp', 'fc', 'kr'];
  const plat = sub === 'fc' && PLATS.includes(sub2 as PlatformId) ? (sub2 as PlatformId) : null;
  const tab: Tab = sub === 'jp' || sub === 'kr' || sub === 'fc' ? sub : order[0];
  const D = ja ? JA : KO;
  const toc = `<nav class="doc-toc" aria-label="${t('nav.guide')}">
    <p class="doc-toc-h">${t('nav.guide')}</p>
    <ul>${order.map((k) => `<li><a href="#/guide/${k}" class="${k === tab && !plat ? 'on' : ''}"${k === tab && !plat ? ' aria-current="page"' : ''}>${esc(D[k].title)}</a></li>`).join('')}</ul>
    <p class="doc-toc-h">${ja ? 'ファンクラブ入会' : '팬클럽 가입 방법'}</p>
    <ul>${PLATS.map((p) => `<li><a href="#/guide/fc/${p}" class="${p === plat ? 'on' : ''}"${p === plat ? ' aria-current="page"' : ''}>${esc(PLATFORM_NAME[p])}</a></li>`).join('')}</ul>
  </nav>`;
  if (plat) {
    root.innerHTML = `<div class="doc reading-page">${toc}<article class="doc-body"><h1>${esc(PLATFORM_NAME[plat])}</h1><div id="docPlat" aria-busy="true"><div class="sk sk-block" aria-hidden="true"></div></div></article></div>`;
    const [list, fx] = await Promise.all([
      api(`/api/live/fanclub-list?edition=${state.edition === 'jp' ? 'jp' : state.edition}`).catch(() => ({ items: [] })),
      api('/api/live/fx').catch(() => null),
    ]);
    if (!alive()) return;
    const rows: FcRowLite[] = (list.items || []).filter((x: FcRowLite) => x.found && platformOf({ platform: x.platform, entry: x.entry, home: x.home }) === plat);
    /* 플랫폼 공통 흐름: 특정 팬클럽 값 없이. 금액·결제 수단은 팬클럽 상세에서 그 팬클럽 값으로 보여 준다 */
    const facts: GuideFacts = { name: null, platform: PLATFORM_NAME[plat], overseas: plat === 'familyclub' ? 'no' : 'yes', languages: ['한국어'], payments: [], fees: null, residence: null, overseasJoin: null };
    const club = ja ? 'ファンクラブ' : '팬클럽';
    const intro = plat === 'plusmember'
      ? (ja ? 'Fanplusが運営する会員システム。入会ページのURLが /feature/entry で終わるファンクラブの多くがこれです。' : 'Fanplus가 운영하는 일본 팬클럽 회원 시스템입니다. 가입 페이지 주소가 /feature/entry로 끝나는 팬클럽 대부분이 여기에 속합니다. 아래 순서는 모든 PLUS MEMBER 팬클럽에 공통인 흐름입니다. 팬클럽마다 다른 요금·해외 가입 여부·결제 수단은 각 팬클럽 상세 페이지에 그 팬클럽 안내 원문과 함께 있습니다.')
      : plat === 'familyclub'
        ? (ja ? 'STARTO ENTERTAINMENT所属アーティストのファンクラブ。' : 'STARTO ENTERTAINMENT 소속 아티스트(SixTONES, Snow Man 등)의 팬클럽입니다.')
        : (ja ? 'HYBE系などK-POPアーティストの公式メンバーシップ。' : 'K-POP 아티스트 공식 멤버십이 판매되는 Weverse Shop 기준입니다.');
    root.querySelector('#docPlat')!.innerHTML = `<p class="doc-lead">${esc(intro)}</p>
      ${rows.length ? `<p class="doc-who"><b>${ja ? 'このシステムのファンクラブ' : '이 시스템을 쓰는 팬클럽'}</b> ${rows.map((x) => `<a href="#/artist/${encodeURIComponent(x.artistId)}?fc=1">${esc(ja && x.artistLatin ? x.artistLatin : x.artist)}${x.name ? ` <small>${esc(x.name)}</small>` : ''}</a>`).join('')}</p>` : ''}
      ${stepsHtml(guideSteps(plat, facts, club, fx, { isExample: true, shared: true }))}
      ${platformNotesHtml((plat === 'plusmember' ? 'PLUS MEMBER' : plat === 'familyclub' ? 'FAMILY CLUB' : 'Weverse') as PlatKey)}
      <p class="src-note">${ja ? '確認日' : '확인한 날'} ${CHECKED.replace(/-/g, '.')}</p>`;
    root.querySelector('#docPlat')?.removeAttribute('aria-busy');
    return;
  }
  const doc = D[tab];
  root.innerHTML = `<div class="doc reading-page">${toc}<article class="doc-body">
    <h1>${esc(doc.title)}</h1>
    <p class="doc-lead">${esc(doc.lead)}</p>
    ${doc.blocks.map((b, i) => `<section class="doc-sec" id="g-${i}" tabindex="-1">
      <h2 data-content-original>${esc(b.h)}</h2>
      <ul class="doc-list" data-content-original>${b.items.map((x) => `<li>${b.terms ? `<b>${esc(x.slice(0, x.indexOf(':')))}</b>${esc(x.slice(x.indexOf(':')))}` : esc(x)}</li>`).join('')}</ul>
      ${b.go ? `<p class="doc-go">${b.go.map(([l, h]) => `<a class="btn btn-line" href="${esc(h)}">${esc(l)}</a>`).join('')}</p>` : ''}
      ${b.src.length ? `<p class="doc-src">${t('guide.src')} ${b.src.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}${icon('i-ext', 'ic xs')}</a>`).join('')}</p>` : ''}
    </section>`).join('')}
    ${tab === 'fc' ? `<section class="doc-sec"><h2>${ja ? 'システム別の海外入会' : '팬클럽 시스템별 해외 가입'}</h2>
      <div class="reading-table" tabindex="0" role="region" aria-label="${ja ? 'システム別の海外入会' : '팬클럽 시스템별 해외 가입'}"><table class="pdp-table"><thead><tr><th scope="col">${ja ? 'システム' : '시스템'}</th><th scope="col">${ja ? '海外入会' : '한국에서 가입'}</th><th scope="col">${ja ? '内容' : '내용'}</th></tr></thead><tbody>
      ${(Object.keys(PLATFORM_KNOW) as PlatKey[]).filter((k) => PLATFORM_KNOW[k]?.overseas).map((k) => { const o = PLATFORM_KNOW[k]!.overseas!; return `<tr><th scope="row">${esc(k)}</th><td>${o.v === 'yes' ? (ja ? '可' : '가능') : o.v === 'no' ? (ja ? '不可' : '불가') : (ja ? 'クラブごと' : '팬클럽마다 다름')}</td><td>${esc(ja ? o.ja : o.ko)} <a href="${esc(safeExternal(o.src.url))}" target="_blank" rel="noopener">${esc(ja ? o.src.ja : o.src.ko)}${icon('i-ext', 'ic xs')}</a></td></tr>`; }).join('')}
      </tbody></table></div>
      <ul class="doc-list">${PLATS.map((p) => `<li><a href="#/guide/fc/${p}">${esc(PLATFORM_NAME[p])} ${ja ? '入会の流れ' : '가입 순서'}</a></li>`).join('')}</ul></section>
      ${ja ? '' : `<section class="doc-sec" id="g-prep" tabindex="-1"><h2>한국에서 가입 전 준비</h2><p class="doc-lead">카드사·행정안전부·예매처 공식 안내로 정리했습니다(${KNOW_CHECKED.replace(/-/g, '.')} 확인).</p>${prepHtml(prepCards(null, null))}</section>`}` : ''}
  </article></div>`;
  jumpTo(root);
}
/* 검색에서 넘어오면 답이 있는 문단으로 바로 옮긴다(?at=) */
function jumpTo(root: HTMLElement) {
  const at = new URLSearchParams(location.hash.split('?')[1] || '').get('at') || '';
  if (!/^(\d{1,2}|prep(-\d)?)$/.test(at)) return;
  const el = root.querySelector<HTMLElement>(`#g-${at.startsWith('prep') ? 'prep' : at}`);
  if (!el) return;
  const n = at.split('-')[1];
  if (n) el.querySelectorAll<HTMLDetailsElement>('details').forEach((d, i) => { d.open = i === Number(n); });
  requestAnimationFrame(() => { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); });
}
