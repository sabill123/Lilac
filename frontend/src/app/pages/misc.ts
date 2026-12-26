import {directory} from '../pilot/common';
import { reviewed } from '../membership/guides';
import { nameHit } from '../find-name';
import { findAnswers, answersHtml, asksJoin, unknownName } from '../site-search';
import { needsHomeScreen, pushOff, pushOn, pushState } from '../push';
import {journal,drawAgenda} from '../pilot/agenda';
import {drawDigest} from '../pilot/digest';
/* 검색 · MY · 로그인/가입 */
import { api } from '../../api';
import { state, login, signup, logout, onChange, forgetSession, refreshMe2, guestFollows, importGuestFollows } from '../state';
import { getLocale } from '../i18n';
import { t } from '../i18n';
import { esc, img, icon, skeletonRows, emptyState, errorState, params, toast } from '../ui';
import { ct } from '../cm-i18n';
import type { CmKey } from '../cm-i18n';
import { when } from '../social';
import { artistName, artistCard, posterCard, ticketRow, newsRow, releaseCard } from '../cards';
import type { ArtistLite, Concert, Release, News } from '../cards';

export async function renderSearch(root: HTMLElement, alive: () => boolean) {
  const q = (params().get('q') || '').trim();
  root.innerHTML = `<div class="task-page task-search">${!q ? `<section class="page-head"><h1>${t('search.go')}</h1></section>` : ''}<label class="task-search-label sr-only" for="searchQuery">${t('search.ph')}</label><form class="bigsearch" id="sForm" role="search">${icon('i-search')}<input id="searchQuery" type="search" name="q" value="${esc(q)}" placeholder="${t('search.ph')}" autocomplete="off" aria-label="${t('search.ph')}"${q ? '' : ' autofocus'}><button class="btn btn-solid">${t('search.go')}</button></form>
    ${q ? `<section class="page-head search-head"><h1>${esc(t('s.title', { q }))}</h1></section>` : ''}${directory(q)}<div id="sBody" aria-busy="true">${skeletonRows(6)}</div></div>`;
  const form = root.querySelector<HTMLFormElement>('#sForm')!;
  form.addEventListener('submit', (e) => { e.preventDefault(); const v = String(new FormData(form).get('q') || '').trim(); if (v) location.hash = `#/search?q=${encodeURIComponent(v)}`; });
  if (!q) {
    (form.querySelector('input') as HTMLInputElement).focus();
    const a = await api(`/api/live/artists?edition=${state.edition}`).catch(() => null);
    if (!alive()) return;
    root.querySelector('#sBody')!.removeAttribute('aria-busy');
    if (!a) {
      root.querySelector('#sBody')!.innerHTML = errorState(t('err.generic'));
      root.querySelector('[data-retry]')?.addEventListener('click', () => renderSearch(root, alive));
      return;
    }
    root.querySelector('#sBody')!.innerHTML = (a.items || []).length ? `<section class="sec"><div class="sec-head"><h2>${t('home.artists')}</h2></div><div class="grid-artists">${(a.items || []).slice(0, 12).map(artistCard).join('')}</div></section>` : emptyState(t('empty.generic'), `<a class="btn btn-line" href="#/artists">${t('my.findArtists')}</a>`);
    return;
  }
  let r: { performers?: string[]; artists: ArtistLite[]; concerts: Concert[]; releases: Release[] };
  try {
    r = await api(`/api/live/search?q=${encodeURIComponent(q)}&edition=${state.edition}`);
  } catch {
    if (!alive()) return;
    root.querySelector('#sBody')!.removeAttribute('aria-busy');
    root.querySelector('#sBody')!.innerHTML = errorState(t('err.generic'));
    root.querySelector('[data-retry]')?.addEventListener('click', () => renderSearch(root, alive));
    return;
  }
  if (!alive()) return;
  const body = root.querySelector<HTMLElement>('#sBody')!;
  body.removeAttribute('aria-busy');
  const jaUi = getLocale() === 'ja';
  /* 팀 카드가 없어도 가입 가이드가 있으면 바로 연결한다 */
  const guides = Object.entries(reviewed).filter(([id, g]) => !r.artists.some((a) => a.id === id) && nameHit(q, [g.name, g.club])).slice(0, 6);
  const performers = r.performers || [];
  /* 다른 이름으로 찾았으면 이어지는 검색도 원래 이름으로 */
  const term = r.artists.length === 1 ? r.artists[0].nameOriginal || r.artists[0].name : performers[0] || q;
  const team = r.artists.length > 0 || guides.length > 0 || performers.length > 0;
  /* 팀 이름이 아닌 질문(「선행이 뭐예요」)은 가이드·FAQ에서 답을 찾는다. 팀을 찾았으면 이름을 뺀 나머지 말로 찾는다 */
  const names = [...r.artists.flatMap((a) => [a.name, a.nameOriginal, a.nameKo, a.nameJa]), ...performers, ...guides.map(([, g]) => g.name)].filter((x): x is string => !!x);
  const found = findAnswers(q, { ja: jaUi, edition: state.edition, names, limit: team ? 3 : 5 });
  const answers = answersHtml(found);
  const one = r.artists.length === 1 ? { id: r.artists[0].id, name: artistName(r.artists[0]) } : !r.artists.length && guides.length === 1 ? { id: guides[0][0], name: guides[0][1].name } : null;
  const direct = one && asksJoin(q) ? `<p class="s-direct"><a class="btn btn-solid" href="#/fanclub/${encodeURIComponent(one.id)}">${esc(one.name)} ${jaUi ? 'の会費と入会方法' : '회비와 가입 방법'}</a></p>` : '';
  const nothing = !team && !r.concerts.length && !r.releases.length;
  /* 알아듣지 못한 말이 섞여 있으면(「스파이에어 팬클럽」) 답과 함께 찾지 못한 팀일 때의 길도 보여 준다 */
  const stranger = unknownName(q, { ja: jaUi, edition: state.edition, names });
  const none = nothing && (!found.length || !!stranger);
  body.innerHTML = `
    ${direct}${team ? '' : answers}
    ${none ? emptyState(found.length ? (jaUi ? `「${stranger}」という名前のアーティスト・公演は見つかりませんでした` : `‘${stranger}’(이)라는 이름의 팀이나 공연은 찾지 못했습니다`) : t('s.none', { q }), `<div class="browse-search-recovery"><p>${getLocale() === 'ja' ? '表記やスペースを変えるか、アーティスト名の一部で検索してください。カテゴリからも探せます。' : '표기나 띄어쓰기를 바꾸거나 아티스트 이름의 일부로 검색해 보세요. 아래 목록에서도 찾아볼 수 있습니다.'}</p><p>${jaUi ? 'Lilacにまだないアーティストかもしれません。公式の入会ページを探す手順を見るか、掲示板で質問できます。' : 'Lilac에 아직 없는 팀일 수 있습니다. 공식 입회 화면을 직접 찾는 순서를 보거나 게시판에 물어볼 수 있습니다.'}</p><nav class="browse-recovery-links s-help" aria-label="${jaUi ? '一覧にないとき' : '목록에 없을 때'}"><a class="btn btn-solid" href="#/guide/fc?at=2">${jaUi ? '公式ページの探し方' : '공식 가입 화면 찾는 순서'}</a><a class="btn btn-line" href="#/community/fanclub/write?tpl=ask">${jaUi ? '掲示板で質問する' : '게시판에 물어보기'}</a></nav><nav class="browse-recovery-links" aria-label="${getLocale() === 'ja' ? '別の探し方' : '다른 탐색 방법'}"><a class="btn btn-line" href="#/artists">${t('s.artists')}</a><a class="btn btn-line" href="#/concerts">${t('s.concerts')}</a><a class="btn btn-line" href="#/releases">${t('s.releases')}</a></nav></div>`) : ''}
    ${r.artists.length ? `<section class="sec"><div class="sec-head"><h2>${t('s.artists')}</h2></div><div class="grid-artists">${r.artists.map(a=>'<div>'+artistCard(a)+'<a class="pl-link" href="#/fanclub/'+encodeURIComponent(a.id)+'">'+t('nav.fanclub')+' →</a></div>').join('')}</div></section>` : ''}
    ${guides.length ? `<section class="sec"><div class="sec-head"><h2>${jaUi ? 'ファンクラブ入会ガイド' : '팬클럽 가입 가이드'}</h2></div>${guides.map(([id, g]) => `<a class="pl-link" href="#/fanclub/${encodeURIComponent(id)}">${esc(g.name)} · ${esc(g.club)} →</a>`).join('')}</section>` : ''}
    ${team ? answers : ''}
    ${performers.length ? `<p class="src-note" data-content-original>${jaUi ? `「${esc(q)}」は ${esc(performers.join(', '))} の別名として検索しました。` : `‘${esc(q)}’을(를) ${esc(performers.join(', '))}의 다른 이름으로 찾았습니다.`}</p>` : ''}
    ${r.concerts.length ? `<section class="sec"><div class="sec-head"><h2>${t('s.concerts')}</h2></div><div class="grid-posters">${r.concerts.map(posterCard).join('')}</div></section>` : ''}
    ${r.releases.length ? `<section class="sec"><div class="sec-head"><h2>${t('s.releases')}</h2></div><div class="grid-squares">${r.releases.map(releaseCard).join('')}</div></section>` : ''}
    ${nothing ? '' : `<section class="sec more-links">
      <a class="btn btn-line" href="#/goods?q=${encodeURIComponent(term)}">${icon('i-bag', 'ic xs')}${t('s.goods')}</a>
      <a class="btn btn-line" href="${r.artists.length === 1 ? `#/artist/${encodeURIComponent(r.artists[0].id)}` : `#/artist/name/${encodeURIComponent(term)}`}">${icon('i-mic', 'ic xs')}${esc(term)} · ${t('a.title')}</a>
    </section>`}`;
}

const followChips = () => state.follows.length ? `<div class="chips">${state.follows.map((f) => `<a class="chip" href="${f.artistId.startsWith('name:') ? `#/artist/name/${encodeURIComponent(f.artistId.slice(5))}` : `#/artist/${encodeURIComponent(f.artistId)}`}">${esc(f.name || f.artistId)}</a>`).join('')}</div>` : emptyState(t('my.noFollows'), `<a class="btn btn-solid" href="#/artists">${t('my.findArtists')}</a>`);
/* 로그인 전에 이 브라우저에서 팔로우한 팀은 사용자가 고를 때만 계정에 더한다 */
function guestImport() {
  const rest = guestFollows().filter((g) => !state.follows.some((f) => f.artistId === g.artistId));
  if (!rest.length) return '';
  const ja = getLocale() === 'ja';
  return `<div class="dg-import"><p>${ja ? `ログイン前にこのブラウザでフォローした${rest.length}組` : `로그인 전에 이 브라우저에서 팔로우한 ${rest.length}팀`}: ${esc(rest.slice(0, 5).map((x) => x.name).join(', '))}</p><button type="button" class="btn btn-line" id="guestImport">${ja ? 'アカウントに追加' : '계정에 추가'}</button></div>`;
}

/* 내가 쓴 글과 댓글 단 글: 답글을 확인하러 돌아오는 자리. 본인에게만 보인다 */
async function drawMyTalk(root: HTMLElement, alive: () => boolean) {
  const box = root.querySelector<HTMLElement>('.my-talk-body');
  if (!box) return;
  const ja = getLocale() === 'ja';
  const load = async () => {
    const r: { posts: TalkRow[]; commented: TalkRow[] } | null = await api('/api/community/activity').catch(() => null);
    if (!alive()) return;
    if (!r) { box.innerHTML = errorState(t('err.generic')); box.querySelector('[data-retry]')?.addEventListener('click', () => void load()); return; }
    const where = (x: TalkRow) => (!x.gallery ? '' : x.gallery.kind === 'general' ? ct(`g.${x.gallery.id}` as CmKey) : x.gallery.artist ? artistName(x.gallery.artist) : '');
    const row = (x: TalkRow) => `<li><a href="#/community/${encodeURIComponent(x.board)}/${x.no}"><b data-content-original>${esc(x.title)}</b><small>${esc([where(x), when(x.at), ja ? `コメント ${x.cmt}` : `댓글 ${x.cmt}`, x.anon ? ct('cmt.anon') : ''].filter(Boolean).join(' · '))}</small>${x.unread ? `<em>${ja ? `新しい返信 ${x.unread}件` : `새 댓글 ${x.unread}개`}</em>` : ''}</a></li>`;
    const part = (title: string, xs: TalkRow[]) => (xs.length ? `<h3>${title}</h3><ul class="my-talk-list">${xs.slice(0, 5).map(row).join('')}</ul>${xs.length > 5 ? `<details class="my-talk-more"><summary>${ja ? `ほか ${xs.length - 5}件` : `${xs.length - 5}개 더 보기`}</summary><ul class="my-talk-list">${xs.slice(5).map(row).join('')}</ul></details>` : ''}` : '');
    box.innerHTML = r.posts.length || r.commented.length
      ? `${part(ja ? '投稿した記事' : '내가 쓴 글', r.posts)}${part(ja ? 'コメントした記事' : '댓글 단 글', r.commented)}<div class="my-push" aria-live="polite"></div>`
      : emptyState(ja ? 'まだ投稿やコメントがありません' : '아직 쓴 글이나 댓글이 없습니다', `<a class="btn btn-line" href="#/community/fanclub/write?tpl=ask">${ja ? '質問を書く' : '질문 쓰기'}</a>`);
    void drawPush(box, alive);
    if (params().get('at') === 'talk') { const s = root.querySelector<HTMLElement>('#myTalk'); s?.scrollIntoView({ block: 'start' }); s?.focus({ preventScroll: true }); }
  };
  await load();
}
/* 새 댓글 알림 켜기. 지원하지 않는 브라우저에서는 되는 방법만 알려 준다 */
async function drawPush(box: HTMLElement, alive: () => boolean) {
  const at = box.querySelector<HTMLElement>('.my-push');
  if (!at) return;
  const ja = getLocale() === 'ja', s = await pushState().catch(() => 'unsupported' as const);
  if (!alive() || !at.isConnected) return;
  const say = (x: string) => `<p class="src-note">${x}</p>`;
  if (s === 'unsupported') {
    at.innerHTML = say(needsHomeScreen()
      ? (ja ? '共有メニューの「ホーム画面に追加」からLilacを開くと、新しいコメントの通知を受け取れます。' : '공유 메뉴에서 「홈 화면에 추가」한 Lilac을 열면 새 댓글 알림을 받을 수 있습니다.')
      : (ja ? '新しい返信はここに表示されます。このブラウザは通知に対応していません。' : '새 댓글은 여기에 표시됩니다. 이 브라우저는 알림을 지원하지 않습니다.'));
    return;
  }
  if (s === 'denied') { at.innerHTML = say(ja ? '通知がブロックされています。ブラウザのサイト設定で許可すると受け取れます。' : '알림이 차단돼 있습니다. 브라우저의 사이트 설정에서 허용하면 받을 수 있습니다.'); return; }
  at.innerHTML = `<button type="button" class="btn btn-line" data-push>${s === 'on' ? (ja ? 'コメント通知をオフにする' : '새 댓글 알림 끄기') : (ja ? '新しいコメントを通知で受け取る' : '새 댓글 알림 받기')}</button>${say(s === 'on' ? (ja ? 'このブラウザに通知します。' : '이 브라우저로 알려 드립니다.') : (ja ? '自分の投稿にコメントが付くと、サイトを閉じていても知らせます。' : '내 글에 댓글이 달리면 사이트를 닫아 두어도 알려 드립니다.'))}`;
  at.querySelector<HTMLButtonElement>('[data-push]')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement; b.disabled = true;
    try { if (s === 'on') await pushOff(); else await pushOn(); }
    catch { toast(ja ? '通知を設定できませんでした。もう一度お試しください。' : '알림을 설정하지 못했습니다. 다시 시도해 주세요.'); }
    if (alive()) { await drawPush(box, alive); box.querySelector<HTMLElement>('[data-push]')?.focus(); }
  });
}
interface TalkRow { board: string; no: number; title: string; at: string; cmt: number; anon?: boolean; replies: number; unread: number; gallery: { id: string; kind: 'general' | 'artist'; artist?: ArtistLite } | null }

export async function renderMy(root: HTMLElement, alive: () => boolean) {
  if (!state.me) {
    root.innerHTML = `<div class="task-page task-my task-guest"><section class="page-head"><h1>${t('my.title')}</h1><p class="lede">${t('my.guest')}</p></section>
      <section class="sec dg" data-digest hidden></section>
      <section class="sec"><div class="sec-head"><h2>${t('my.follows')}</h2><a class="more" href="#/artists">${t('my.findArtists')}${icon('i-chev-r', 'ic xs')}</a></div>${followChips()}</section>
      ${journal()}<div class="auth-cta"><a class="btn btn-solid" href="#/login?next=%2Fmy">${t('auth.login')}</a><a class="btn btn-line" href="#/signup?next=%2Fmy">${t('auth.signup')}</a></div></div>`;
    void drawAgenda(root);void drawDigest(root, alive);return;
  }
  const follows = state.follows;
  root.innerHTML = `<div class="task-page task-my">
    <section class="page-head my-head">${icon('i-profile','ic profile-avatar')}<div><h1>${esc(state.me.name)}</h1><p class="muted">${esc(state.me.email)}</p></div><button class="btn btn-ghost" id="myOut">${t('my.logout')}</button></section>
    ${guestImport()}<section class="sec dg" data-digest hidden></section>
    ${journal()}<section class="sec"><div class="sec-head"><h2>${t('my.follows')}</h2><a class="more" href="#/artists">${t('my.findArtists')}${icon('i-chev-r', 'ic xs')}</a></div>
      ${followChips()}
    </section>
    <section class="sec my-talk" id="myTalk" tabindex="-1"><div class="sec-head"><h2>${getLocale() === 'ja' ? '自分の投稿とコメント' : '내 글과 댓글'}</h2><a class="more" href="#/community">${ct('nav')}${icon('i-chev-r', 'ic xs')}</a></div><div class="my-talk-body">${skeletonRows(2, 'sk-line')}</div></section>
    <section class="sec" id="myLikes"><div class="sec-head"><h2>${ct('mine.likes')}</h2></div><ul class="like-list">${skeletonRows(2, 'sk-line')}</ul></section>
    <section class="sec" id="myTickets"><div class="sec-head"><h2>${t('my.tickets')}</h2></div><ul class="tlist">${skeletonRows(3)}</ul></section>
    <section class="sec" id="myShows"><div class="sec-head"><h2>${t('my.shows')}</h2></div></section>
    <section class="sec" id="myNews"><div class="sec-head"><h2>${t('my.news')}</h2></div></section>
    ${accountHtml()}</div>`;
  void drawAgenda(root);
  void drawDigest(root, alive);
  void drawMyTalk(root, alive);
  root.querySelector('#guestImport')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement; b.disabled = true;
    try { await importGuestFollows(); if (alive()) await renderMy(root, alive); } catch { b.disabled = false; toast(t('err.generic')); }
  });
  bindAccount(root);
  root.querySelector('#myOut')!.addEventListener('click', async () => { try { await logout(); location.hash = '#/'; } catch { toast(document.documentElement.lang === 'ja' ? 'ログアウトできませんでした。もう一度お試しください。' : '로그아웃하지 못했습니다. 다시 시도해 주세요.'); } });
  api('/api/social/mine').then((r: { items: { key: string; kind: 'concert' | 'release' | 'track' | 'fanclub'; ref: string; snap: { title: string; artist?: string; performer?: string; poster?: string; artwork?: string; image?: string; id?: string } }[] }) => {
    if (!alive()) return;
    const box = root.querySelector('#myLikes .like-list');
    if (!box) return;
    const href = (x: typeof r.items[number]) => (x.kind === 'concert' ? `#/e/${encodeURIComponent(x.key)}` : x.kind === 'release' ? `#/release/${encodeURIComponent(x.ref)}` : x.kind === 'fanclub' ? `#/fanclub/${encodeURIComponent(x.ref)}` : `#/track/${encodeURIComponent(x.key)}`);
    box.innerHTML = r.items.length ? r.items.map((x) => `<li><a href="${href(x)}">${img(x.snap.poster || x.snap.artwork || x.snap.image, '', x.kind === 'concert' ? 'poster' : 'square', { ratio: x.kind === 'concert' ? '3/4' : '1/1', initial: x.snap.title })}<span><em>${ct(`kind.${x.kind}`)}</em><b>${esc(x.snap.title)}</b><small>${esc(x.snap.performer || x.snap.artist || '')}</small></span></a></li>`).join('') : `<li class="cm-empty">${ct('mine.none')}</li>`;
  }).catch(() => { if (alive()) { const box = root.querySelector('#myLikes .like-list'); if (box) box.innerHTML = `<li class="cm-empty">${esc(t('err.generic'))}</li>`; } });
  if (!follows.length) {
    ['#myTickets', '#myShows', '#myNews'].forEach((s) => root.querySelector(s)?.remove());
    return;
  }
  const keys = follows.map((f) => ({ id: f.artistId, k: (f.name || f.artistId.replace(/^name:/, '')).normalize('NFKC').toLowerCase().replace(/\s+/g, '') }));
  const mine = (c: Concert) => keys.some((x) => (c.artistId && c.artistId === x.id) || (x.k.length >= 2 && `${c.title} ${c.performer || ''}`.normalize('NFKC').toLowerCase().replace(/\s+/g, '').includes(x.k)));
  const [tk, cs, ...news] = await Promise.all([
    api('/api/live/tickets?edition=all&origin=all').catch(() => ({ items: [] })),
    api('/api/live/concerts?edition=all&scope=all&origin=all').catch(() => ({ items: [] })),
    ...follows.slice(0, 6).map((f) => api(`/api/live/news?edition=${state.edition}&artist=${encodeURIComponent(f.artistId.startsWith('name:') ? f.artistId.slice(5) : f.artistId)}`).catch(() => ({ items: [] }))),
  ]);
  if (!alive()) return;
  const tItems: Concert[] = (tk.items || []).filter(mine);
  const cItems: Concert[] = (cs.items || []).filter(mine);
  const nItems: News[] = news.flatMap((n: { items: News[] }) => (n.items || []).slice(0, 5)).sort((a: News, b: News) => String(b.publishedAt).localeCompare(String(a.publishedAt))).slice(0, 12);
  root.querySelector('#myTickets')!.innerHTML = `<div class="sec-head"><h2>${t('my.tickets')}</h2></div>` + (tItems.length ? `<ul class="tlist">${tItems.map((c) => ticketRow(c)).join('')}</ul>` : emptyState(t('empty.generic')));
  root.querySelector('#myShows')!.innerHTML = `<div class="sec-head"><h2>${t('my.shows')}</h2></div>` + (cItems.length ? `<div class="grid-posters">${cItems.map(posterCard).join('')}</div>` : emptyState(t('a.noShows')));
  root.querySelector('#myNews')!.innerHTML = `<div class="sec-head"><h2>${t('my.news')}</h2></div>` + (nItems.length ? `<ul class="nlist">${nItems.map(newsRow).join('')}</ul>` : emptyState(t('empty.generic')));
}

/* 계정 설정: 이름 · 비밀번호 변경 · 탈퇴 */
/** Authentication endpoints return stable error codes but their messages are Korean. */
export function accountError(ex: unknown, form: string) {
  const ja = getLocale() === 'ja';
  const code = (ex as {code?:string} | null)?.code;
  switch (code) {
    case 'CONFLICT': return ja ? '登録済みのメールアドレスです。ログインしてください。' : '이미 가입된 이메일입니다. 로그인해 주세요.';
    case 'UNAUTHENTICATED':
      if (form === 'login') return ja ? 'メールアドレスまたはパスワードが正しくありません。' : '이메일 또는 비밀번호가 올바르지 않습니다.';
      return ja ? 'もう一度ログインしてください。' : '다시 로그인해 주세요.';
    case 'WRONG_PASSWORD': return ja ? '現在のパスワードが正しくありません。' : '현재 비밀번호가 올바르지 않습니다.';
    case 'WEAK_PASSWORD': return ja ? 'パスワードは8文字以上で入力してください。' : '비밀번호는 8자 이상 입력해 주세요.';
    case 'INVALID_INPUT': return ja ? '入力内容と文字数をご確認ください。' : '입력 내용과 글자 수를 확인해 주세요.';
    case 'RATE_LIMITED': return ja ? '試行回数が多すぎます。しばらくしてからもう一度お試しください。' : '시도 횟수가 많습니다. 잠시 후 다시 시도해 주세요.';
    case 'READ_ONLY_PREVIEW': return ja ? '閲覧専用のため、アカウントを変更できません。' : '읽기 전용 미리보기에서는 계정을 변경할 수 없습니다.';
    case 'PASSWORD_MISMATCH': return ja ? '新しいパスワードが一致しません。' : '새 비밀번호가 서로 다릅니다.';
    default: return ja ? '処理できませんでした。接続を確認し、もう一度お試しください。' : '처리하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.';
  }
}

function accountHtml() {
  const ja = getLocale() === 'ja';
  return `<section class="sec acct" id="myAccount"><div class="sec-head"><h2>${ja ? 'アカウント設定' : '계정 설정'}</h2></div>
    <form class="acct-form" id="acName"><h3><label for="accountName">${ja ? 'ニックネーム' : '닉네임'}</label></h3><div class="acct-row"><input id="accountName" autocomplete="nickname" name="name" maxlength="60" required value="${esc(state.me?.name || '')}" aria-label="${ja ? 'ニックネーム' : '닉네임'}"><button class="btn btn-line">${ja ? '保存' : '저장'}</button></div><p class="form-err" role="alert" tabindex="-1"></p></form>
    <form class="acct-form" id="acPw"><h3>${ja ? 'パスワード変更' : '비밀번호 변경'}</h3>
      <label>${ja ? '現在のパスワード' : '현재 비밀번호'}<input name="current" type="password" autocomplete="current-password" required></label>
      <label>${ja ? '新しいパスワード(8文字以上)' : '새 비밀번호(8자 이상)'}<input name="next" type="password" autocomplete="new-password" minlength="8" required></label>
      <label>${ja ? '新しいパスワード(確認)' : '새 비밀번호 확인'}<input name="next2" type="password" autocomplete="new-password" minlength="8" required></label>
      <p class="form-err" role="alert" tabindex="-1"></p><button class="btn btn-line">${ja ? '変更' : '변경'}</button>
      <p class="muted small">${ja ? '変更すると、この端末以外のログインはすべて解除されます。' : '바꾸면 이 기기 말고 다른 기기의 로그인은 모두 풀립니다.'}</p></form>
    <details class="acct-danger"><summary>${ja ? '退会' : '회원 탈퇴'}</summary>
      <form class="acct-form" id="acDel"><p>${ja ? 'アカウント・ログイン・フォロー・いいね・再生履歴が削除され、元に戻せません。掲示板に書いた投稿とコメントは残ります。' : '계정·로그인·팔로우·좋아요·재생 기록이 지워지고 되돌릴 수 없습니다. 커뮤니티에 쓴 글과 댓글은 남습니다.'}</p>
        <label>${ja ? 'パスワード' : '비밀번호'}<input name="password" type="password" autocomplete="current-password" required></label>
        <p class="form-err" role="alert" tabindex="-1"></p><button class="btn btn-danger">${ja ? '退会する' : '탈퇴하기'}</button></form>
    </details>
  </section>`;
}
function bindAccount(root: HTMLElement) {
  const ja = getLocale() === 'ja';
  const run = (id: string, fn: (f: FormData, form: HTMLFormElement) => Promise<void>) => {
    const form = root.querySelector<HTMLFormElement>(id);
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button')!;
      const err = form.querySelector('.form-err')!;
      if (btn.disabled || !form.reportValidity()) return;
      err.textContent = '';
      btn.disabled = true;
      form.setAttribute('aria-busy', 'true');
      try { await fn(new FormData(form), form); } catch (ex) { err.textContent = accountError(ex,id); (err as HTMLElement).focus(); } finally { btn.disabled = false; form.removeAttribute('aria-busy'); }
    });
  };
  run('#acName', async (f) => {
    await api('/api/me', { method: 'PATCH', body: JSON.stringify({ name: String(f.get('name')).trim() }) });
    await refreshMe2();
    const h = root.querySelector('.my-head h1'); if (h) h.textContent = state.me?.name || '';
    toast(ja ? '保存しました' : '저장했습니다');
  });
  run('#acPw', async (f, form) => {
    if (f.get('next') !== f.get('next2')) throw Object.assign(new Error(), { code: 'PASSWORD_MISMATCH' });
    await api('/api/me/password', { method: 'POST', body: JSON.stringify({ current: f.get('current'), next: f.get('next') }) });
    form.reset();
    toast(ja ? 'パスワードを変更しました' : '비밀번호를 바꿨습니다');
  });
  run('#acDel', async (f) => {
    if (!confirm(ja ? '本当に退会しますか?元に戻せません。' : '정말 탈퇴할까요? 되돌릴 수 없습니다.')) return;
    await api('/api/me', { method: 'DELETE', body: JSON.stringify({ password: f.get('password') }) });
    forgetSession();
    toast(ja ? '退会しました' : '탈퇴했습니다');
    location.hash = '#/';
  });
}

export function renderAuth(root: HTMLElement, mode: 'login' | 'signup') {
  const next = params().get('next') || '/';
  root.innerHTML = `
    <section class="auth task-page task-auth">
      <h1>${t(mode === 'login' ? 'auth.login' : 'auth.signup')}</h1>
      <p class="browse-auth-note" id="authScope">${getLocale() === 'ja' ? 'Lilacのアカウントです。チケット販売・ファンクラブの公式アカウントとは別です。外部サイトのパスワードや認証コードは入力しないでください。' : 'Lilac 계정용 화면입니다. 티켓 판매처·공식 팬클럽 계정과는 별개입니다. 외부 사이트의 비밀번호나 인증 코드는 입력하지 마세요.'}</p>
      <form id="authForm" aria-describedby="authScope">
        ${mode === 'signup' ? `<label>${t('auth.name')}<input name="name" autocomplete="nickname" maxlength="60" required aria-describedby="nameHint authErr"><span class="hint" id="nameHint">${t('auth.name.hint')}</span></label>` : ''}
        <label>${t('auth.email')}<input name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required aria-describedby="authErr"></label>
        <label>${t('auth.pw')}<input name="password" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="8" required aria-describedby="pwHint authErr"><span class="hint" id="pwHint">${t('auth.pw.hint')}</span></label>
        <p class="form-err" id="authErr" role="alert" tabindex="-1"></p>
        <button class="btn btn-solid block">${t(mode === 'login' ? 'auth.login' : 'auth.signup')}</button>
      </form>
      <a class="muted task-auth-alt" href="#/${mode === 'login' ? 'signup' : 'login'}?next=${encodeURIComponent(next)}">${t(mode === 'login' ? 'auth.toSignup' : 'auth.toLogin')}</a>
      <a class="browse-auth-back" href="#/artists">${getLocale() === 'ja' ? 'ログインせずにアーティストを見る' : '로그인 없이 아티스트 둘러보기'}</a>
    </section>`;
  const form = root.querySelector<HTMLFormElement>('#authForm')!;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.querySelector<HTMLButtonElement>('button')!.disabled || !form.reportValidity()) return;
    const f = new FormData(form);
    const err = root.querySelector('#authErr')!;
    err.textContent = '';
    const btn = form.querySelector('button')!;
    btn.disabled = true;
    form.setAttribute('aria-busy', 'true');
    try {
      if (mode === 'login') await login(String(f.get('email')).trim(), String(f.get('password')));
      else await signup(String(f.get('email')).trim(), String(f.get('password')), String(f.get('name')).trim());
      toast(state.me ? (getLocale() === 'ja' ? `${state.me.name}さん、ログインしました` : `${state.me.name}님, 로그인했습니다`) : '');
      location.hash = `#${next.startsWith('/') ? next : '/' + next}`;
    } catch (ex) {
      err.textContent = accountError(ex,mode);
      (err as HTMLElement).focus();
    } finally {
      btn.disabled = false;
      form.removeAttribute('aria-busy');
    }
  });
}

void onChange;
