/* #/howto/:direction?topic=…&kind=… : 공식 안내와 외부 기록을 구분한다. */
import { state } from '../state';
import { getLocale } from '../i18n';
import { esc, icon, safeHref } from '../ui';
import { CHECKED, TOPICS, artistQueries, searchLinks, sourcesFor, sourcesForArtist } from '../howto-data';
import type { Dir, HowtoSource, SourceKind, Topic } from '../howto-data';

const ja = () => getLocale() === 'ja';
const L = (ko: string, j: string) => (ja() ? j : ko);
const KIND: Record<SourceKind, { ko: string; ja: string }> = {
  youtube: { ko: '유튜브', ja: 'YouTube' },
  blog: { ko: '블로그', ja: 'ブログ' },
  note: { ko: 'note', ja: 'note' },
  site: { ko: '정보 사이트', ja: '情報サイト' },
  official: { ko: '공식 안내', ja: '公式案内' },
};
const LANG = { ko: { ko: '한국어', ja: '韓国語' }, ja: { ko: '일본어', ja: '日本語' }, en: { ko: '영어', ja: '英語' } };
const fmtDate = (d?: string) => d ? d.replace(/-/g, '.') : '';
const isOld = (d?: string) => !!d && Date.now() - Date.parse(d) > 1000 * 60 * 60 * 24 * 550;
const ext = 'target="_blank" rel="noopener noreferrer nofollow ugc"';

export function sourceCard(s: HowtoSource) {
  const k = KIND[s.kind];
  const href = safeHref(s.url, false);
  if (!href) return '';
  const site = new URL(href).hostname.replace(/^(www[.]|m[.])/,'');
  return `<li><a class="src is-${s.kind}" href="${esc(href)}" ${ext}>
    <span class="src-type">${esc(L(k.ko,k.ja))}</span>
    <span class="src-copy"><b lang="${s.lang}">${esc(s.title)}</b>
    <small>${esc(s.by)} · ${esc(site)} · ${esc(L(LANG[s.lang].ko, LANG[s.lang].ja))}${s.date ? ` · <time datetime="${esc(s.date)}">${esc(fmtDate(s.date))}</time>${isOld(s.date) ? ` · <em>${L('오래된 글','古い記事')}</em>` : ''}` : ''}</small></span>
    ${icon('i-ext','ic xs src-x')}
  </a></li>`;
}

const sortSources = (xs: HowtoSource[]) => xs.slice().sort((a, b) => Number(b.kind === 'official') - Number(a.kind === 'official') || (b.date || '').localeCompare(a.date || ''));

function searchRow(q: string, lang: 'ko' | 'ja') {
  const links = searchLinks(q, lang);
  if (!links.length) return '';
  return `<div class="sq"><span class="sq-q">${icon('i-search', 'ic xs')}${esc(q)}</span><span class="sq-l">${links.map((x) => `<a href="${esc(x.url)}" ${ext}>${esc(L(x.label.ko, x.label.ja))}</a>`).join('')}</span></div>`;
}

function searches(tp: Topic) {
  const first = ja() ? 'ja' : 'ko', other = ja() ? 'ko' : 'ja';
  return [...tp.queries[first].map(q=>searchRow(q,first)), ...tp.queries[other].map(q=>searchRow(q,other))].join('');
}

export async function renderHowto(root: HTMLElement, alive: () => boolean, sub?: string) {
  if (!alive()) return;
  const dir: Dir = sub === 'jp2kr' || sub === 'kr2jp' ? sub : state.edition === 'jp' ? 'jp2kr' : 'kr2jp';
  const topics = TOPICS.filter(x=>x.dir===dir);
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const topic = topics.find(x=>x.id===params.get('topic')) || topics[0];
  const title = L('가입·예매 자료실','入会・チケット情報');
  document.title = `${L(topic.title.ko,topic.title.ja)} · ${title} · Lilac`;
  const all = sortSources(sourcesFor(dir,topic.id));
  const groups = [['all',L('전체','すべて')],['official',L('공식','公式')],['blog',L('글','記事')],['youtube',L('영상','動画')]];
  const group = (s: HowtoSource) => ['note','site'].includes(s.kind) ? 'blog' : s.kind;
  const available = groups.filter(([k])=>k==='all' || all.some(s=>group(s)===k));
  const kind = available.find(([k])=>k===params.get('kind'))?.[0] || 'all';
  const rows = all.filter(s=>kind==='all' || group(s)===kind);
  const to = (id:string,k='all')=> `#/howto/${dir}?topic=${id}${k==='all'?'':'&amp;kind='+k}`;
  const current = (active:boolean)=>active ? 'aria-current="page"' : '';
  root.innerHTML = `<div class="page hw">
    <header class="hw-heading"><h1>${title}</h1>
      <nav class="hw-dir" aria-label="${L('공연 국가','公演国')}"><a ${current(dir==='kr2jp')} href="#/howto/kr2jp">${L('한국에서 일본으로','韓国から日本へ')}</a><a ${current(dir==='jp2kr')} href="#/howto/jp2kr">${L('일본에서 한국으로','日本から韓国へ')}</a></nav>
    </header>
    <div class="hw-body">
      <nav class="hw-index" aria-label="${L('주제','トピック')}">${topics.map(x=>`<a href="${to(x.id)}" ${current(topic===x)}>${esc(L(x.title.ko,x.title.ja))}${icon('i-chev-r','ic xs')}</a>`).join('')}</nav>
      <div class="hw-results">
        <div class="hw-filters"><nav aria-label="${L('자료 종류','種類')}">${available.map(([k,label])=>`<a ${current(k===kind)} href="${to(topic.id,k)}">${label}</a>`).join('')}</nav>
        <span>${L('링크 확인','リンク確認')} ${CHECKED.replace(/-/g,'.')}</span></div>
        <ul class="src-list">${rows.map(sourceCard).join('')}</ul>
        <div class="hw-related">${topic.inside.map(x=>`<a href="${esc(x.href)}">${esc(L(x.ko,x.ja))}${icon('i-chev-r','ic xs')}</a>`).join('')}</div>
        <details class="hw-details"><summary>${L('블로그·카페·영상 검색','ブログ・動画を検索')}</summary>${searches(topic)}</details>
        <details class="hw-details"><summary>${L('가입·예매 전 확인 사항','申込前の注意点')}</summary><p>${esc(L(topic.pain.ko,topic.pain.ja))}</p><p>${L('절차가 바뀔 수 있습니다. 신청 전 공식 공지를 확인하세요.','手続きが変わる場合があります。申込前に公式のお知らせをご確認ください。')}</p></details>
        <a class="hw-write" href="#/community/${topic.id==='fc'?'fanclub':'ticket'}/write">${icon('i-pen','ic xs')}${L('후기 쓰기','体験談を投稿')}</a>
      </div>
    </div>
  </div>`;
}

/* 아티스트 화면에 붙이는 상자: 그 아티스트의 가입·예매 방법을 팬 글에서 찾는 창구 */
export function howtoBox(a: { id?: string | null; name: string; nameKo?: string | null; nameJa?: string | null; origin?: string | null }, fanclub?: string | null, { compact = false, officialOnly = false } = {}) {
  /* 가입 가이드 안에서는 공식 자료만 보여 준다. 개인 글과 후기 검색은 자료실·게시판에 둔다 */
  const own = a.id ? sortSources(sourcesForArtist(a.id)).filter((x) => !officialOnly || x.kind === 'official').slice(0, compact ? 2 : 4) : [];
  const qs = artistQueries(a, fanclub);
  const mine = qs.filter((x) => x.lang === (ja() ? 'ja' : 'ko')).slice(0, compact ? 1 : 2);
  const other = qs.filter((x) => x.lang !== (ja() ? 'ja' : 'ko')).slice(0, 1);
  const dir = a.origin === 'kr' ? 'jp2kr' : 'kr2jp';
  return `<section class="hwb${compact ? ' is-compact' : ''}" aria-label="${esc(L('가입·예매 자료', '入会・チケット情報'))}">
    <div class="hwb-head"><h2>${esc(L('가입·예매 자료', '入会・チケット情報'))}</h2><a class="more" href="#/howto/${dir}">${esc(L('전체 보기', 'すべて見る'))}</a></div>
    ${own.length ? `<ul class="src-list">${own.map(sourceCard).join('')}</ul>` : ''}
    ${officialOnly ? '' : `<details class="hw-details" ${own.length ? '' : 'open'}><summary>${L('관련 글 검색','関連記事を検索')}</summary>${[...mine, ...other].map(x=>searchRow(x.q,x.lang)).join('')}</details>`}
    ${a.id && !compact ? `<a class="hwb-board" href="#/community/${encodeURIComponent(a.id)}?head=info">${icon('i-users', 'ic xs')}${esc(L('게시판 정보글', '掲示板の情報投稿'))}${icon('i-chev-r', 'ic xs')}</a>` : ''}
  </section>`;
}
