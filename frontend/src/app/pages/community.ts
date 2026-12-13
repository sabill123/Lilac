/* 커뮤니티 — 팬들이 흩어진 정보를 나누는 게시판.
   Lilac 은 예매·가입·결제를 대신하지 않는다. 이 화면은 팬끼리 방법·후기·질문·번역을 주고받는 곳이다.
   #/community              게시판 머리(종합·원정/티켓·팬클럽 가입) · 내 커뮤니티 · 아티스트 커뮤니티 · 인기/최신 글
   #/community/list         전체 커뮤니티
   #/community/<id>         커버(아티스트 테마) · 말머리 · 글 목록(카드/목록 보기) · 번호 페이지네이션(?page=N)
   #/community/<id>/<no>    글 읽기(본문 · 글에 나온 링크 · 추천/비추 · 공유 · 댓글)
   #/community/<id>/write   글쓰기 */
import { api } from '../../api';
import { state, sessionReady } from '../state';
import { t, getLocale } from '../i18n';
import { esc, icon, img, toast, skeletonRows, errorState, params, safeHref } from '../ui';
import { ct } from '../cm-i18n';
import type { CmKey } from '../cm-i18n';
import { artistName, posterCard } from '../cards';
import type { Concert } from '../cards';
import { bindComments, commentsHtml, when, linkify, openShare, shareUrl, loginHref, copyText, avatar } from '../social';
import type { Cmt } from '../social';
import { themeAttrs, themeOf, themeLabel, refineThemeFromPhoto } from '../artist-theme';
import { pagerHtml } from '../pager';
import { howtoBox } from './howto';
import '../community-artist.css';

interface GArtist { id: string; name: string; nameOriginal?: string | null; nameKo?: string | null; nameJa?: string | null; origin?: string; photo?: string | null; artwork?: string | null; chartHits?: number }
interface Gal { id: string; kind: 'general' | 'artist'; artist?: GArtist }
interface Board extends Gal { heads: string[]; posts?: number; bestMin: number }
interface Thumb { src: string; w: number | null; h: number | null }
interface Row { board: string; no: number; head: string; title: string; nick: string; anon: boolean; tag: string | null; at: string; views: number; up: number; cmt: number; img: boolean; excerpt?: string; thumbs?: Thumb[]; imgCount?: number; gallery?: Gal }
interface Post extends Row { body: string; images: Thumb[]; down: number; mine: boolean }

const enc = encodeURIComponent;
const L = (ko: string, ja: string) => (getLocale() === 'ja' ? ja : ko);
const gname = (g: Gal | undefined) => !g ? '' : g.kind === 'general' ? ct(`g.${g.id}` as CmKey) : artistName(g.artist!);
const galHref = (id: string, q: Record<string, string | number | undefined> = {}) => {
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '' && v !== 1 && v !== 'all').map(([k, v]) => [k, String(v)])).toString();
  return `#/community/${enc(id)}${s ? `?${s}` : ''}`;
};
const photoOf = (a?: GArtist) => a?.photo || a?.artwork || null;
const GENERAL = ['free', 'ticket', 'fanclub'];

/* 카드/목록 보기 — 기기에 기억 */
type View = 'cards' | 'rows';
const VIEW_KEY = 'lilac.fb.view';
const getView = (): View => { try { return localStorage.getItem(VIEW_KEY) === 'rows' ? 'rows' : 'cards'; } catch { return 'cards'; } };
const setView = (v: View) => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* 저장 못 해도 보기는 바뀐다 */ } };
const viewToggle = (v: View) => `<div class="fb-seg" role="group" aria-label="${esc(L('보기 방식', '表示'))}">
  <button type="button" data-view="cards" aria-pressed="${v === 'cards'}" aria-label="${esc(L('카드로 보기', 'カード表示'))}">${icon('i-grid', 'ic')}</button>
  <button type="button" data-view="rows" aria-pressed="${v === 'rows'}" aria-label="${esc(L('목록으로 보기', 'リスト表示'))}">${icon('i-rows', 'ic')}</button></div>`;
function bindView(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.view as View;
    setView(v);
    root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.view === v)));
    root.querySelectorAll('.fb-list').forEach((x) => x.classList.toggle('is-rows', v === 'rows'));
  }));
}

export async function renderCommunity(root: HTMLElement, alive: () => boolean, a?: string, b?: string) {
  await Promise.race([sessionReady, new Promise((r) => setTimeout(r, 2500))]);
  if (!alive()) return;
  document.title = `${ct('hub.title')} · Lilac`;
  if (!a) return renderHub(root, alive);
  if (a === 'list') return renderDir(root, alive);
  if (b === 'write') return renderWrite(root, alive, a);
  if (b && /^\d+$/.test(b)) return renderPost(root, alive, a, Number(b));
  return renderBoard(root, alive, a);
}

/* ---------- 조각 ---------- */
const who = (x: { nick: string; anon: boolean; tag: string | null }) => `<b class="fb-by who-n">${esc(x.nick)}${x.tag ? `<em>(${esc(x.tag)})</em>` : ''}</b>`;
const headTag = (h: string) => `<span class="fb-tag is-${esc(h)}">${esc(ct(`h.${h}` as CmKey))}</span>`;
const HAS_URL = /https?:\/\/\S+/;

function card(r: Row, { showGallery = false, bestMin = 3 } = {}) {
  const href = `#/community/${enc(r.board)}/${r.no}`;
  const th = r.thumbs?.[0];
  const g = r.gallery;
  return `<article class="fb-post" data-head="${esc(r.head)}">
    <div class="fb-post-meta">${headTag(r.head)}${r.up >= bestMin ? `<span class="fb-best">${ct('gal.best')}</span>` : ''}
      ${showGallery && g ? `<a class="fb-post-gal${g.artist ? '' : ' is-general'}" href="${galHref(r.board)}"${g.artist ? themeAttrs(g.artist) : ''}>${g.artist ? img(photoOf(g.artist), '', 'round', { ratio: '1/1', initial: g.artist.name }) : ''}<span>${esc(gname(g))}</span></a>` : ''}
      ${who(r)}<time datetime="${esc(r.at)}">${esc(when(r.at))}</time></div>
    <a class="fb-post-main" href="${href}">
      <div><h3>${esc(r.title)}</h3>${r.excerpt ? `<p>${esc(r.excerpt)}</p>` : ''}</div>
      ${th ? `<span class="fb-thumb"><img src="${esc(th.src)}" alt="" loading="lazy" decoding="async">${(r.imgCount || 0) > 1 ? `<b>${r.imgCount}</b>` : ''}</span>` : ''}
    </a>
    <div class="fb-post-foot"><a href="${href}" aria-label="${esc(ct('post.up'))} ${r.up}">${icon('i-up', 'ic')}<span>${r.up}</span></a><a href="${href}#cmts" aria-label="${esc(L('댓글', 'コメント'))} ${r.cmt}">${icon('i-comment', 'ic')}<span>${r.cmt}</span></a><span>${ct('post.views')} ${r.views}</span>${r.excerpt && HAS_URL.test(r.excerpt) ? `<span class="fb-haslink">${icon('i-link', 'ic')}${esc(L('링크 있음', 'リンクあり'))}</span>` : ''}</div>
  </article>`;
}

function cover(b: Board, tab: 'feed' | 'best' | 'post' | 'write') {
  const a = b.artist;
  const ph = photoOf(a);
  const th = a ? themeOf(a) : null;
  const label = th ? themeLabel(th, getLocale() === 'ja') : '';
  return `<header class="fb-cover${a ? ' is-artist' : ' is-general'}"${a ? themeAttrs(a) : ''}${ph ? ` data-photo="${esc(ph)}"` : ''}>
    <div class="fb-cover-art">${ph ? `<span class="bg" style="background-image:url('${esc(ph).replace(/'/g, '%27')}')"></span>` : ''}${label ? `<span class="fb-cover-th">${esc(L(`${label} 테마`, `${label}テーマ`))}</span>` : ''}</div>
    <div class="fb-cover-bar">
      ${a ? img(ph, '', 'round fb-cover-av', { ratio: '1/1', initial: a.name }) : `<span class="fb-cover-av is-g" aria-hidden="true">${esc(gname(b).slice(0, 1))}</span>`}
      <div class="fb-cover-id">
        <h1><a href="${galHref(b.id)}">${esc(gname(b))}</a></h1>
        <p>${b.kind === 'general' ? esc(ct(`g.${b.id}.d` as CmKey)) : esc(ct('cv.kind'))}${typeof b.posts === 'number' ? ` · ${ct('gal.posts', { n: b.posts })}` : ''}</p>
      </div>
      <div class="fb-cover-acts">
        <a class="btn btn-solid" href="#/community/${enc(b.id)}/write">${icon('i-pen', 'ic xs')}${ct('gal.write')}</a>
        <button type="button" class="btn btn-line icon-sq" data-copy-gal aria-label="${ct('gal.copy')}">${icon('i-link', 'ic')}</button>
        <button type="button" class="btn btn-line icon-sq" data-rules aria-label="${ct('gal.rules')}">${icon('i-info', 'ic')}</button>
      </div>
    </div>
    <nav class="fb-cover-tabs" aria-label="${esc(gname(b))}">
      <a href="${galHref(b.id)}" class="${tab === 'feed' || tab === 'post' ? 'on' : ''}">${ct('cv.feed')}</a>
      <a href="${galHref(b.id, { mode: 'best' })}" class="${tab === 'best' ? 'on' : ''}">${ct('gal.best')}</a>
      <a href="${galHref(b.id, { head: 'info' })}">${esc(L('정보 글', '情報'))}</a>
      ${a ? `<a href="#/artist/${enc(a.id)}">${ct('cv.artist')}</a><a href="#/fanclub/${enc(a.id)}">${t('nav.fanclub')}</a>` : ''}
      <a href="#/howto">${esc(L('한일 길잡이', '日韓ガイド'))}</a>
    </nav>
  </header>`;
}

function bindCover(root: HTMLElement, b: Board) {
  root.querySelector('[data-copy-gal]')?.addEventListener('click', async () => { if (await copyText(shareUrl(galHref(b.id)))) toast(ct('gal.copied')); });
  root.querySelector('[data-rules]')?.addEventListener('click', () => openRules(b.bestMin));
  const cv = root.querySelector<HTMLElement>('.fb-cover');
  refineThemeFromPhoto(cv, cv?.dataset.photo);
  refineThemeFromPhoto(cv?.closest<HTMLElement>('.fb-board') || null, cv?.dataset.photo);
}

function openRules(bestMin: number) {
  const d = document.createElement('dialog');
  d.className = 'rules';
  d.innerHTML = `<form method="dialog"><h2>${ct('rules.title')}</h2><ol>${(['rules.1', 'rules.2', 'rules.3', 'rules.4', 'rules.5', 'rules.6'] as CmKey[]).map((k) => `<li>${esc(ct(k, { n: bestMin }))}</li>`).join('')}<li>${esc(L('Lilac은 예매·가입·결제를 대신하지 않습니다. 대리 구매·양도 거래 글은 올릴 수 없습니다.', 'Lilacは予約・入会・決済を代行しません。代理購入・譲渡取引の投稿はできません。'))}</li></ol><button class="btn btn-solid">${t('close')}</button></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

const boardLinks = (on?: string) => `<ul class="fb-links">${GENERAL.map((id) => `<li><a href="${galHref(id)}" class="${id === on ? 'on' : ''}"><b>${ct(`g.${id}` as CmKey)}</b><span>${ct(`g.${id}.d` as CmKey)}</span>${icon('i-chev-r', 'ic')}</a></li>`).join('')}</ul>`;
const guideBox = () => `<section class="fb-box"><h2>${esc(L('막힐 때 보는 길잡이', '困ったときのガイド'))}</h2><ul class="fb-links">
  <li><a href="#/howto"><b>${esc(L('한일 길잡이', '日韓ガイド'))}</b><span>${esc(L('팬들이 쓴 가입·예매 글과 영상 모음', 'ファンが書いた入会・予約の記事と動画'))}</span>${icon('i-chev-r', 'ic')}</a></li>
  <li><a href="#/guide/fc"><b>${esc(L('팬클럽 가입 안내', 'ファンクラブ入会ガイド'))}</b><span>${esc(L('플랫폼별 가입 화면 안내', 'プラットフォーム別の入会手順'))}</span>${icon('i-chev-r', 'ic')}</a></li>
  <li><a href="#/guide/jp"><b>${esc(L('일본 공연 예매 안내', '日本公演の予約ガイド'))}</b><span>${esc(L('판매 방식·예매처 가입', '販売方式・会員登録'))}</span>${icon('i-chev-r', 'ic')}</a></li>
  <li><a href="#/guide/kr"><b>${esc(L('한국 공연 예매 안내', '韓国公演の予約ガイド'))}</b><span>${esc(L('글로벌 예매처·본인 인증', 'グローバルサイト・本人認証'))}</span>${icon('i-chev-r', 'ic')}</a></li></ul></section>`;

/* 오른쪽 칸: 아티스트면 팬클럽·다가오는 공연·가입 방법 찾기, 종합이면 다른 게시판·길잡이 */
async function fillSide(side: HTMLElement, b: Board, alive: () => boolean) {
  if (!b.artist) {
    side.innerHTML = `<section class="fb-box"><h2>${ct('hub.general')}</h2>${boardLinks(b.id)}</section>${guideBox()}`;
    return;
  }
  side.innerHTML = `<section class="fb-box">${skeletonRows(3, 'sk-line')}</section>`;
  const p = await api(`/api/live/artist?id=${enc(b.artist.id)}&edition=${state.edition}`).catch(() => null);
  if (!alive()) return;
  const shows: Concert[] = (p?.concerts || []).slice(0, 2);
  const fc = p?.fanclub;
  const ff = fc?.facts || null;
  const ovs = ff?.residence?.overseas;
  const price = ovs?.annual ? (ovs.annual.cur === 'USD' ? `${ovs.annual.v} USD` : `¥${ovs.annual.v.toLocaleString()}`) : ff?.fees?.annual ? `¥${ff.fees.annual.toLocaleString()}` : '';
  side.innerHTML = `
    ${fc ? `<a class="fb-fc" href="#/fanclub/${enc(b.artist.id)}"${themeAttrs(b.artist)}>
      ${img(ff?.image || photoOf(b.artist), '', 'fc-mini-img', { ratio: '1/1', initial: fc.name || b.artist.name })}
      <span class="fb-fc-t"><em>${esc(t('fc.official'))}</em><b>${esc(fc.name || ff?.name || t('fc.official'))}</b>${price ? `<span>${esc(t('fc.annual'))} ${esc(price)}${ovs?.annual ? ` · ${esc(t('fcl.ovs'))}` : ''}</span>` : ''}${ff?.overseas === 'yes' ? `<span class="ok">${esc(t('fc.overseas.yes2'))}</span>` : ff?.overseas === 'no' ? `<span>${esc(t('fc.overseas.no2'))}</span>` : ''}</span>
    </a>` : ''}
    ${howtoBox(b.artist, fc?.name || ff?.name || null, { compact: true })}
    <section class="fb-box"><h2>${ct('side.shows')}</h2>${shows.length ? `<ul class="side-shows">${shows.map((c) => `<li>${posterCard(c)}</li>`).join('')}</ul>` : `<p class="side-empty">${ct('side.none')}</p>`}</section>`;
}

const artistTile = (x: { id: string; artist: GArtist; posts: number }) => `<li><a class="fb-at" href="${galHref(x.id)}"${themeAttrs(x.artist)}>${img(photoOf(x.artist), '', 'fb-at-img', { ratio: '1/1', initial: x.artist.name })}<span class="fb-at-b"><b>${esc(artistName(x.artist))}</b><span>${x.posts ? ct('gal.posts', { n: x.posts }) : ct('cv.kind')}</span></span></a></li>`;
const generalTile = (id: string) => `<li><a class="fb-at is-general" href="${galHref(id)}"><span class="fb-at-g">${esc(ct(`g.${id}` as CmKey))}</span><span class="fb-at-b"><b>${esc(ct(`g.${id}` as CmKey))}</b><span>${esc(ct(`g.${id}.d` as CmKey))}</span></span></a></li>`;

/* ---------- 허브 ---------- */
async function renderHub(root: HTMLElement, alive: () => boolean) {
  const sort = params().get('sort') === 'new' ? 'new' : 'hot';
  const view = getView();
  root.innerHTML = `<div class="page cm fb fb-hub">
    <header class="fb-hero">
      <div class="fb-hero-copy">
        <p class="rn-eyebrow">FAN BOARD</p>
        <h1>${L('흩어진 정보,<br><em>팬들이 여기서</em> 나눠요', '散らばった情報を<br><em>ファン同士で</em>シェア')}</h1>
        <p>${esc(L('팬클럽 가입 방법, 예매 후기, 원정 팁, 가사 번역까지. 먼저 해 본 팬이 남긴 글이 다음 팬의 길잡이가 됩니다. Lilac은 예매·결제를 대신하지 않습니다.', 'ファンクラブの入会方法、予約レポ、遠征のコツ、歌詞の翻訳まで。先に経験したファンの投稿が、次のファンの道しるべになります。Lilacは予約・決済を代行しません。'))}</p>
        <div class="fb-hero-acts"><a class="btn btn-solid lg" href="${galHref('free')}/write">${icon('i-pen', 'ic xs')}${esc(L('정보 공유하기', '情報を共有する'))}</a><a class="btn btn-line lg" href="#/howto">${esc(L('한일 길잡이 보기', '日韓ガイドを見る'))}</a></div>
      </div>
      <ul class="fb-boards" id="hubBoards">${GENERAL.map((id) => `<li><a class="fb-bd is-${id}" href="${galHref(id)}"><span class="fb-bd-k" data-n="${id}">${esc(ct('hub.general'))}</span><span><b>${esc(ct(`g.${id}` as CmKey))}</b><span class="d">${esc(ct(`g.${id}.d` as CmKey))}</span></span><span class="fb-bd-go" aria-hidden="true">${icon('i-chev-r', 'ic')}</span></a></li>`).join('')}</ul>
    </header>
    <section class="fb-mine" id="hubMine" aria-label="${esc(ct('hub.mine'))}"></section>
    <section class="fb-sec"><div class="fb-sec-head"><div><h2>${esc(L('아티스트 커뮤니티', 'アーティストコミュニティ'))}</h2><p>${esc(L('아티스트마다 팬들이 모이는 게시판이 따로 있습니다', 'アーティストごとにファンが集まる掲示板があります'))}</p></div><a class="more" href="#/community/list">${t('more')}</a></div>
      <ul class="fb-artists" id="hubGrid">${'<li class="sk"></li>'.repeat(8)}</ul></section>
    <div class="fb-layout">
      <div class="fb-main">
        <div class="fb-bar"><h2>${ct('hub.feed')}</h2><div class="fb-bar-r"><nav class="fb-seg" aria-label="${esc(L('정렬', '並び替え'))}"><a href="#/community" class="${sort === 'hot' ? 'on' : ''}">${ct('hub.hot')}</a><a href="#/community?sort=new" class="${sort === 'new' ? 'on' : ''}">${ct('hub.new')}</a></nav>${viewToggle(view)}</div></div>
        <div id="hubFeed" class="fb-list${view === 'rows' ? ' is-rows' : ''}">${skeletonRows(4, 'sk-block')}</div>
      </div>
      <aside class="fb-side" id="hubSide"></aside>
    </div>
  </div>`;
  bindView(root);
  const [r, g] = await Promise.all([
    api(`/api/community/hub?edition=${state.edition}`).catch(() => null),
    api(`/api/community/galleries?edition=${state.edition}`).catch(() => null),
  ]);
  if (!alive()) return;
  const all: { id: string; artist: GArtist; posts: number; week: number }[] = g?.items || [];
  const mine = state.follows.filter((f) => !f.artistId.startsWith('name:'));
  const byId = new Map(all.map((x) => [x.id, x]));
  root.querySelector('#hubMine')!.innerHTML = !state.me
    ? `<div class="fb-mine-row"><div><h2>${ct('hub.mine')}</h2><p>${ct('hub.mineLogin')}</p></div><a class="btn btn-line sm" href="${loginHref()}">${t('nav.login')}</a></div>`
    : mine.length
      ? `<h2>${ct('hub.mine')}</h2><ul class="fb-avs">${mine.slice(0, 14).map((f) => { const x = byId.get(f.artistId); return `<li><a href="${galHref(f.artistId)}"${x ? themeAttrs(x.artist) : ''}>${img(photoOf(x?.artist), '', 'round', { ratio: '1/1', initial: f.name })}<span>${esc(x ? artistName(x.artist) : f.name)}</span></a></li>`; }).join('')}<li><a href="#/community/list"><span class="av-plus">${icon('i-plus')}</span><span>${ct('hub.add')}</span></a></li></ul>`
      : `<div class="fb-mine-row"><div><h2>${ct('hub.mine')}</h2><p>${ct('hub.mineEmpty')}</p></div><a class="btn btn-line sm" href="#/community/list">${ct('hub.add')}</a></div>`;
  const grid = root.querySelector<HTMLElement>('#hubGrid')!;
  grid.innerHTML = all.slice(0, 14).map(artistTile).join('') || `<li class="fb-empty"><p>${esc(t('err.generic'))}</p></li>`;
  grid.querySelectorAll<HTMLElement>('.fb-at').forEach((el, i) => refineThemeFromPhoto(el, photoOf(all[i]?.artist)));
  const feed = root.querySelector('#hubFeed')!;
  if (!r) { feed.innerHTML = `<div class="fb-empty"><p>${esc(t('err.generic'))}</p></div>`; return; }
  const general: { id: string; posts: number }[] = r.general || [];
  general.forEach((x) => { const el = root.querySelector(`[data-n="${x.id}"]`); if (el) el.textContent = ct('gal.posts', { n: x.posts }); });
  const rows: Row[] = sort === 'hot' ? (r.best?.length ? r.best : r.recent || []) : r.recent || [];
  feed.innerHTML = rows.length
    ? `${sort === 'hot' && !r.best?.length ? `<p class="fb-note">${esc(ct('hub.noBest', { n: r.bestMin }))}</p>` : ''}${rows.map((x) => card(x, { showGallery: true, bestMin: r.bestMin })).join('')}`
    : `<div class="fb-empty"><b>${ct('hub.noRecent')}</b><p>${esc(L('가입 방법이나 예매 후기처럼 다른 팬에게 도움이 될 첫 글을 남겨 보세요.', '入会方法や予約レポなど、ほかのファンの役に立つ最初の投稿を書いてみましょう。'))}</p><a class="btn btn-solid" href="${galHref('free')}/write">${icon('i-pen', 'ic xs')}${ct('gal.write')}</a></div>`;
  const ranked: (Gal & { week: number; posts: number })[] = r.ranked || [];
  root.querySelector('#hubSide')!.innerHTML = `
    <section class="fb-box"><h2>${ct('hub.ranked')}</h2>${ranked.length ? `<ol class="fb-rank">${ranked.slice(0, 8).map((x, i) => `<li><span class="rk">${i + 1}</span><a href="${galHref(x.id)}">${x.artist ? img(photoOf(x.artist), '', 'round', { ratio: '1/1', initial: x.artist.name }) : ''}<b>${esc(gname(x))}</b></a><em>${ct('gal.posts', { n: x.week })}</em></li>`).join('')}</ol>` : `<p class="side-empty">${ct('hub.noRanked')}</p>`}</section>
    ${guideBox()}`;
}

/* ---------- 전체 커뮤니티 ---------- */
async function renderDir(root: HTMLElement, alive: () => boolean) {
  const q0 = params().get('q') || '';
  root.innerHTML = `<div class="page cm fb">
    <div class="fb-dir-top"><div><p class="rn-eyebrow">FAN BOARD</p><h1>${ct('dir.title')}</h1></div>
      <label class="fb-dir-find">${icon('i-search')}<input type="search" id="dirQ" value="${esc(q0)}" placeholder="${ct('dir.ph')}" aria-label="${ct('dir.ph')}" autocomplete="off"></label></div>
    <div class="fb-dir-tools"><div class="chips" role="group"><button type="button" class="chip on" data-sort="hot">${ct('dir.hot')}</button><button type="button" class="chip" data-sort="name">${ct('dir.name')}</button></div><span class="fb-count" id="dirN"></span></div>
    <ul class="fb-artists is-grid" id="dirList">${'<li class="sk"></li>'.repeat(12)}</ul>
  </div>`;
  const r = await api(`/api/community/galleries?edition=${state.edition}`).catch(() => null);
  if (!alive()) return;
  if (!r) {
    root.querySelector('#dirList')!.innerHTML = errorState(t('err.generic'));
    root.querySelector('[data-retry]')?.addEventListener('click', () => renderDir(root, alive));
    return;
  }
  const all: { id: string; artist: GArtist; posts: number; week: number }[] = r.items || [];
  let sort = 'hot';
  const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const paint = () => {
    const q = norm((root.querySelector<HTMLInputElement>('#dirQ')!.value || '').trim());
    let rows = q ? all.filter((x) => norm([x.artist.name, x.artist.nameOriginal, x.artist.nameKo, x.artist.nameJa].filter(Boolean).join(' ')).includes(q)) : all.slice();
    if (sort === 'name') rows = rows.sort((a, b) => artistName(a.artist).localeCompare(artistName(b.artist)));
    root.querySelector('#dirN')!.textContent = ct('dir.count', { n: rows.length });
    const general = !q ? GENERAL.map(generalTile).join('') : '';
    const list = root.querySelector<HTMLElement>('#dirList')!;
    list.innerHTML = (!general && !rows.length ? `<li class="fb-empty" style="grid-column:1/-1"><p>${esc(ct('empty.search'))}</p></li>` : general) + rows.map(artistTile).join('');
    list.querySelectorAll<HTMLElement>('.fb-at:not(.is-general)').forEach((el, i) => refineThemeFromPhoto(el, photoOf(rows[i]?.artist)));
  };
  paint();
  root.querySelector('#dirQ')!.addEventListener('input', paint);
  root.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    sort = b.dataset.sort!;
    root.querySelectorAll('[data-sort]').forEach((x) => x.classList.toggle('on', x === b));
    paint();
  }));
}

/* ---------- 게시판 ---------- */
async function renderBoard(root: HTMLElement, alive: () => boolean, id: string) {
  const q = params();
  const head = q.get('head') || '';
  const mode = q.get('mode') === 'best' ? 'best' : 'all';
  const qq = q.get('q') || '';
  const page = Math.max(1, Number(q.get('page')) || 1);
  const view = getView();
  root.innerHTML = `<div class="page cm fb fb-board">${skeletonRows(6, 'sk-block')}</div>`;
  const r = await api(`/api/community/b/${enc(id)}?${new URLSearchParams({ page: String(page), head, mode, q: qq, field: 'all' })}`).catch((e) => ({ error: e.message }));
  if (!alive()) return;
  if (r.error) { root.innerHTML = `<div class="page cm fb"><div class="fb-empty"><p>${esc(r.error)}</p><a class="btn btn-line" href="#/community">${ct('hub.title')}</a></div></div>`; return; }
  const b: Board = r.board;
  document.title = `${gname(b)} · ${ct('hub.title')} · Lilac`;
  const empty = mode === 'best' ? ct('empty.best', { n: b.bestMin }) : qq ? ct('empty.search') : ct('empty.board');
  const keep = { head, mode: mode === 'best' ? 'best' : undefined, q: qq };
  const filtered = !!(head || qq || mode === 'best');
  root.innerHTML = `<div class="page cm fb fb-board"${b.artist ? themeAttrs(b.artist) : ''}>
    ${cover(b, mode === 'best' ? 'best' : 'feed')}
    <div class="fb-layout"><div class="fb-main">
      ${state.me ? `<a class="fb-compose" href="#/community/${enc(b.id)}/write">${avatar(state.me.name, false, 40)}<span>${esc(ct('cv.compose', { name: gname(b) }))}</span><b>${icon('i-pen', 'ic xs')}${ct('gal.write')}</b></a>` : `<a class="fb-compose" href="${loginHref()}">${avatar('?', true, 40)}<span>${ct('wr.login')}</span><b>${t('nav.login')}</b></a>`}
      <div class="fb-filter">
        <div class="chips" role="group" aria-label="${ct('col.head')}">${['', ...b.heads].map((h) => `<a class="chip ${h === head ? 'on' : ''}" data-h="${esc(h)}" href="${galHref(b.id, { head: h, mode: mode === 'best' ? 'best' : undefined })}">${h ? '<i aria-hidden="true"></i>' : ''}${ct((h ? `h.${h}` : 'h.all') as CmKey)}</a>`).join('')}</div>
        <div class="fb-filter-r"><form class="fb-search" role="search"><input type="search" name="q" value="${esc(qq)}" placeholder="${ct('search.ph')}" aria-label="${ct('search.ph')}">${icon('i-search')}</form>${viewToggle(view)}</div>
      </div>
      <p class="fb-count">${esc(L(`${filtered ? '조건에 맞는 글' : '전체 글'} ${Number(r.count ?? r.items.length).toLocaleString()}건${r.pages > 1 ? ` · ${r.page} / ${r.pages}쪽` : ''}`, `${filtered ? '条件に合う投稿' : '全投稿'} ${Number(r.count ?? r.items.length).toLocaleString()}件${r.pages > 1 ? ` · ${r.page} / ${r.pages}ページ` : ''}`))}${filtered ? ` · <a href="${galHref(b.id)}">${esc(L('조건 지우기', '条件をクリア'))}</a>` : ''}</p>
      <div class="fb-list${view === 'rows' ? ' is-rows' : ''}">${r.items.length ? r.items.map((x: Row) => card(x, { bestMin: b.bestMin })).join('') : `<div class="fb-empty"><b>${esc(empty)}</b>${mode !== 'best' && !qq ? `<p>${esc(L('직접 해 본 방법이나 도움이 된 글·영상 주소를 남기면 다른 팬에게 큰 도움이 됩니다.', '実際に試した方法や、役に立った記事・動画のリンクを残すと、ほかのファンの助けになります。'))}</p><a class="btn btn-solid" href="#/community/${enc(b.id)}/write">${icon('i-pen', 'ic xs')}${ct('gal.write')}</a>` : ''}</div>`}</div>
      ${pagerHtml(r.page, r.pages, (p) => galHref(b.id, { ...keep, page: p }), r.count)}
    </div><aside class="fb-side" id="galSide"></aside></div>
    <a class="fb-fab" href="${state.me ? `#/community/${enc(b.id)}/write` : loginHref()}"${b.artist ? themeAttrs(b.artist) : ''}>${icon('i-pen', 'ic xs')}${ct('gal.write')}</a>
  </div>`;
  bindCover(root, b);
  bindView(root);
  root.querySelector<HTMLFormElement>('.fb-search')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = String(new FormData(e.target as HTMLFormElement).get('q') || '').trim();
    location.hash = galHref(b.id, { q: v, head, mode: mode === 'best' ? 'best' : undefined });
  });
  void fillSide(root.querySelector('#galSide')!, b, alive);
}

/* 글에 나온 주소를 출처 카드로 — 어디 글인지(유튜브·네이버 블로그·카페 등) 먼저 보이게 */
const HOSTS: [RegExp, string, string, string][] = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, '유튜브', 'YouTube', 'youtube'],
  [/(^|\.)blog\.naver\.com$/, '네이버 블로그', 'NAVERブログ', 'blog'],
  [/(^|\.)cafe\.naver\.com$/, '네이버 카페', 'NAVERカフェ', 'blog'],
  [/(^|\.)tistory\.com$/, '티스토리', 'Tistory', 'blog'],
  [/(^|\.)note\.com$/, 'note', 'note', 'note'],
  [/(^|\.)x\.com$|(^|\.)twitter\.com$/, 'X(트위터)', 'X', 'site'],
  [/(^|\.)instagram\.com$/, '인스타그램', 'Instagram', 'site'],
  [/(^|\.)weverse\.io$/, 'Weverse', 'Weverse', 'official'],
];
function refsHtml(body: string) {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const m of String(body || '').matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const href = safeHref(m[0].replace(/[),.]+$/, ''), false);
    if (!href || seen.has(href) || items.length >= 8) continue;
    seen.add(href);
    let host = '';
    try { host = new URL(href).hostname.replace(/^www\.|^m\./, ''); } catch { continue; }
    const hit = HOSTS.find(([re]) => re.test(host));
    const label = hit ? L(hit[1], hit[2]) : host;
    items.push(`<li><a class="fb-ref is-${hit ? hit[3] : 'site'}" href="${esc(href)}" target="_blank" rel="nofollow ugc noopener noreferrer"><span class="src-k">${esc(label)}</span><span class="u">${esc(href.replace(/^https?:\/\/(www\.)?/, ''))}</span>${icon('i-ext', 'ic')}</a></li>`);
  }
  return items.length ? `<aside class="fb-refs"><h2>${esc(L('글에 나온 링크', '投稿内のリンク'))}</h2><p>${esc(L('글쓴이가 적은 외부 주소입니다. Lilac이 내용을 확인한 것은 아닙니다.', '投稿者が書いた外部リンクです。Lilacが内容を確認したものではありません。'))}</p><ul>${items.join('')}</ul></aside>` : '';
}

/* ---------- 글 상세 ---------- */
function bodyHtml(body: string, images: Thumb[]) {
  const used = new Set<number>();
  const fig = (i: number) => {
    const im = images[i];
    if (!im || used.has(i)) return '';
    used.add(i);
    return `<figure class="pd-img"><img src="${esc(im.src)}" alt="" loading="lazy" decoding="async"${im.w && im.h ? ` width="${im.w}" height="${im.h}"` : ''}></figure>`;
  };
  const parts = String(body || '').split(/\[(?:사진|写真|img) ?(\d{1,2})\]/);
  let html = '';
  parts.forEach((part, i) => {
    if (i % 2 === 1) html += fig(Number(part) - 1);
    else if (part.trim()) html += `<p>${linkify(part.replace(/^\n+|\n+$/g, ''))}</p>`;
  });
  images.forEach((_, i) => { html += fig(i); });
  return html;
}

async function renderPost(root: HTMLElement, alive: () => boolean, id: string, no: number) {
  root.innerHTML = `<div class="page cm fb fb-board">${skeletonRows(6, 'sk-block')}</div>`;
  const [v, l] = await Promise.all([
    api(`/api/community/b/${enc(id)}/${no}`).catch((e) => ({ error: e.message })),
    api(`/api/community/b/${enc(id)}?page=1`).catch(() => null),
  ]);
  if (!alive()) return;
  if (v.error) { root.innerHTML = `<div class="page cm fb"><div class="fb-empty"><p>${esc(v.error)}</p><a class="btn btn-line" href="${galHref(id)}">${ct('post.list')}</a></div></div>`; return; }
  const b: Board = { ...v.board, posts: l?.board?.posts };
  const p: Post = v.post;
  let my: number = v.myVote || 0;
  document.title = `${p.title} · ${gname(b)}`;
  const others: Row[] = (l?.items || []).filter((x: Row) => x.no !== no).slice(0, 5);
  root.innerHTML = `<div class="page cm fb fb-board"${b.artist ? themeAttrs(b.artist) : ''}>
    ${cover(b, 'post')}
    <div class="fb-layout"><div class="fb-main">
      <article class="fb-read pd">
        <div class="fb-read-top">${headTag(p.head)}${p.up >= b.bestMin ? `<span class="fb-best">${ct('gal.best')}</span>` : ''}<span class="sp"></span>
          <div class="pd-menu"><button type="button" class="icon-btn" data-menu aria-label="${ct('post.more')}" aria-haspopup="menu">${icon('i-dots', 'ic')}</button>
            <div class="pd-pop" role="menu" hidden><button type="button" role="menuitem" data-report>${ct('post.report')}</button>${p.mine ? `<button type="button" role="menuitem" data-del class="danger">${ct('post.del')}</button>` : ''}</div></div>
        </div>
        <h1 class="pd-title">${esc(p.title)}</h1>
        <div class="fb-read-who">${avatar(p.nick, p.anon, 40)}<div>${who(p)}<span><time datetime="${esc(p.at)}">${esc(when(p.at, true))}</time> · ${ct('post.views')} ${p.views}</span></div></div>
        <div class="pd-body">${bodyHtml(p.body, p.images)}</div>
        ${refsHtml(p.body)}
        <div class="fb-read-acts pd-acts">
          <button type="button" class="vote" data-vote="1" aria-pressed="${my === 1}">${icon('i-up', 'ic')}<span>${ct('post.up')}</span><b>${p.up}</b></button>
          <button type="button" class="vote is-down" data-vote="-1" aria-pressed="${my === -1}">${icon('i-down', 'ic')}<span>${ct('post.down')}</span><b>${p.down}</b></button>
          <span class="sp"></span>
          <a class="vote is-plain" href="${galHref(b.id)}">${icon('i-rows', 'ic')}<span>${ct('post.list')}</span></a>
          <button type="button" class="vote is-plain" data-share>${icon('i-share', 'ic')}<span>${ct('post.share')}</span></button>
        </div>
      </article>
      <section class="pd-cmts" id="cmts">${commentsHtml()}</section>
      ${others.length ? `<section class="fb-more-posts"><h2>${esc(ct('pd.more', { name: gname(b) }))}</h2><div class="fb-list${getView() === 'rows' ? ' is-rows' : ''}">${others.map((x) => card(x, { bestMin: b.bestMin })).join('')}</div><p style="margin-top:16px"><a class="btn btn-line" href="${galHref(b.id)}">${ct('post.list')}</a></p></section>` : ''}
    </div><aside class="fb-side" id="galSide"></aside></div>
  </div>`;
  bindCover(root, b);
  const votes = root.querySelectorAll<HTMLButtonElement>('[data-vote]');
  let voting = false;
  votes.forEach((btn) => btn.addEventListener('click', async () => {
    if (!state.me) { toast(ct('vote.login')); location.hash = loginHref(); return; }
    if (voting) return;
    voting = true;
    votes.forEach((b) => { b.disabled = true; });
    const r = await api(`/api/community/b/${enc(id)}/${no}/vote`, { method: 'POST', body: JSON.stringify({ v: Number(btn.dataset.vote) }) }).catch((e) => { toast(e.message); return null; });
    voting = false;
    votes.forEach((b) => { b.disabled = false; });
    if (!r || !alive()) return;
    my = r.mine;
    votes[0].querySelector('b')!.textContent = String(r.up);
    votes[1].querySelector('b')!.textContent = String(r.down);
    votes[0].setAttribute('aria-pressed', String(my === 1));
    votes[1].setAttribute('aria-pressed', String(my === -1));
  }));
  root.querySelector<HTMLElement>('[data-share]')!.addEventListener('click', (e) => { e.stopPropagation(); openShare(e.currentTarget as HTMLElement, shareUrl(`#/community/${enc(id)}/${no}`), `${p.title} · ${gname(b)}`); });
  const menuBtn = root.querySelector<HTMLButtonElement>('[data-menu]')!;
  const pop = root.querySelector<HTMLElement>('.pd-pop')!;
  const closeMenu = () => { pop.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); };
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    pop.hidden = !pop.hidden;
    menuBtn.setAttribute('aria-expanded', String(!pop.hidden));
    if (!pop.hidden) setTimeout(() => document.addEventListener('click', closeMenu, { once: true }), 0);
  });
  root.querySelector('[data-report]')!.addEventListener('click', async () => {
    if (!state.me) { location.hash = loginHref(); return; }
    if (!confirm(ct('post.reportConfirm'))) return;
    await api(`/api/community/b/${enc(id)}/${no}/report`, { method: 'POST', body: JSON.stringify({}) }).then(() => toast(ct('post.reported'))).catch((e) => toast(e.message));
  });
  root.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!confirm(ct('post.delConfirm'))) return;
    await api(`/api/community/b/${enc(id)}/${no}`, { method: 'DELETE' }).then(() => { toast(ct('post.deleted')); location.hash = galHref(id); }).catch((e) => toast(e.message));
  });
  void bindComments(root.querySelector<HTMLElement>('#cmts .cmts')!, {
    allowAnon: true,
    load: async () => ((await api(`/api/community/b/${enc(id)}/${no}/comments`)).items || []) as Cmt[],
    add: (body, parent, anon) => api(`/api/community/b/${enc(id)}/${no}/comments`, { method: 'POST', body: JSON.stringify({ body, parent, anon }) }),
    remove: (cid) => api(`/api/community/b/${enc(id)}/${no}/comments/${cid}`, { method: 'DELETE' }),
  });
  if (location.hash.includes('#cmts')) root.querySelector('#cmts')?.scrollIntoView({ block: 'start' });
  void fillSide(root.querySelector('#galSide')!, b, alive);
}

/* ---------- 글쓰기 ---------- */
interface Pic { data: string; w: number; h: number; url: string }
const MAX_PICS = 4;
const MAX_BYTES = 1.5 * 1024 * 1024;

async function toPic(file: File): Promise<Pic> {
  const dims = (src: string) => new Promise<{ w: number; h: number }>((res, rej) => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = rej; im.src = src; });
  const readUrl = (f: Blob) => new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(f); });
  if (file.type === 'image/gif') {
    if (file.size > MAX_BYTES) throw new Error(ct('wr.tooBig'));
    const data = await readUrl(file);
    return { data, ...(await dims(data)), url: data };
  }
  /* 큰 사진은 긴 변 1600px JPEG 로 줄여 보낸다(휴대폰 원본 10MB도 받게) */
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  let data = cv.toDataURL('image/jpeg', 0.86);
  if (data.length * 0.75 > MAX_BYTES) data = cv.toDataURL('image/jpeg', 0.7);
  if (data.length * 0.75 > MAX_BYTES) throw new Error(ct('wr.tooBig'));
  return { data, w, h, url: data };
}

async function renderWrite(root: HTMLElement, alive: () => boolean, id: string) {
  root.innerHTML = `<div class="page cm fb fb-board">${skeletonRows(4, 'sk-block')}</div>`;
  const r = await api(`/api/community/b/${enc(id)}?page=1`).catch((e) => ({ error: e.message }));
  if (!alive()) return;
  if (r.error) { root.innerHTML = `<div class="page cm fb"><div class="fb-empty"><p>${esc(r.error)}</p></div></div>`; return; }
  const b: Board = r.board;
  if (!state.me) {
    root.innerHTML = `<div class="page cm fb fb-board">${cover(b, 'write')}<div class="fb-empty"><p>${ct('wr.login')}</p><a class="btn btn-solid" href="${loginHref()}">${t('nav.login')}</a></div></div>`;
    bindCover(root, b);
    return;
  }
  const marker = (n: number) => `[${ct('wr.marker')}${n}]`;
  root.innerHTML = `<div class="page cm fb fb-board"${b.artist ? themeAttrs(b.artist) : ''}>
    ${cover(b, 'write')}
    <form class="wr fb-write" novalidate>
      <div class="wr-top">${avatar(state.me.name, false, 40)}<div><b>${esc(state.me.name)}</b><span>${esc(ct('cv.to', { name: gname(b) }))}</span></div></div>
      <fieldset class="wr-heads"><legend class="sr-only">${ct('wr.head')}</legend>${b.heads.map((h, i) => `<label class="chip-radio"><input type="radio" name="head" value="${h}" ${i === 0 ? 'checked' : ''}><span>${esc(ct(`h.${h}` as CmKey))}</span></label>`).join('')}</fieldset>
      <input class="wr-title" name="title" maxlength="60" placeholder="${ct('wr.titlePh')}" aria-label="${ct('wr.titlePh')}" required autocomplete="off">
      <textarea class="wr-body" name="body" rows="12" maxlength="8000" placeholder="${ct('wr.bodyPh')}" aria-label="${ct('wr.bodyPh')}"></textarea>
      <div class="fb-linkrow"><input type="url" inputmode="url" data-link-in placeholder="${esc(L('참고한 글·영상 주소 붙여넣기 (https://…)', '参考にした記事・動画のURLを貼り付け (https://…)'))}" aria-label="${esc(L('참고한 글·영상 주소', '参考にした記事・動画のURL'))}" autocomplete="off"><button type="button" class="btn btn-line" data-link-add>${icon('i-link', 'ic xs')}${esc(L('본문에 넣기', '本文に入れる'))}</button></div>
      <p class="fb-tip"><b>${esc(L('정보를 나눌 때', '情報を共有するとき'))}</b><span>${esc(L('언제 확인한 내용인지, 어디서 봤는지(공식 안내·블로그·영상 주소)를 함께 적으면 다른 팬이 믿고 따라갈 수 있습니다. 대리 구매·양도 거래 글은 올릴 수 없습니다.', 'いつ確認した内容か、どこで見たか(公式案内・ブログ・動画のURL)を一緒に書くと、ほかのファンが安心して参考にできます。代理購入・譲渡取引の投稿はできません。'))}</span></p>
      <ul class="wr-pics" aria-live="polite"></ul>
      <div class="wr-bar">
        <label class="icon-btn wr-pick" aria-label="${ct('wr.photo')}">${icon('i-image', 'ic')}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden></label>
        <span class="wr-note">${ct('wr.photoNote')}</span>
        <span class="sp"></span>
        <label class="switch"><input type="checkbox" name="anon"><span class="switch-ui" aria-hidden="true"></span>${ct('wr.anonShort')}</label>
        <button class="btn btn-solid">${ct('wr.submit')}</button>
      </div>
      <p class="form-err" role="alert"></p>
    </form>
  </div>`;
  bindCover(root, b);
  const form = root.querySelector<HTMLFormElement>('.wr')!;
  const ta = form.querySelector<HTMLTextAreaElement>('textarea')!;
  const list = form.querySelector<HTMLElement>('.wr-pics')!;
  const err = form.querySelector<HTMLElement>('.form-err')!;
  const linkIn = form.querySelector<HTMLInputElement>('[data-link-in]')!;
  form.querySelector('[data-link-add]')!.addEventListener('click', () => {
    const url = safeHref(linkIn.value.trim(), false);
    if (!url) { toast(L('https:// 로 시작하는 주소를 넣어 주세요', 'https:// で始まるURLを入力してください')); linkIn.focus(); return; }
    ta.value = `${ta.value.replace(/\s+$/, '')}${ta.value.trim() ? '\n\n' : ''}${url}\n`;
    linkIn.value = '';
    ta.focus();
  });
  const pics: Pic[] = [];
  let uploading = false;
  let sending = false;
  const paintPics = () => {
    list.innerHTML = pics.map((p, i) => `<li><img src="${esc(p.url)}" alt=""><span>${esc(marker(i + 1))}</span><button type="button" data-rm="${i}" aria-label="${ct('wr.remove')}">${icon('i-close', 'ic xs')}</button></li>`).join('');
    list.querySelectorAll<HTMLButtonElement>('[data-rm]').forEach((btn) => btn.addEventListener('click', () => {
      const i = Number(btn.dataset.rm);
      pics.splice(i, 1);
      /* 뺀 사진의 표시는 지우고, 뒤 번호는 하나씩 당긴다 */
      ta.value = ta.value.replace(/\[(?:사진|写真) ?(\d{1,2})\]\n?/g, (m, n) => { const k = Number(n) - 1; return k === i ? '' : k > i ? `${marker(k)}${m.endsWith('\n') ? '\n' : ''}` : m; });
      paintPics();
    }));
  };
  form.querySelector<HTMLInputElement>('input[type=file]')!.addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    if (uploading || sending) return;
    uploading = true;
    input.disabled = true;
    const submit = form.querySelector<HTMLButtonElement>('button.btn-solid')!;
    submit.disabled = true;
    const files = Array.from(input.files || []);
    input.value = '';
    for (const f of files) {
      if (pics.length >= MAX_PICS) { toast(ct('wr.tooMany')); break; }
      try {
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) throw new Error(ct('wr.tooBig'));
        const p = await toPic(f);
        if (!alive()) break;
        pics.push(p);
        const at = ta.selectionStart ?? ta.value.length;
        const ins = `${at && ta.value[at - 1] !== '\n' ? '\n' : ''}${marker(pics.length)}\n`;
        ta.value = ta.value.slice(0, at) + ins + ta.value.slice(at);
        ta.selectionStart = ta.selectionEnd = at + ins.length;
      } catch (x) { toast((x as Error).message || ct('wr.tooBig')); }
    }
    uploading = false;
    input.disabled = false;
    submit.disabled = false;
    if (alive()) paintPics();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending || uploading) return;
    err.textContent = '';
    const f = new FormData(form);
    const title = String(f.get('title') || '').trim();
    const body = String(f.get('body') || '');
    if (!title) { err.textContent = ct('wr.titlePh'); form.querySelector<HTMLInputElement>('[name=title]')!.focus(); return; }
    if (!body.trim() && !pics.length) { err.textContent = ct('wr.bodyPh'); ta.focus(); return; }
    const btn = form.querySelector<HTMLButtonElement>('button.btn-solid')!;
    sending = true;
    btn.disabled = true; btn.textContent = ct('wr.sending');
    const res = await api(`/api/community/b/${enc(b.id)}`, { method: 'POST', body: JSON.stringify({ head: f.get('head'), title, body, anon: !!f.get('anon'), images: pics.map(({ data, w, h }) => ({ data, w, h })) }) }).catch((x) => { err.textContent = x.message; return null; });
    sending = false;
    btn.disabled = false; btn.textContent = ct('wr.submit');
    if (res?.no && alive()) location.hash = `#/community/${enc(b.id)}/${res.no}`;
  });
}
