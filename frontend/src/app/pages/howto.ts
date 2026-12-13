/* 한일 길잡이 — #/howto (한국→일본) · #/howto/jp2kr (일본→한국)
   가입·예매에서 막히는 곳마다 ① Lilac 안의 관련 화면 ② 팬들이 쓴 글·영상(외부) ③ 더 찾아볼 검색 창구를 보여 준다.
   Lilac 은 정보를 모아 보여 줄 뿐, 예매·가입·결제를 대신하지 않는다. */
import { state } from '../state';
import { getLocale } from '../i18n';
import { esc, icon, safeHref } from '../ui';
import { CHECKED, SOURCES, TOPICS, artistQueries, searchLinks, sourcesFor, sourcesForArtist } from '../howto-data';
import type { Dir, HowtoSource, SourceKind, Topic } from '../howto-data';

const ja = () => getLocale() === 'ja';
const L = (ko: string, j: string) => (ja() ? j : ko);
const KIND: Record<SourceKind, { ko: string; ja: string; ic: string }> = {
  youtube: { ko: '유튜브', ja: 'YouTube', ic: 'i-play' },
  blog: { ko: '블로그', ja: 'ブログ', ic: 'i-pen' },
  note: { ko: 'note', ja: 'note', ic: 'i-pen' },
  site: { ko: '정보 사이트', ja: '情報サイト', ic: 'i-news' },
  official: { ko: '공식 안내', ja: '公式案内', ic: 'i-check' },
};
const LANG = { ko: { ko: '한국어', ja: '韓国語' }, ja: { ko: '일본어', ja: '日本語' }, en: { ko: '영어', ja: '英語' } };
const fmtDate = (d?: string) => d ? d.slice(0, 7).replace('-', '.') : '';
const isOld = (d?: string) => !!d && Date.now() - Date.parse(d) > 1000 * 60 * 60 * 24 * 550;
const ext = 'target="_blank" rel="noopener noreferrer nofollow ugc"';

export function sourceCard(s: HowtoSource) {
  const k = KIND[s.kind];
  const href = safeHref(s.url, false);
  if (!href) return '';
  return `<li data-kind="${s.kind === 'note' ? 'blog' : s.kind}"><a class="src is-${s.kind}" href="${esc(href)}" ${ext}>
    <span class="src-k">${icon(k.ic, 'ic xs')}${esc(L(k.ko, k.ja))}</span>
    <b class="src-t">${esc(s.title)}</b>
    <span class="src-m"><span>${esc(s.by)}</span>${s.date ? `<span>${esc(L('작성', '投稿'))} ${esc(fmtDate(s.date))}${isOld(s.date) ? ` · <em>${esc(L('오래된 글', '古い記事'))}</em>` : ''}</span>` : ''}<span class="src-l">${esc(L(LANG[s.lang].ko, LANG[s.lang].ja))}</span></span>
    ${icon('i-ext', 'ic xs src-x')}
  </a></li>`;
}

const sortSources = (xs: HowtoSource[]) => xs.slice().sort((a, b) => Number(b.kind === 'official') - Number(a.kind === 'official') || (b.date || '').localeCompare(a.date || ''));

function searchRow(q: string, lang: 'ko' | 'ja') {
  const links = searchLinks(q, lang);
  if (!links.length) return '';
  return `<div class="sq"><span class="sq-q">${icon('i-search', 'ic xs')}${esc(q)}</span><span class="sq-l">${links.map((x) => `<a href="${esc(x.url)}" ${ext}>${esc(L(x.label.ko, x.label.ja))}</a>`).join('')}</span></div>`;
}

function topicHtml(tp: Topic, n: number) {
  const xs = sortSources(sourcesFor(tp.dir, tp.id));
  const qs = [...tp.queries[ja() ? 'ja' : 'ko'].map((q) => ({ q, lang: (ja() ? 'ja' : 'ko') as 'ko' | 'ja' })), ...tp.queries[ja() ? 'ko' : 'ja'].slice(0, 1).map((q) => ({ q, lang: (ja() ? 'ko' : 'ja') as 'ko' | 'ja' }))];
  return `<section class="hw-topic" id="hw-${tp.id}" data-topic>
    <div class="hw-head">
      <span class="hw-no" aria-hidden="true">${String(n).padStart(2, '0')}</span>
      <div><h2>${esc(L(tp.title.ko, tp.title.ja))}</h2><p>${esc(L(tp.pain.ko, tp.pain.ja))}</p></div>
    </div>
    <div class="hw-inside"><span>${esc(L('Lilac에서 보기', 'Lilacで見る'))}</span>${tp.inside.map((x) => `<a href="${esc(x.href)}">${esc(L(x.ko, x.ja))}${icon('i-chev-r', 'ic xs')}</a>`).join('')}</div>
    <h3 class="hw-sub">${esc(L('팬들이 쓴 글·영상', 'ファンが書いた記事・動画'))} <span data-count>${xs.length}</span></h3>
    <ul class="src-list">${xs.map(sourceCard).join('')}</ul>
    <p class="hw-none" hidden>${esc(L('이 종류의 자료는 아직 모으지 못했습니다. 아래 검색으로 찾아보세요.', 'この種類の資料はまだありません。下の検索からお探しください。'))}</p>
    <div class="hw-more"><h3 class="hw-sub">${esc(L('더 찾아보기', 'もっと探す'))}</h3>${qs.map((x) => searchRow(x.q, x.lang)).join('')}</div>
  </section>`;
}

export async function renderHowto(root: HTMLElement, alive: () => boolean, sub?: string) {
  const dir: Dir = sub === 'jp2kr' || sub === 'kr2jp' ? sub : state.edition === 'jp' ? 'jp2kr' : 'kr2jp';
  document.title = `${L('한일 길잡이', '日韓ガイド')} · Lilac`;
  const topics = TOPICS.filter((x) => x.dir === dir);
  const total = SOURCES.filter((s) => s.dir === dir).length;
  const kinds: [string, string][] = [['all', L('전체', 'すべて')], ['youtube', L('유튜브', 'YouTube')], ['blog', L('블로그·글', 'ブログ・記事')], ['site', L('정보 사이트', '情報サイト')], ['official', L('공식 안내', '公式案内')]];
  root.innerHTML = `<div class="page hw">
    <header class="hw-hero">
      <p class="rn-eyebrow">FAN GUIDE</p>
      <h1>${esc(L('한일 길잡이', '日韓ガイド'))}</h1>
      <p class="hw-lead">${esc(L('가입·예매에서 막히는 곳을, 먼저 해 본 팬들의 글과 영상으로 찾아갑니다.', '入会や予約でつまずくところを、先に経験したファンの記事と動画から探せます。'))}</p>
      <div class="hw-dir" role="tablist" aria-label="${esc(L('방향', '方向'))}">
        <a role="tab" aria-selected="${dir === 'kr2jp'}" class="${dir === 'kr2jp' ? 'on' : ''}" href="#/howto/kr2jp"><span>${esc(L('한국에서', '韓国から'))}</span><b>${esc(L('일본 아티스트·공연', '日本のアーティスト・公演'))}</b></a>
        <a role="tab" aria-selected="${dir === 'jp2kr'}" class="${dir === 'jp2kr' ? 'on' : ''}" href="#/howto/jp2kr"><span>${esc(L('일본에서', '日本から'))}</span><b>${esc(L('한국 아티스트·공연', '韓国のアーティスト・公演'))}</b></a>
      </div>
      <p class="hw-note">${icon('i-info', 'ic xs')}<span>${esc(L(`Lilac은 예매·가입·결제를 대신하지 않습니다. 아래 ${total}건은 외부 작성자의 글·영상이며, 작성 뒤 절차가 바뀌었을 수 있습니다. 주소가 열리는 것은 ${CHECKED.replace(/-/g, '.')}에 확인했고 내용의 정확성은 보증하지 않습니다.`, `Lilacは予約・入会・決済を代行しません。以下の${total}件は外部の方が書いた記事・動画で、投稿後に手順が変わっている場合があります。リンクは${CHECKED.replace(/-/g, '.')}に確認しましたが、内容の正確さは保証しません。`))}</span></p>
    </header>
    <div class="hw-bar">
      <nav class="hw-toc" aria-label="${esc(L('주제', 'トピック'))}">${topics.map((x, i) => `<button type="button" data-jump="hw-${x.id}"><i>${String(i + 1).padStart(2, '0')}</i>${esc(L(x.title.ko, x.title.ja))}</button>`).join('')}</nav>
      <div class="chips hw-kinds" role="group" aria-label="${esc(L('자료 종류', '資料の種類'))}">${kinds.map(([k, label], i) => `<button type="button" class="chip${i === 0 ? ' on' : ''}" data-kind-filter="${k}" aria-pressed="${i === 0}">${esc(label)}</button>`).join('')}</div>
    </div>
    ${topics.map((x, i) => topicHtml(x, i + 1)).join('')}
    <section class="hw-share">
      <div><h2>${esc(L('아는 방법을 나눠 주세요', '知っている方法を共有してください'))}</h2><p>${esc(L('직접 해 본 가입·예매 후기, 도움이 된 글이나 영상 주소를 게시판에 올리면 다른 팬에게 길잡이가 됩니다.', '実際に試した入会・予約のレポや、役に立った記事・動画のリンクを掲示板に書くと、ほかのファンの助けになります。'))}</p></div>
      <div class="hw-share-acts"><a class="btn btn-solid" href="#/community/fanclub/write">${icon('i-pen', 'ic xs')}${esc(L('팬클럽 가입 게시판에 쓰기', 'ファンクラブ入会の掲示板に書く'))}</a><a class="btn btn-line" href="#/community/ticket/write">${esc(L('원정·티켓 게시판에 쓰기', '遠征・チケットの掲示板に書く'))}</a></div>
    </section>
  </div>`;
  if (!alive()) return;
  root.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach((b) => b.addEventListener('click', () => root.querySelector(`#${b.dataset.jump}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })));
  root.querySelectorAll<HTMLButtonElement>('[data-kind-filter]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.kindFilter!;
    root.querySelectorAll<HTMLButtonElement>('[data-kind-filter]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    root.querySelectorAll<HTMLElement>('[data-topic]').forEach((sec) => {
      let n = 0;
      sec.querySelectorAll<HTMLElement>('.src-list > li').forEach((li) => { const show = k === 'all' || li.dataset.kind === k; li.hidden = !show; if (show) n++; });
      sec.querySelector('[data-count]')!.textContent = String(n);
      sec.querySelector<HTMLElement>('.hw-none')!.hidden = n > 0;
    });
  }));
}

/* 아티스트 화면에 붙이는 상자: 그 아티스트의 가입·예매 방법을 팬 글에서 찾는 창구 */
export function howtoBox(a: { id?: string | null; name: string; nameKo?: string | null; nameJa?: string | null; origin?: string | null }, fanclub?: string | null, { compact = false } = {}) {
  const own = a.id ? sortSources(sourcesForArtist(a.id)).slice(0, compact ? 2 : 4) : [];
  const qs = artistQueries(a, fanclub);
  const mine = qs.filter((x) => x.lang === (ja() ? 'ja' : 'ko')).slice(0, compact ? 1 : 2);
  const other = qs.filter((x) => x.lang !== (ja() ? 'ja' : 'ko')).slice(0, 1);
  const dir = a.origin === 'kr' ? 'jp2kr' : 'kr2jp';
  return `<section class="hwb${compact ? ' is-compact' : ''}" aria-label="${esc(L('팬들이 쓴 가입·예매 방법', 'ファンが書いた入会・予約の方法'))}">
    <div class="hwb-head"><h2>${esc(L('팬들이 쓴 가입·예매 방법', 'ファンが書いた入会・予約の方法'))}</h2><a class="more" href="#/howto/${dir}">${esc(L('한일 길잡이', '日韓ガイド'))}</a></div>
    <p class="hwb-lead">${esc(L('블로그·카페·유튜브에 흩어진 후기를 바로 찾아볼 수 있게 검색 창구를 모았습니다. 외부 글이며 Lilac이 내용을 보증하지 않습니다.', 'ブログ・YouTubeなどに散らばったレポをすぐ探せるよう、検索先をまとめました。外部の記事であり、Lilacは内容を保証しません。'))}</p>
    ${own.length ? `<ul class="src-list">${own.map(sourceCard).join('')}</ul>` : ''}
    ${[...mine, ...other].map((x) => searchRow(x.q, x.lang)).join('')}
    ${a.id ? `<a class="hwb-board" href="#/community/${encodeURIComponent(a.id)}?head=info">${icon('i-users', 'ic xs')}${esc(L('Lilac 팬들이 올린 정보 글 보기', 'Lilacのファンが投稿した情報を見る'))}${icon('i-chev-r', 'ic xs')}</a>` : ''}
  </section>`;
}
