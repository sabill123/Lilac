import { safeExternal } from './_safety';
import { api } from '../../api';
import { state, buyerCurrency } from '../state';
import { t, getLocale } from '../i18n';
import { esc, icon, img, skeletonRows, skeletonCards, errorState, emptyState, genreLabel, safeImage } from '../ui';
import { artistCard, posterCard, newsRow, goodsCard, followButton, bindFollow, artistName, releaseCard, whenOf, placeOf, concertRegistry } from '../cards';
import type { ArtistLite, Concert, News, Offer, Release } from '../cards';
import '../artist-hub.css';
import { playList, markPlaying, keyOf } from '../player';
import { fanclubSection } from '../fanclub';
import type { Fanclub } from '../fanclub';
import { params } from '../ui';
import type { Track } from '../player';
import { ct } from '../cm-i18n';
import { displayName } from '../fcguide';
import type { CmKey } from '../cm-i18n';
import { nickHtml, when } from '../social';
import { bindMarquee } from '../fx';
import { themeAttrs, themeOf, themeLabel, refineThemeFromPhoto } from '../artist-theme';
import { howtoBox } from './howto';

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

export async function renderArtists(root: HTMLElement, alive: () => boolean) {
  const ed = state.edition;
  root.innerHTML = `<div class="detail-artists">
    <section class="page-head"><h1>${t('a.title')}</h1></section>
    <div id="aMq"></div>
    <div class="toolbar"><label class="find"><input type="search" id="aFind" aria-label="${esc(t('a.find'))}" placeholder="${t('a.find')}" autocomplete="off"></label><span class="count" id="aCount" role="status" aria-live="polite"></span></div>
    <div class="grid-artists" id="aGrid">${skeletonRows(18, 'sk-round')}</div></div>`;
  let items: ArtistLite[] = [];
  try {
    items = (await api(`/api/live/artists?edition=${ed}`)).items || [];
  } catch {
    if (!alive()) return;
    root.querySelector('#aGrid')!.innerHTML = errorState(t('err.generic'));
    root.querySelector('[data-retry]')?.addEventListener('click', () => renderArtists(root, alive));
    return;
  }
  if (!alive()) return;
  /* 차트 순 상위 아티스트가 두 줄로 반대 방향으로 흐른다(affectUI Logo Marquee) — 올리면 멈추고, 끌면 관성으로 */
  const top = items.slice(0, 28);
  if (top.length >= 10) {
    const half = Math.ceil(top.length / 2);
    const chip = (x: ArtistLite) => `<a class="fx-mq-item" href="#/artist/${encodeURIComponent(x.id)}" draggable="false">${x.photo || x.artwork ? `<img src="${esc((x.photo || x.artwork)!)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ini="${esc(x.name.slice(0, 1))}" onerror="var s=document.createElement('span');s.className='fx-mq-ini';s.textContent=this.dataset.ini||'';this.replaceWith(s)">` : `<span class="fx-mq-ini">${esc(x.name.slice(0, 1))}</span>`}${esc(artistName(x))}${x.nameOriginal && x.nameOriginal !== x.name ? `<small>${esc(x.nameOriginal)}</small>` : ''}</a>`;
    const row = (list: ArtistLite[]) => `<div class="fx-mq-row">${list.map(chip).join('')}${list.map(chip).join('').replace(/<a /g, '<a tabindex="-1" aria-hidden="true" ')}</div>`;
    const mq = root.querySelector<HTMLElement>('#aMq')!;
    mq.innerHTML = `<div class="fx-mq" aria-label="${esc(t('home.artists'))}">${row(top.slice(0, half))}${row(top.slice(half))}</div>`;
    const ctl = new AbortController();
    const stop = () => { if (!alive()) { ctl.abort(); } else setTimeout(stop, 2000); };
    stop();
    bindMarquee(mq.querySelector<HTMLElement>('.fx-mq')!, ctl.signal);
  }
  const grid = root.querySelector<HTMLElement>('#aGrid')!;
  const paint = (q = '') => {
    const rows = q ? items.filter((a) => norm(`${a.name} ${a.nameOriginal || ''}`).includes(norm(q))) : items;
    root.querySelector('#aCount')!.textContent = String(rows.length);
    grid.innerHTML = rows.length ? rows.map(artistCard).join('') : emptyState(t('empty.generic'));
  };
  paint();
  root.querySelector<HTMLInputElement>('#aFind')!.addEventListener('input', (e) => paint((e.target as HTMLInputElement).value.trim()));
}

interface Profile {
  id: string | null; name: string; names: string[]; origin: string; originSource: string | null; genre: string | null;
  appleArtistId: number | null; artwork: string | null; photo: { picture?: string; url?: string; fans?: number } | null;
  wiki: { title: string; extract: string; url: string; description: string | null; lang: string } | null;
  links: Record<string, { url: string }> | null; official: string | null; operator: string | null;
  concerts: Concert[];
  fanclub: Fanclub | null;
}

const LINK_LABEL: Record<string, string> = { official: '공식 사이트', x: 'X', twitter: 'X', instagram: 'Instagram', youtube: 'YouTube', spotify: 'Spotify', tiktok: 'TikTok', weverse: 'Weverse', appleMusic: 'Apple Music', apple: 'Apple Music', amazonJp: 'Amazon' };

const AL = (ko: string, ja: string) => (getLocale() === 'ja' ? ja : ko);
type HubSection = 'community' | 'fanclub' | 'shows' | 'releases' | 'news' | 'tracks' | 'about';

/* 아티스트 허브: 사진 중심 머리 → 섹션 바로가기 → 한눈에 보기 → 커뮤니티·팬클럽·공연·발매/굿즈·소식·인기곡·소개.
   다섯 가지 팬 활동(커뮤니티·팬클럽·공연·발매·굿즈)을 먼저 둔다. 사진은 확인한 공식 프로필일 때만 전면 배경으로 쓴다. */
export async function renderArtist(root: HTMLElement, alive: () => boolean, key: { id?: string; name?: string }) {
  const ed = state.edition;
  root.innerHTML = '<div class="artist-hub"><div class="ah-hero is-loading" aria-busy="true"></div><div class="sec">' + skeletonCards(4) + '</div></div>';
  const qs = key.id ? 'id=' + encodeURIComponent(key.id) : 'name=' + encodeURIComponent(key.name || '');
  let p: Profile & { portrait?: { status?: string; imageUrl?: string; sourceUrl?: string } | null };
  try {
    p = await api('/api/live/artist?' + qs + '&edition=' + ed);
    if ((p as unknown as { error?: string }).error) throw new Error('nf');
  } catch {
    if (!alive()) return;
    root.innerHTML = errorState(t('err.generic'));
    root.querySelector('[data-retry]')?.addEventListener('click', () => renderArtist(root, alive, key));
    return;
  }
  const fx = await api('/api/live/fx').catch(() => null);
  if (!alive()) return;
  const name = displayName(p.name, p.names);
  document.title = name + ' · Lilac';
  const followId = p.id || 'name:' + p.name;
  const origin = p.origin === 'jp' || p.origin === 'kr' ? t('a.origin.' + p.origin) : p.origin === 'other' ? t('a.origin.other') : '';
  const links = Object.entries(p.links || {}).filter(([k, v]) => v?.url && LINK_LABEL[k]).slice(0, 7);
  const verified = (p.photo as { provider?: string } | null)?.provider === 'official-profile' && !!safeImage(p.photo?.picture);
  const photo = safeImage(p.photo?.picture) || safeImage(p.artwork) || '';
  const altNames = [...new Set(p.names.filter((n) => n !== p.name && n !== name))].slice(0, 3);
  const community = p.id ? '#/community/' + encodeURIComponent(p.id) : '#/community';
  const joinHelp = p.id ? '#/assist?kind=fanclub&artistId=' + encodeURIComponent(p.id) : '#/fanclub';
  const shows = p.concerts || [];
  shows.forEach((c) => concertRegistry.set(c.id, c));
  const next = shows[0] || null;
  const fc = p.fanclub && p.fanclub.found !== false ? p.fanclub : null;
  const openWin = (fc?.windows || []).filter((w) => !(w as { trade?: boolean }).trade)[0] as { saleType?: string; closesAt?: string } | undefined;
  const sections: [HubSection, string][] = [
    ['community', AL('커뮤니티', 'コミュニティ')], ['fanclub', AL('팬클럽', 'ファンクラブ')], ['shows', AL('공연·티켓', '公演・チケット')],
    ['releases', AL('발매·굿즈', 'リリース・グッズ')], ['news', AL('소식', 'ニュース')], ['tracks', AL('인기곡', '人気曲')],
    ...(p.wiki ? [['about', AL('소개', 'プロフィール')] as [HubSection, string]] : []),
  ];
  const tile = (sec: HubSection, label: string, value: string, sub: string) => '<button type="button" class="ah-tile" data-ah-jump="' + sec + '"><span class="ah-tile-k">' + esc(label) + '</span><b>' + esc(value) + '</b><span class="ah-tile-s">' + esc(sub) + '</span></button>';
  const tiles = [
    tile('shows', AL('다음 공연', '次の公演'), next ? (whenOf(next) || AL('일정 확인', '日程を確認')) : AL('예정 없음', '予定なし'), next ? (placeOf(next) || next.title) : AL('새 공연이 올라오면 여기 먼저 보여요', '新しい公演が出たらここに表示')),
    tile('fanclub', AL('팬클럽', 'ファンクラブ'), openWin ? AL('선행·전용 접수 중', '先行受付中') : fc ? (fc.name || AL('공식 팬클럽', '公式ファンクラブ')) : AL('정보 확인 중', '確認中'), openWin ? (openWin.saleType || '') : AL('가입 조건·회비·팬들이 쓴 가입 방법', '入会条件・会費・ファンの入会レポ')),
    tile('community', AL('커뮤니티', 'コミュニティ'), AL('팬들과 이야기하기', 'ファンと話す'), AL('후기·정보·질문·번역', 'レポ・情報・質問・翻訳')),
  ].join('');
  const themeKey = { id: p.id, name: p.name, names: p.names };
  const thLabel = themeLabel(themeOf(themeKey), getLocale() === 'ja');
  root.innerHTML = '<div class="artist-hub detail-artist"' + themeAttrs(themeKey) + '>'
    + '<section class="ah-hero' + (verified ? ' is-photo' : ' is-soft') + '" aria-labelledby="ahName">'
    + (photo ? '<img class="ah-photo" src="' + esc(photo) + '" alt="' + esc(name) + (verified ? ' · ' + AL('공식 프로필 사진', '公式プロフィール写真') : '') + '" decoding="async" fetchpriority="high" referrerpolicy="no-referrer" data-ah-photo>' : '')
    + '<div class="ah-shade" aria-hidden="true"></div>'
    + '<div class="ah-copy">'
    + (thLabel ? '<p class="ah-th">' + esc(AL(thLabel + ' 테마', thLabel + 'テーマ')) + '</p>' : '')
    + '<p class="ah-kicker">' + esc([origin, genreLabel(p.genre), p.operator].filter(Boolean).join(' · ')) + '</p>'
    + '<h1 id="ahName" data-public-name>' + esc(name) + '</h1>'
    + (altNames.length ? '<p class="ah-alt">' + esc(altNames.join(' · ')) + '</p>' : '')
    + '<div class="ah-actions"><a class="ah-cta" href="' + community + '">' + icon('i-users', 'ic xs') + AL('커뮤니티 가기', 'コミュニティへ') + '</a>'
    + '<a class="ah-sub" href="' + joinHelp + '">' + AL('팬클럽 가입 방법', 'FC入会の方法') + '</a>' + followButton(followId, p.name, 'ah-follow') + '</div>'
    + (links.length ? '<ul class="ah-links">' + links.map(([k, v]) => '<li><a href="' + esc(safeExternal(v.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(k === 'official' && getLocale() === 'ja' ? '公式サイト' : LINK_LABEL[k]) + icon('i-ext', 'ic xs') + '</a></li>').join('') + '</ul>' : '')
    + '</div>'
    + (verified && (p.photo as { sourceUrl?: string } | null)?.sourceUrl ? '<a class="ah-credit" href="' + esc(safeExternal((p.photo as { sourceUrl?: string }).sourceUrl || '')) + '" target="_blank" rel="noopener noreferrer">' + AL('사진: 공식 프로필', '写真：公式プロフィール') + '</a>' : '')
    + '</section>'
    + '<nav class="ah-nav" aria-label="' + esc(AL('아티스트 페이지 메뉴', 'アーティストページのメニュー')) + '"><div class="ah-nav-in">' + sections.map(([k, l], i) => '<button type="button" data-ah-jump="' + k + '"' + (i === 0 ? ' aria-current="true"' : '') + '>' + esc(l) + '</button>').join('') + '</div></nav>'
    + '<div class="ah-body">'
    + '<div class="ah-tiles">' + tiles + '</div>'
    + (p.id ? '<section class="sec ah-sec" id="ah-community"><div class="sec-head"><h2>' + esc(ct('gal', { name })) + '</h2><a class="more" href="' + community + '">' + ct('art.galleryGo') + icon('i-chev-r', 'ic xs') + '</a></div><div class="ar-gal">' + skeletonRows(4, 'sk-line') + '</div></section>' : '')
    + '<section class="sec ah-sec" id="ah-fanclub">' + (fanclubSection(p.fanclub, { id: p.id, name: p.name, photo }, fx) || '<div class="sec-head"><h2>' + AL('공식 팬클럽', '公式ファンクラブ') + '</h2></div>' + emptyState(AL('확인된 공식 팬클럽 정보가 아직 없어요. 공식 사이트에서 확인해 주세요.', '確認済みの公式ファンクラブ情報はまだありません。公式サイトでご確認ください。'))) + '</section>'
    + '<div class="ah-howto">' + howtoBox({ id: p.id, name: p.name, origin: p.origin }, fc?.name || null) + '</div>'
    + '<section class="sec ah-sec" id="ah-shows"><div class="sec-head"><h2>' + t('a.shows') + '</h2><a class="more" href="#/concerts">' + AL('전체 공연', 'すべての公演') + icon('i-chev-r', 'ic xs') + '</a></div>' + (shows.length ? '<div class="grid-posters ah-posters">' + shows.map(posterCard).join('') + '</div>' : emptyState(t('a.noShows'))) + '</section>'
    + '<section class="sec ah-sec" id="ah-releases"><div class="sec-head"><h2>' + AL('발매·굿즈', 'リリース・グッズ') + '</h2><a class="more" href="#/goods?q=' + encodeURIComponent(p.names.find((n) => /[A-Za-z]/.test(n)) || p.name) + '">' + t('more') + icon('i-chev-r', 'ic xs') + '</a></div><div class="ah-releases" id="arReleases">' + skeletonRows(2, 'sk-square') + '</div><h3 class="ah-sub-h">' + t('a.goods') + '</h3><div class="grid-goods" id="arGoods">' + skeletonRows(4, 'sk-square') + '</div></section>'
    + '<div class="split"><section class="sec ah-sec" id="ah-news"><div class="sec-head"><h2>' + t('a.news') + '</h2></div><div id="arNews"><ul class="nlist">' + skeletonRows(5) + '</ul></div></section>'
    + '<section class="sec ah-sec" id="ah-tracks"><div class="sec-head"><h2>' + t('a.tracks') + '</h2></div><div id="arTracks"><ol class="clist compact">' + skeletonRows(6, 'sk-line') + '</ol></div></section></div>'
    + (p.wiki ? '<section class="sec ah-sec about" id="ah-about"><div class="sec-head"><h2>' + t('a.about') + '</h2></div><p>' + esc(p.wiki.extract) + '</p><a class="muted small" href="' + esc(safeExternal(p.wiki.url)) + '" target="_blank" rel="noopener noreferrer">' + t('a.wiki') + icon('i-ext', 'ic xs') + '</a></section>' : '')
    + '</div></div>';
  bindFollow(root);
  refineThemeFromPhoto(root.querySelector<HTMLElement>('.artist-hub'), photo);
  // 사진을 못 불러오면 빈 배경 대신 글자만 보이는 간결한 머리로 바꾼다
  root.querySelector<HTMLImageElement>('[data-ah-photo]')?.addEventListener('error', (e) => { const im = e.currentTarget as HTMLImageElement; im.closest('.ah-hero')?.classList.replace('is-photo', 'is-soft'); im.remove(); }, { once: true });

  // 섹션 바로가기: 해시 경로를 바꾸지 않고 스크롤한다. 보고 있는 섹션을 표시한다.
  const nav = root.querySelector<HTMLElement>('.ah-nav');
  const jump = (k: string) => { const el = root.querySelector<HTMLElement>('#ah-' + k); if (!el) return; const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); };
  root.querySelectorAll<HTMLButtonElement>('[data-ah-jump]').forEach((b) => b.addEventListener('click', () => jump(b.dataset.ahJump || '')));
  if (nav && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((x, y) => x.boundingClientRect.top - y.boundingClientRect.top)[0];
      if (!vis) return;
      const k = (vis.target as HTMLElement).id.slice(3);
      nav.querySelectorAll<HTMLButtonElement>('[data-ah-jump]').forEach((b) => { if (b.dataset.ahJump === k) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    }, { rootMargin: '-140px 0px -60% 0px' });
    root.querySelectorAll('.ah-sec').forEach((x) => io.observe(x));
    const watch = () => { if (!alive() || !root.contains(nav)) io.disconnect(); else setTimeout(watch, 2000); };
    watch();
  }
  if (params().get('fc')) root.querySelector('#ah-fanclub')?.scrollIntoView({ block: 'start' });

  if (p.id) {
    const gid = p.id;
    api('/api/community/b/' + encodeURIComponent(gid) + '?page=1').then((r: { items: { no: number; head: string; title: string; nick: string; anon: boolean; tag: string | null; at: string; up: number; cmt: number; views: number }[] }) => {
      if (!alive()) return;
      const box = root.querySelector('#ah-community .ar-gal');
      if (!box) return;
      const rows = (r.items || []).slice(0, 6);
      box.innerHTML = (rows.length ? '<ul class="mini-list">' + rows.map((x) => '<li><a href="#/community/' + encodeURIComponent(gid) + '/' + Number(x.no) + '"><span class="mh">' + esc(ct(('h.' + x.head) as CmKey)) + '</span><span class="mt">' + esc(x.title) + '</span>' + (x.cmt ? '<em class="rc">[' + Number(x.cmt) + ']</em>' : '') + '</a>' + nickHtml(x) + '<time>' + esc(when(x.at)) + '</time></li>').join('') + '</ul>' : '<p class="cm-empty">' + ct('art.galleryEmpty') + '</p>') + '<p class="ar-gal-act"><a class="btn btn-solid sm" href="#/community/' + encodeURIComponent(gid) + '/write">' + icon('i-pen', 'ic xs') + ct('gal.write') + '</a></p>';
    }).catch(() => { if (alive()) { const box = root.querySelector('#ah-community .ar-gal'); if (box) box.innerHTML = emptyState(t('err.generic')); } });
  }

  // 발매: 이 아티스트로 확정된 발매만(이름이 비슷한 다른 아티스트는 넣지 않는다)
  api('/api/live/releases?edition=' + (ed === 'all' ? 'all' : ed) + '&limit=60').then((r: { items: Release[] }) => {
    if (!alive()) return;
    const box = root.querySelector('#arReleases');
    if (!box) return;
    const mine = (r.items || []).filter((x) => p.id && (x as Release & { artistId?: string }).artistId === p.id).slice(0, 6);
    box.innerHTML = mine.length ? '<div class="v2-grid h-releases">' + mine.map(releaseCard).join('') + '</div>' : '<p class="ah-empty-line">' + AL('최근 발매 기록이 없어요. 아래 굿즈 검색에서 판매처를 비교할 수 있어요.', '最近のリリース記録はありません。下のグッズ検索で販売店を比較できます。') + '</p>';
  }).catch(() => { if (alive()) { const box = root.querySelector('#arReleases'); if (box) box.innerHTML = emptyState(t('err.generic')); } });

  // 인기곡 — 목록 아티스트는 저장된 카탈로그, 아니면 Apple 검색
  const term = p.names.find((n) => /[A-Za-z぀-ヿ一-龯]/.test(n)) || p.name;
  const tracksP = (p.id ? api('/api/artist/' + encodeURIComponent(p.id) + '/tracks').then((r) => r.popular || []) : Promise.reject())
    .catch(() => api('/api/catalog/search?term=' + encodeURIComponent(term) + '&country=' + (p.origin === 'kr' ? 'kr' : 'jp') + '&limit=12').then((r) => (r.tracks || []).filter((x: Track) => norm(x.artist).includes(norm(term)) || p.names.some((n) => norm(x.artist) === norm(n)))))
    .catch(() => []);
  tracksP.then((list: (Track & { album?: string })[]) => {
    if (!alive()) return;
    const box = root.querySelector('#arTracks');
    if (!box) return;
    const tracks: Track[] = list.slice(0, 10).map((x) => ({ title: x.title, artist: x.artist || p.name, artwork: x.artwork, preview: x.preview, appleUrl: x.appleUrl }));
    box.innerHTML = tracks.length ? '<ol class="clist compact">' + tracks.map((tr, i) => '<li class="crow" data-track-key="' + esc(keyOf(tr)) + '"><span class="crow-rank">' + (i + 1) + '</span><button class="crow-art" data-content-original-label translate="no" data-play="' + i + '" aria-label="' + esc(tr.title) + '">' + img(tr.artwork, tr.title, 'square', { ratio: '1/1' }) + '<span class="crow-play">' + icon('i-play') + '</span><span class="crow-eq"><i></i><i></i><i></i></span></button><div class="crow-main"><b data-content-original-work translate="no">' + esc(tr.title) + '</b><span>' + esc(tr.artist) + '</span></div></li>').join('') + '</ol>' : emptyState(t('empty.generic'));
    box.querySelectorAll<HTMLElement>('[data-play]').forEach((b) => b.addEventListener('click', () => playList(tracks, Number(b.dataset.play))));
    markPlaying();
  });

  api('/api/live/news?edition=' + ed + '&artist=' + encodeURIComponent(p.id || p.name)).then((r: { items: News[] }) => {
    if (!alive()) return;
    const items = (r.items || []).slice(0, 6);
    const box = root.querySelector('#arNews'); if (!box) return;
    box.innerHTML = items.length ? '<ul class="nlist">' + items.map(newsRow).join('') + '</ul>' : emptyState(t('empty.generic'));
  }).catch(() => { if (alive()) { const box = root.querySelector('#arNews'); if (box) box.innerHTML = emptyState(t('err.generic')); } });

  const goodsQ = p.names.find((n) => /[A-Za-z]/.test(n)) || p.name;
  const market = p.origin === 'kr' ? 'jp' : 'kr';
  Promise.all([api('/api/live/goods?q=' + encodeURIComponent(goodsQ) + '&market=' + (ed === 'all' ? market : ed)), api('/api/live/fx').catch(() => null)]).then(([r, fx2]: [{ items: Offer[] }, { jpyKrw?: number } | null]) => {
    if (!alive()) return;
    const items = (r.items || []).slice(0, 8);
    const box = root.querySelector('#arGoods'); if (!box) return;
    box.innerHTML = items.length ? items.map((g) => goodsCard(g, fx2, buyerCurrency())).join('') : emptyState(t('g.noResult'));
  }).catch(() => { if (alive()) { const box = root.querySelector('#arGoods'); if (box) box.innerHTML = emptyState(t('err.generic')); } });
}
