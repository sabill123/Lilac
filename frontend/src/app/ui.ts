/* 화면 조각·서식 도우미 */
import { t, getLocale } from './i18n';

export const esc = (s: unknown) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const icon = (id: string, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

/* HTML escaping does not make a URL safe. Preserve in-app fragments and root assets. */
export function safeHref(value: unknown, internal = true): string {
  if (typeof value !== 'string' || !value || /[\u0000-\u0020\u007f\\]/.test(value)) return '';
  if (internal && (value.startsWith('#') || /^\/(?!\/)/.test(value))) return value;
  try { const u = new URL(value); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}
export function safeImage(value: unknown): string {
  if (typeof value === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
  const u = safeHref(value);
  return u.startsWith('#') ? '' : u;
}

/* 화면에 그릴 크기에 맞는 사진 주소. 원본이 최대 12,000px·26MB라 그대로 걸면 휴대폰 데이터를 수십 MB 쓴다.
   Deezer·Apple 은 주소에 크기가 있고, 공식 사이트 사진은 우리 API가 줄인다. 실패하면 호출한 쪽이 원본으로 돌아간다. */
const PHOTO_W = [160, 480, 960, 1600];
const NO_THUMB = /(^|\.)(pia\.jp|eplus\.jp|eplus\.co\.jp|interpark\.com|melon\.co\.kr|aladin\.co\.kr|hmv\.co\.jp|ktown4u\.com|wikimedia\.org|yanolja\.com|nol-universe\.com|yes24\.com|toast\.com|l-tike\.com)$/i;
export function photoSrc(value: unknown, width: number): string {
  const src = safeImage(value);
  if (!/^https:/.test(src)) return src;
  const w = PHOTO_W.find((x) => x >= width) || 1600;
  const host = new URL(src).hostname;
  if (/(^|\.)dzcdn\.net$/.test(host)) return src.replace(/\/\d+x\d+-/, `/${Math.min(w <= 160 ? 250 : w <= 480 ? 500 : 1000, 1000)}x${Math.min(w <= 160 ? 250 : w <= 480 ? 500 : 1000, 1000)}-`);
  if (/(^|\.)mzstatic\.com$/.test(host) || NO_THUMB.test(host)) return src;
  return `/api/live/img?w=${w}&u=${encodeURIComponent(src)}`;
}
/** 줄인 사진이 안 오면 원본으로 한 번만 되돌린다 */
export const photoFallback = (value: unknown, thumb: string) => { const o = safeImage(value); return o && o !== thumb ? ` data-original="${esc(o)}"` : ''; };
export const PHOTO_ERROR = "if(this.dataset.original){this.src=this.dataset.original;this.removeAttribute('data-original')}else this.remove()";

const WD = { ko: ['일', '월', '화', '수', '목', '금', '토'], ja: ['日', '月', '火', '水', '木', '金', '土'] };

/* 'YYYY-MM-DD' 는 현지(KST/JST 동일) 날짜로 해석 */
function parseDay(d: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [y, m, dd] = d.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, dd));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== dd) return null;
  return { y, m, d: dd, wd: new Date(Date.UTC(y, m - 1, dd)).getUTCDay() };
}

export function fmtDay(d: string | null | undefined, { year = false } = {}) {
  if (!d) return '';
  const p = parseDay(d);
  if (!p) return '';
  const w = WD[getLocale()][p.wd];
  const nowY = new Date().getFullYear();
  const y = year || p.y !== nowY ? `${p.y}.` : '';
  return getLocale() === 'ja' ? `${y ? p.y + '/' : ''}${p.m}/${p.d}(${w})` : `${y}${p.m}.${p.d}(${w})`;
}

export function fmtRange(a?: string | null, b?: string | null) {
  if (!a) return '';
  if (!b || b === a) return fmtDay(a);
  return [fmtDay(a), fmtDay(b)].filter(Boolean).join(getLocale() === 'ja' ? '〜' : ' ~ ');
}

/* ISO(+09:00) → 'M.D(요일) HH:mm' (한국·일본 모두 UTC+9) */
export function fmtDateTime(iso?: string | null) {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const k = new Date(ms + 9 * 3600e3);
  const day = `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, '0')}-${String(k.getUTCDate()).padStart(2, '0')}`;
  const hm = `${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
  return `${fmtDay(day)} ${hm}`;
}

/* ISO → 'HH:mm' (일정표처럼 날짜를 따로 보여 줄 때) */
export function fmtTime(iso?: string | null) {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const k = new Date(ms + 9 * 3600e3);
  return `${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
}

/* 티켓 시각 기준 = 서버시계. main이 setTicketTimeSource(() => sharedServerClock().now())로 주입한다.
   주입 전·미동기 상태에서는 null — 사용자 PC 시계(Date.now)로 대체해 오픈/마감을 단정하지 않는다. */
let ticketTimeSource: (() => number | null) | null = null;
/* 접수 여부를 계산하기 전에 서버 시각을 기다린다. 링크로 바로 들어오면 시각을 받기 전에 화면이 그려져 접수 중인 선행이 「미확인」으로 남았다. 못 받으면 기다리다 그대로 진행한다 */
let ticketSync: (() => Promise<unknown>) | null = null;
export const setTicketTimeSync = (fn: () => Promise<unknown>) => { ticketSync = fn; };
export async function ticketTimeReady(ms = 4000) {
  if (ticketNow() !== null || !ticketSync) return;
  await Promise.race([ticketSync().catch(() => null), new Promise((r) => setTimeout(r, ms))]);
}
export function setTicketTimeSource(fn: (() => number | null) | null) { ticketTimeSource = fn; }
export function ticketNow(): number | null {
  try { const n = ticketTimeSource?.(); return typeof n === 'number' && Number.isFinite(n) ? n : null; } catch { return null; }
}
/** 시간대(Z 또는 ±HH:MM)가 명시된 시각만 절대 시각으로 인정. 날짜만 있거나 시간대가 없으면 null(추측 금지). */
export function ticketInstant(iso?: string | null): number | null {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso.trim())) return null;
  const ms = Date.parse(iso.trim().replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isFinite(ms) ? ms : null;
}
export function clockPendingLabel() { return getLocale() === 'ja' ? 'サーバー時刻を同期中' : '서버 시간 동기화 중'; }
/** t(key, { t: until }) 래핑. 미동기면 래핑 없이 동기화 문구만(‘동기화 중 후 오픈’ 같은 문장 방지). */
/* 경계가 지난 뒤에는 '{t} 후 오픈'에 '오픈됨'을 끼워 넣지 않고, 키별로 지난 상태 문구를 그대로 돌려준다. */
const PASSED_KEY: Record<string, string> = { 'c.soon': 'c.openedAgo', 'c.closes': 'st.closed', 'c.closesAt': 'st.closed' };
export function untilText(key: string, iso?: string | null, now: number | null = ticketNow()) {
  const at = ticketInstant(iso);
  if (at == null) return '';
  if (now == null) return clockPendingLabel();
  if (at - now <= 0) return PASSED_KEY[key] ? t(PASSED_KEY[key]) : '';
  return t(key, { t: until(iso, now) });
}

export function until(iso?: string | null, now: number | null = ticketNow()) {
  if (!iso) return '';
  const at = ticketInstant(iso);
  if (at == null) return '';
  if (now == null) return clockPendingLabel();
  const diff = at - now;
  const ja = getLocale() === 'ja';
  if (diff <= 0) return t('c.openedAgo');
  if (diff < 60e3) { const sec = Math.ceil(diff / 1e3); return ja ? `${sec}秒` : `${sec}초`; } // 1분 미만은 초 단위(기존 '0분' 방지)
  const m = Math.ceil(diff / 60e3);
  if (m < 60) return ja ? `${m}分` : `${m}분`;
  const h = Math.floor(m / 60);
  if (h < 48) return ja ? `${h}時間` : `${h}시간`;
  const d = Math.floor(h / 24);
  return ja ? `${d}日` : `${d}일`;
}

export function ddayOf(day?: string | null, now: number | null = ticketNow()) {
  if (!day || !parseDay(day)) return '';
  if (now == null) return ''; // 서버시계 미동기면 D-day를 숨긴다(로컬 시계 대체 금지)
  const today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  const utc = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
  const n = Math.round((utc(day) - utc(today)) / 864e5);
  if (n === 0) return t('c.dday.today');
  return n > 0 ? `D-${n}` : '';
}

export function ago(iso?: string | null) {
  if (!iso) return '';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  const ja = getLocale() === 'ja';
  if (!Number.isFinite(s)) return '';
  if (s < 90) return ja ? 'たった今' : '방금';
  const m = Math.round(s / 60);
  if (m < 60) return ja ? `${m}分前` : `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return ja ? `${h}時間前` : `${h}시간 전`;
  const d = Math.round(h / 24);
  if (d < 30) return ja ? `${d}日前` : `${d}일 전`;
  return iso.slice(0, 10);
}

export function money(v: number | null | undefined, cur: string) {
  if (v == null || !Number.isFinite(v)) return '';
  if (cur === 'KRW') return `₩${Math.round(v).toLocaleString('ko-KR')}`;
  if (cur === 'JPY') return `¥${Math.round(v).toLocaleString('ja-JP')}`;
  if (cur === 'USD') return `$${v.toFixed(2)}`;
  return /^[A-Z]{3}$/.test(cur) ? `${v} ${cur}` : String(v);
}

export function convert(v: number | null | undefined, from: string, to: string, fx: { jpyKrw?: number } | null) {
  if (v == null || !fx?.jpyKrw || from === to) return null;
  if (from === 'JPY' && to === 'KRW') return v * fx.jpyKrw;
  if (from === 'KRW' && to === 'JPY') return v / fx.jpyKrw;
  return null;
}

/* 환산가는 영수증이 아니라 감을 잡는 숫자 — 원화는 백 원, 엔화는 십 엔 단위로, 화면 전체에서 한 가지 표기로 */
export function approxMoney(v: number | null | undefined, from: string, to: string, fx: { jpyKrw?: number } | null) {
  const c = convert(v, from, to, fx);
  if (!c) return '';
  if (to === 'KRW') return t('fx.approxKrw', { v: (Math.round(c / 100) * 100).toLocaleString('ko-KR') });
  if (to === 'JPY') return t('fx.approxJpy', { v: (Math.round(c / 10) * 10).toLocaleString('ja-JP') });
  return '';
}

/* 이미지 — 핫링크 차단을 피하려 referrer 없이. 실패하면 이니셜 판으로 바꾼다 */
/* 상태는 항상 바깥 .media 의 data-media-state: missing(주소 없음·안전하지 않음) → loading → loaded | error(모든 주소 실패).
   alternates: 같은 대상의 "이미 있는" 다른 주소(예: 큰 사진 실패 → 같은 출처의 중간 크기)만. 주소를 만들어 내지 않는다. 최대 2개 */
const MEDIA_LOAD = "this.parentElement&&this.parentElement.setAttribute('data-media-state','loaded')";
const MEDIA_ERROR = "var p=this.parentElement,a=(this.getAttribute('data-alt')||'').split(' ').filter(Boolean);if(a.length){this.setAttribute('data-alt',a.slice(1).join(' '));p&&p.setAttribute('data-media-state','loading');this.src=a[0]}else{if(p){p.classList.add('is-empty');p.setAttribute('data-media-state','error')}this.remove()}";
export function img(src: string | null | undefined, alt: string, cls = '', { ratio = '', initial = '', text = false, cover = null as null | { title: string; sub?: string }, alternates = [] as (string | null | undefined)[], w = 0 } = {}) {
  const label = (initial || alt || '·').trim();
  /* 재킷이 없을 때 회색 상자에 글자 하나 대신, 제목·아티스트로 만든 표지(레코드 가게 임시 슬리브처럼) */
  const fallback = cover
    ? `<span class="ph ph-cover" aria-hidden="true"><b>${esc(cover.title)}</b><span>${esc(cover.sub || '')}</span></span>`
    : text
    ? `<span class="ph ph-text" aria-hidden="true">${esc(label.length > 28 ? label.slice(0, 27) + '…' : label)}</span>`
    : `<span class="ph" aria-hidden="true">${esc(label.slice(0, 1).toUpperCase())}</span>`;
  const alts = [...new Set((Array.isArray(alternates) ? alternates : []).map(safeImage).filter(Boolean))];
  src = safeImage(src) || alts.shift() || '';
  if (w && src) { const small = photoSrc(src, w); if (small !== src) { alts.unshift(src); src = small; } }
  if (!src) return `<span class="media ${cls} is-empty" data-media-state="missing" ${ratio ? `style="aspect-ratio:${ratio}"` : ''}>${fallback}</span>`;
  const rest = alts.filter((u) => u !== src && !/\s/.test(u)).slice(0, 2);
  return `<span class="media ${cls}" data-media-state="loading" ${ratio ? `style="aspect-ratio:${ratio}"` : ''}><img src="${esc(src)}" alt="${esc(alt)}"${rest.length ? ` data-alt="${esc(rest.join(' '))}"` : ''} loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="${MEDIA_LOAD}" onerror="${MEDIA_ERROR}">${fallback}</span>`;
}

export function skeletonRows(n = 4, cls = 'sk-row') {
  return Array.from({ length: n }, () => `<div class="sk ${cls}"></div>`).join('');
}
export function skeletonCards(n = 6) {
  return `<div class="grid-posters">${Array.from({ length: n }, () => '<div class="sk sk-poster"></div>').join('')}</div>`;
}

export function emptyState(msg: string, action = '') {
  return `<div class="empty"><p>${esc(msg)}</p>${action}</div>`;
}
export function errorState(msg: string) {
  return `<div class="empty is-error"><p>${esc(msg)}</p><button class="btn btn-line" data-retry>${t('retry')}</button></div>`;
}

/** 없는 주소: 다시 시도해도 나오지 않으므로 갈 곳을 준다 */
export function notFoundState(kind: 'artist' | 'fanclub' | 'post' | 'board' | 'release') {
  const ja = document.documentElement.lang === 'ja';
  const to = { artist: ['#/artists', '아티스트 전체 보기', 'アーティスト一覧'], fanclub: ['#/fanclub', '팬클럽 목록 보기', 'ファンクラブ一覧'], post: ['#/community', '커뮤니티로 가기', 'コミュニティへ'], board: ['#/community', '커뮤니티로 가기', 'コミュニティへ'], release: ['#/goods', '앨범·굿즈 보기', 'アルバム・グッズへ'] }[kind];
  const title = { artist: ['등록되지 않은 아티스트예요', '登録されていないアーティストです'], fanclub: ['등록되지 않은 팬클럽이에요', '登録されていないファンクラブです'], post: ['삭제됐거나 없는 글이에요', '削除されたか、存在しない投稿です'], board: ['없는 게시판이에요', '存在しない掲示板です'], release: ['찾을 수 없는 상품이에요', '商品が見つかりません'] }[kind];
  return `<div class="page"><section class="empty is-missing"><h1>${title[ja ? 1 : 0]}</h1><p>${ja ? 'アドレスをご確認ください。名前で検索することもできます。' : '주소를 확인하거나 이름으로 검색해 보세요.'}</p><div class="empty-acts"><a class="btn btn-solid" href="${to[0]}">${to[ja ? 2 : 1]}</a><a class="btn btn-line" href="#/search">${ja ? '検索' : '검색'}</a></div></section></div>`;
}

export function sectionHead(title: string, { href = '', sub = '', extra = '' } = {}) {
  return `<div class="sec-head"><div><h2>${esc(title)}</h2>${sub ? `<p class="sec-sub">${sub}</p>` : ''}</div>${extra}${href ? `<a class="more" href="${esc(safeHref(href))}">${t('more')}${icon('i-chev-r', 'ic xs')}</a>` : ''}</div>`;
}

export function freshness(cache?: { state?: string; updatedAt?: string | null } | null) {
  if (!cache?.updatedAt) return cache?.state === 'pending' ? `<span class="fresh is-pending">${t('updating')}</span>` : '';
  return `<span class="fresh${cache.state === 'stale' ? ' is-stale' : ''}" title="${esc(cache.updatedAt)}">${t('updated', { t: ago(cache.updatedAt) })}</span>`;
}

export function params() {
  const q = location.hash.split('?')[1] || '';
  return new URLSearchParams(q);
}

export function announce(msg: string) {
  const el = document.getElementById('srAnnounce');
  if (el) el.textContent = msg;
}

let toastTimer = 0;
export function toast(msg: string) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.replaceChildren();
  const text = document.createElement('span'); text.textContent = msg;
  const close = document.createElement('button'); close.type = 'button'; close.setAttribute('aria-label', getLocale() === 'ja' ? '通知を閉じる' : '알림 닫기'); close.innerHTML = icon('i-close','ic sm');
  const hide = () => { clearTimeout(toastTimer); el!.classList.remove('show'); el!.hidden = true; };
  close.addEventListener('click', hide, { once: true });
  el.append(text, close); el.hidden = false; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(hide, 4000);
}

/* 예매처가 쓰는 판매 구분 문구를 화면 언어로 */
const KO2JA: [RegExp, string][] = [
  [/국내\s*멤버십\s*선구매/g, 'メンバーシップ先行購入'], [/글로벌\s*멤버십\s*선구매/g, 'グローバル メンバーシップ先行購入'], [/멤버십\s*선구매/g, 'メンバーシップ先行購入'], [/선구매/g, '先行購入'],
  [/국내\s*페이지\s*/g, ''], [/글로벌\s*페이지\s*/g, 'グローバル '], [/팬클럽\s*선예매/g, 'ファンクラブ先行'], [/아티스트\s*선예매/g, 'アーティスト先行'],
  [/추가\s*티켓\s*오픈/g, '追加販売'], [/선예매/g, '先行予約'], [/일반\s*예매일?/g, '一般発売'], [/티켓\s*오픈일?/g, '発売日'], [/예매\s*오픈/g, '発売'],
  [/단독판매/g, '独占販売'], [/기타\s*오픈/g, 'その他の販売'],
];
const JA2KO: [RegExp, string][] = [
  [/2次プレオーダー受付/g, '2차 프리오더(추첨)'], [/プレオーダー受付/g, '프리오더(추첨)'], [/プレオーダー/g, '프리오더(추첨)'], [/プレリザーブ/g, '프리리저브(추첨)'],
  [/抽選受付中/g, '추첨 접수 중'], [/販売期間中/g, '판매 중'], [/予定枚数終了/g, '매진'], [/発売前/g, '판매 전'], [/より発売/g, '부터 판매'],
  [/一般発売/g, '일반 판매'], [/追加販売/g, '추가 판매'], [/先着/g, '선착순'], [/抽選/g, '추첨'], [/先行/g, '선행'], [/受付/g, '접수'],
  [/【([^】]*)公演】/g, '[$1]'], [/大阪/g, '오사카'], [/東京/g, '도쿄'], [/神戸/g, '고베'], [/福岡/g, '후쿠오카'], [/名古屋/g, '나고야'], [/札幌/g, '삿포로'],
];
export function saleLabel(s?: string | null) {
  if (!s) return '';
  const rules = getLocale() === 'ja' ? KO2JA : JA2KO;
  let out = s;
  for (const [re, to] of rules) out = out.replace(re, to);
  // 일부만 옮겨져 두 언어가 섞이면(親子프리오더) 공식 명칭 그대로 둔다
  if (getLocale() === 'ko' && /[\u3040-\u30ff\u4e00-\u9fff]/.test(out)) return s.trim();
  return out.trim();
}

/* Apple 스토어 장르명(스토어 언어로 적혀 있다)을 화면 언어로 */
const GENRE: Record<string, [string, string]> = {
  'ロック': ['록', 'ロック'], '록': ['록', 'ロック'], 'J-Pop': ['J-Pop', 'J-Pop'], 'K-Pop': ['K-Pop', 'K-Pop'],
  'アニメ': ['애니메이션', 'アニメ'], 'オルタナティブ': ['얼터너티브', 'オルタナティブ'], 'ヒップホップ／ラップ': ['힙합', 'ヒップホップ'], '힙합/랩': ['힙합', 'ヒップホップ'],
  'ジャズ': ['재즈', 'ジャズ'], '歌謡曲': ['가요곡', '歌謡曲'], '演歌': ['엔카', '演歌'], '팝': ['팝', 'ポップ'], 'ポップ': ['팝', 'ポップ'],
  '댄스': ['댄스', 'ダンス'], 'R&B/소울': ['R&B', 'R&B'], '클래식': ['클래식', 'クラシック'], '펑크': ['펑크', 'パンク'], 'OST': ['OST', 'サウンドトラック'],
  '일본 만화 영화': ['애니메이션', 'アニメ'], 'サウンドトラック': ['OST', 'サウンドトラック'],
};
export function genreLabel(g?: string | null) {
  if (!g) return '';
  const m = GENRE[g];
  return m ? m[getLocale() === 'ja' ? 1 : 0] : g;
}
