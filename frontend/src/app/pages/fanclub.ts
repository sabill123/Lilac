import {guide,reviewed, mainPlan} from '../membership/guides';
import {shelf,amount,matchGuide,stamp,outdated} from '../membership/desk';
import {directory,findNotice} from '../pilot/common';
import {ticketNow} from '../ui';
import { safeExternal } from './_safety';
/* 팬클럽 — 요금표 · 지금 열린 선행 · 가입부터 신청까지
 * 값은 각 공식 팬클럽 가입 페이지에서 읽은 것만. 못 읽은 칸은 비우지 않고 "가입 페이지 기준"으로 적는다. */
import { api } from '../../api';
import { state, buyerCurrency } from '../state';
import { t, getLocale } from '../i18n';
import { esc, icon, img, money, fmtDateTime, safeImage, errorState, emptyState, skeletonRows } from '../ui';
import { ticketRow } from '../cards';
import type { Concert } from '../cards';
import { approx } from '../fanclub';
import { platformOf, payKo, clubName, PLATFORM_NAME } from '../fcguide';
import { platKey, PLATFORM_KNOW } from '../fcknow';
import type { PlatformId, Residence } from '../fcguide';

const PLATS: PlatformId[] = ['plusmember', 'weverse', 'familyclub', 'generic'];

interface Fees { annual: number | null; monthly: number | null; joinFee: number | null; handlingFee?: number | null; taxIncluded?: boolean | null; free?: boolean; currency: string; overseasAnnual: number | null; overseasAnnualUsd: number | null }
export interface FanclubCache { state?: string; lastError?: string | null; updatedAt?: string | null }

/* Last successful observation is not a claim that fees or availability are current. */
export function fanclubCacheNotice(cache?: FanclubCache | null, { compact = false } = {}): string {
  if (!cache) return '';
  const ja = getLocale() === 'ja';
  const warning = cache.lastError ? (ja ? '更新に失敗したため、以前に確認した情報を表示しています。入会前に公式ページをご確認ください。' : '갱신에 실패해 이전에 확인한 정보를 표시합니다. 가입 전에 공식 페이지를 확인하세요.')
    : cache.state === 'stale' ? (ja ? '更新間隔を過ぎた情報です。入会前に公式ページをご確認ください。' : '확인 주기가 지난 정보입니다. 가입 전에 공식 페이지를 확인하세요.')
    : cache.state === 'pending' ? (ja ? '公式情報を確認中です。' : '공식 정보를 확인 중입니다.') : '';
  const at = fmtDateTime(cache.updatedAt);
  /* 목록 카드: 같은 경고 문장이 카드마다 반복되면 읽히지 않는다 — 확인 시각만 짧게, 경고는 점과 툴팁·스크린리더 문장으로(목록 위에 한 번 크게 안내) */
  if (compact && at) return `<span class="fresh fresh-c${warning ? ' is-stale' : ''}"${warning ? ` title="${esc(warning)}"` : ''}>${warning ? `<i class="fresh-dot" aria-hidden="true"></i><span class="sr-only">${esc(warning)}</span>` : ''}${esc(`${ja ? '確認' : '확인'} ${at}`)}</span>`;
  const label = [warning, at ? `${ja ? '最終確認' : '마지막 확인'} ${at}` : ''].filter(Boolean).join(' · ');
  return label ? `<span class="fresh${warning ? ' is-stale' : ''}"${warning ? ' role="status"' : ''}>${esc(label)}</span>` : '';
}

interface FcRow {
  cache?: FanclubCache | null; status?: string;
  artistId: string; artist: string; artistKo: string | null; artistLatin?: string | null; photo: string | null; official: string | null; found: boolean;
  name?: string | null; entry?: string; platform?: string | null; fees?: Fees | null; overseas?: string; payments?: string[]; languages?: string[];
  source?: string; image?: string | null; saleOpen?: boolean | null; residence?: Residence | null; overseasJoin?: string | null; open?: { label: string; start?: string|null; end: string | null; url: string; fcOnly?: boolean; overseasOk?: boolean; noJpPhone?: boolean }[];
}


export async function renderFanclubPage(root: HTMLElement, alive: () => boolean) {
  const ed = state.edition;
  root.innerHTML = `
    <section class="page-head me-head"><h1>${getLocale()==='ja'?'ファンクラブ入会ガイド':'팬클럽 가입 가이드'}</h1><a href="#/howto">${getLocale()==='ja'?'体験談・資料':'가입 후기·자료'}${icon('i-chev-r')}</a></section>
    <div id="fcpBody">${skeletonRows(8)}</div>`;
  let failed=false,unavailable=false;
  let list: { items: FcRow[] }, feed: { windows: Concert[] }, fx: { jpyKrw?: number;date?:string } | null;
  try {
    [list, feed, fx] = await Promise.all([
      api(`/api/live/fanclub-list?edition=${ed}`),
      api(`/api/live/fanclubs?edition=${ed}`).catch(() => {failed=true;return { windows: [] };}),
      api('/api/live/fx').catch(() => null),
    ]);
  } catch {
    if (!alive()) return;
    if(!Object.keys(reviewed).length){root.querySelector('#fcpBody')!.innerHTML=errorState(t('err.generic'));return;}
    failed=unavailable=true;feed={windows:[]};fx=null;
    list={items:Object.entries(reviewed).filter(([,g])=>ed==='all'||ed===(g.ovs?'kr':'jp')).map(([artistId,g])=>({artistId,artist:g.name,artistKo:null,photo:g.photo||null,official:g.entry,found:false}))};
  }
  if (!alive()) return;
  const ja = getLocale() === 'ja';
  list.items=list.items.map(x=>{const g=guide(x.artistId);return g&&!x.found&&x.saleOpen!==false?{...x,found:true,entry:g.entry,name:g.club,cache:{state:'stale'}}:x});
  const found = list.items.filter((x) => x.found);
  const missing = list.items.filter((x) => !x.found);
  const windows = feed.windows.filter((w) => !(w as Concert & { isPublic?: boolean }).isPublic);
  const nm = (x: FcRow) => esc(ja && /[가-힣]/.test(x.artist) && x.artistLatin ? x.artistLatin : x.artist);
  const kr = !ja;
  const now = ticketNow();
  const isOpen = (x: FcRow) => !!(now!==null&&!x.cache?.lastError&&x.cache?.state!=='stale'&&(x.open || []).some((w) => w.start && Date.parse(w.start)<=now && w.end && Date.parse(w.end) > now));
  const plat = (x: FcRow) => platformOf({ platform: x.platform, entry: x.entry, home: (x as FcRow & { home?: string }).home });
  const ovsOf = (x: FcRow) => { if (x.cache?.lastError||x.cache?.state==='stale')return 'unknown'; if (plat(x) === 'familyclub') return 'no'; if (x.overseas && x.overseas !== 'unknown') return x.overseas; const k = platKey(x.platform, x.entry || ''); const v = k ? PLATFORM_KNOW[k]?.overseas?.v : null; return v === 'yes' || v === 'no' ? v : 'unknown'; };
  const cond = (x: FcRow) => {
    const g=matchGuide(x);if(g)return '<b>'+esc(mainPlan(g[kr&&g.ovs?'ovs':'jp']!).pay[+ja])+'</b>';
    if(x.cache?.lastError||x.cache?.state==='stale')return '<b>'+(ja?'入会条件を再確認':'가입 조건 재확인 필요')+'</b>';
    const o = ovsOf(x);
    const pays = x.residence?.overseas?.payments?.length ? payKo(x.residence.overseas.payments).join('·') : '';
    const main = o === 'yes' ? `<b class="ok">${t('fc.overseas.yes2')}</b>` : o === 'no' ? `<b class="ng">${t('fc.overseas.no2')}</b>` : o === 'limited' ? `<b>${t('fc.overseas.limited')}</b>` : plat(x) === 'weverse' ? `<b>${t('fc.overseas.wv')}</b>` : `<span class="muted">${t('fc.overseas.unknown2')}</span>`;
    const sub = [kr && pays ? pays : '', kr && x.languages?.includes('한국어') ? t('fc.step1.ko') : ''].filter(Boolean).join(' · ');
    return main + (sub ? `<small>${esc(sub)}</small>` : '');
  };
  /* 상품 목록(Weverse Shop 멤버십 목록처럼): 대표 이미지 · 아티스트 · 팬클럽 이름 · 가격 · 조건 */
  const price = (x: FcRow) => {
    const g=matchGuide(x);if(g)return amount(g);
    const ov = kr ? x.residence?.overseas?.annual : null;
    if (x.fees?.free) return `<b>${t('fcp.free')}</b>`;
    const a = ov || (x.fees?.annual ? { v: x.fees.annual, cur: 'JPY' as const } : null);
    /* Weverse 멤버십은 모집 기간에만 판다 — 지금 판매가 없으면 지난 판매가임을 밝힌다. 세금 별도 가격이면 표시 */
    const initial=!ov&&x.fees?.annual&&x.fees?.joinFee?money(x.fees.annual+x.fees.joinFee+(x.fees.handlingFee||0),'JPY'):'';
    const note = [initial?(ja?'初年度の判明分 ':'첫해 확인분 ')+initial:'',x.fees?.taxIncluded === false ? t('fc.taxExcl') : '', x.saleOpen === false ? `${t('fc.lastPrice')} · ${t('fc.saleClosed')}` : ''].filter(Boolean).join(' · ');
    if (a) return `<b>${a.cur === 'USD' ? `${a.v} USD` : money(a.v, 'JPY')}</b><span>${t('fc.perYear')}${ov ? ` · ${t('fcl.ovs')}` : ''}</span>${a.cur === 'JPY' && approx(a.v, fx) ? `<small>${esc(approx(a.v, fx))}</small>` : ''}${note ? `<small>${esc(note)}</small>` : ''}`;
    if (x.fees?.monthly) return `<b>${money(x.fees.monthly, 'JPY')}</b><span>${t('fc.perMonth')}</span>`;
    return `<span class="muted">${t('fcp.seePage')}</span>`;
  };
  /* 금액 자리에 계산식처럼 긴 글이 오면 작은 글씨로 */
  const priceBox = (h: string) => `<span class="fct-price${((/<b>([^<]*)<\/b>/.exec(h) || [])[1] || '').length > 12 ? ' is-long' : ''}">${h}</span>`;
  const row = (x: FcRow) => `<li class="fct" data-search="${esc([x.artist, x.artistKo, x.artistLatin, x.name,matchGuide(x)?.club,matchGuide(x)?.name,...(findNotice(x.artistId)?.aliases||[])].filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase())}" data-ovs="${ovsOf(x)}" data-open="${isOpen(x) ? 1 : 0}">
      <a href="#/fanclub/${encodeURIComponent(x.artistId)}">
        <span class="fct-img">${safeImage(x.photo)?img(x.photo,'','',{w:480,ratio:'1/1',initial:x.artist}):safeImage(x.image) ? `<img src="${esc(safeImage(x.image))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="if(this.naturalWidth/this.naturalHeight<1.6)this.classList.add('fit')" onerror="this.remove()">` : img(x.photo, '', '', { ratio: '1/1', initial: x.artist })}${isOpen(x) ? `<em class="fct-open">${t('fcp.openNow')}</em>` : ''}</span>
        <span class="fct-artist">${nm(x)}</span>
        <b class="fct-name">${esc(matchGuide(x)?.club||clubName(x.name) || (plat(x) === 'weverse' ? 'Weverse Membership' : `${ja && x.artistLatin ? x.artistLatin : x.artist} ${t('fc.official')}`))}</b>
        ${priceBox(price(x))}
        <span class="fcl-cond">${cond(x)}</span>
        ${matchGuide(x)?'<span class="fresh fresh-c">'+(ja?'資料確認':'자료 확인')+' '+stamp(matchGuide(x))+(outdated(matchGuide(x))?(ja?' · 再確認':' · 재확인'):'')+'</span>':fanclubCacheNotice(x.cache, { compact: true })}
      </a>
    </li>`;
  const counts = { all: found.length, ovs: found.filter((x) => ovsOf(x) === 'yes').length, open: found.filter(isOpen).length };
  const byPlat = PLATS.map((p) => ({ p, rows: found.filter((x) => plat(x) === p) })).filter((g) => g.rows.length);
  root.querySelector('#fcpBody')!.innerHTML = `

    <section class="sec browse-fanclub me-browse">
      ${unavailable?errorState(t('err.generic'))+'<p class="me-offline">'+(ja?'保存された入会ガイドのみ表示中です。':'저장한 가입 가이드만 표시합니다.')+'</p>':''}
      <div class="toolbar fc-toolbar"><label class="find">${icon('i-search')}<input type="search" id="fcQuery" maxlength="100" aria-label="${ja ? 'アーティスト・ファンクラブを検索' : '아티스트·팬클럽 검색'}" placeholder="${ja ? 'アーティスト・ファンクラブを検索' : '아티스트·팬클럽 검색'}"></label><div class="chips" role="group">
        <button type="button" class="chip on" data-f="all" aria-pressed="true">${t('fcl.all')} <span class="n">${counts.all}</span></button>
        ${kr ? `<button type="button" class="chip" data-f="ovs" aria-pressed="false">${t('fc.overseas.yes2')} <span class="n">${counts.ovs}</span></button>` : ''}
        <button type="button" class="chip" data-f="open" aria-pressed="false">${t('fcp.openNow')} <span class="n">${failed||now===null?(ja?'未確認':'미확인'):counts.open}</span></button>
      </div><button type="button" class="btn btn-line browse-reset" id="fcReset" disabled>${ja ? '条件をリセット' : '조건 초기화'}</button></div>
      ${shelf(found)}
      <div class="sec-head"><h2>${t('fcp.fees')}</h2></div>
      ${found.some((x) => x.cache?.lastError || x.cache?.state === 'stale') ? `<p class="fc-stale-note" role="note"><i class="fresh-dot" aria-hidden="true"></i>${ja ? '点の付いたカードは更新間隔を過ぎた情報です。料金・入会条件は入会前に公式ページでご確認ください。' : '점이 붙은 카드는 확인 주기가 지난 정보입니다. 회비·가입 조건은 가입 전에 공식 페이지에서 확인하세요.'}</p>` : ''}
      ${failed||now===null||!counts.open?'<p class="fc-stale-note">'+(ja?'自動取得分は受付状況を確認できません。下の個別案内と公式サイトをご確認ください。':'자동 수집 목록에서 접수 여부를 확인하지 못했습니다. 아래 개별 안내와 공식 공지를 확인하세요.')+'</p>':''}
      <p class="fc-result-count" role="status" aria-live="polite"></p>
      ${found.length ? `<ul class="fct-grid" id="fcl">${found.map(row).join('')}</ul>` : emptyState(ja ? '表示できるファンクラブ情報はまだありません。' : '아직 표시할 팬클럽 정보가 없습니다.', `<a class="btn btn-line" href="#/artists">${ja ? 'アーティストを見る' : '아티스트 둘러보기'}</a>`)}
      <div class="fc-filter-empty browse-empty" hidden><h3>${ja ? '条件に合うファンクラブがありません' : '조건에 맞는 팬클럽이 없습니다'}</h3><p>${ja ? '検索語を短くするか、「条件をリセット」で全件を表示してください。' : '검색어를 짧게 바꾸거나 ‘조건 초기화’로 전체 목록을 확인하세요.'}</p><a href="#/artists">${ja ? 'アーティストから探す' : '아티스트에서 찾아보기'}</a></div>
      <p class="src-note">${t('fcp.src')}${buyerCurrency() === 'KRW' && fx?.jpyKrw ? ` · ${t('fcp.fx', { v: (fx.jpyKrw * 100).toFixed(0) })} ${esc(fx.date||'')}` : ''}</p>
      ${missing.length ? `<details class="fcp-miss"><summary>${t('fcp.missing', { n: missing.length })}</summary><ul>${missing.map((x) => `<li><a href="#/artist/${encodeURIComponent(x.artistId)}">${esc(x.artist)}</a>${x.status === 'unverified' ? `<span class="muted"> ${ja ? '未確認' : '아직 확인하지 못함'}</span>` : ''}${fanclubCacheNotice(x.cache)}${x.official ? ` <a class="muted" href="${esc(safeExternal(x.official))}" target="_blank" rel="noopener">${t('fcp.official')}${icon('i-ext', 'ic xs')}</a>` : ''}</li>`).join('')}</ul></details>` : ''}
    </section>
    ${directory()}
    ${windows.length ? `<section class="sec"><div class="sec-head"><h2>${t('home.fanclub')}</h2><a class="more" href="#/concerts/tickets">${t('more')}</a></div><ul class="tlist">${windows.slice(0, 4).map((c) => ticketRow(c)).join('')}</ul></section>` : ''}
    <section class="sec"><div class="sec-head"><h2>${t('fcl.byPlat')}</h2><a class="more" href="#/guide/fc">${t('nav.guide')}</a></div>
      <ul class="plat-list">${byPlat.map((g) => `<li><a href="#/guide/fc/${g.p}"><b>${esc(PLATFORM_NAME[g.p])}</b><span>${esc(g.rows.slice(0, 4).map((x) => (ja && x.artistLatin ? x.artistLatin : x.artist)).join(', '))}${g.rows.length > 4 ? ` ${t('fcl.more', { n: g.rows.length - 4 })}` : ''}</span><em>${esc(t(`fcl.plat.${g.p}`))}</em></a></li>`).join('')}</ul>
    </section>`;
  if(unavailable)root.querySelector('[data-retry]')?.addEventListener('click', () => renderFanclubPage(root, alive));
  let filter = 'all';
  const search = root.querySelector<HTMLInputElement>('#fcQuery')!;
  const apply = () => {
    const query = search.value.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let visible = 0;
    root.querySelectorAll<HTMLButtonElement>('[data-f]').forEach((b) => { const on = b.dataset.f === filter; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    root.querySelectorAll<HTMLElement>('.fct').forEach((li) => {
      const match = (filter === 'all' || (filter === 'ovs' ? li.dataset.ovs === 'yes' : li.dataset.open === '1')) && query.every((q) => (li.dataset.search || '').includes(q));
      li.hidden = !match; if (match) visible++;
    });
    const shelfEl=root.querySelector<HTMLElement>('.me-shelf');if(shelfEl)shelfEl.hidden=filter!=='all'||!!query.length;
    const active = [filter === 'ovs' ? t('fc.overseas.yes2') : filter === 'open' ? t('fcp.openNow') : t('fcl.all'), search.value.trim() ? (ja ? '検索: ' : '검색: ') + search.value.trim() : ''].filter(Boolean).join(' · ');
    root.querySelector('.fc-result-count')!.textContent = ja ? `${active} · 全${found.length}件中 ${visible}件` : `${active} · 전체 ${found.length}개 중 ${visible}개`;
    root.querySelector<HTMLButtonElement>('#fcReset')!.disabled = filter === 'all' && !search.value;
    (root.querySelector('.fc-filter-empty') as HTMLElement).hidden = visible > 0 || !found.length;
  };
  search.addEventListener('input', apply);
  root.querySelector('#fcReset')!.addEventListener('click', () => { filter = 'all'; search.value = ''; apply(); search.focus(); });
  root.querySelectorAll<HTMLButtonElement>('[data-f]').forEach((btn) => btn.addEventListener('click', () => { filter = btn.dataset.f || 'all'; apply(); }));
  apply();
}
