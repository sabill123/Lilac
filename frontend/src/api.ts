import { publicPreview, previewBlocksRequest, PREVIEW_NOTICE } from './public-preview';
export interface CatalogTrack { id: number; title: string; artist: string; album: string; artwork: string; preview: string; appleUrl: string; durationMs?: number; releaseDate?: string; }
export interface Artist {
  id: string; name: string;
  nameJa: string | null;
  /** 로마자·원표기 (K-POP 팀은 한글명이 대표) */
  nameOriginal?: string;
  country?: 'jp' | 'kr';
  genre: string; appleGenre?: string;
  searchTerm: string;
  operator: string | null; official: string | null;
  /* 운영사를 어디서 받았는지. 사람이 확인한 값은 이 필드가 없고,
     MusicBrainz 자동 수집분은 'musicbrainz' 다. 화면에서 구분해 표시한다. */
  operatorSource?: string | null; operatorMbid?: string | null;
  appleArtistId?: number; artwork?: string | null;
  chartHits?: number; bestRank?: number | null;
  aliases?: string[];
}
export interface SeedTrack { id: string; title: string; artist: string; artistId: string; tag: string; youtubeId: string | null; ytViews: number; searchTerm: string; }
export interface Ev {
  id: string; type: string; title: string; artist: string;
  artistId?: string; country?: 'jp' | 'kr';
  date: string; venue: string; note?: string;
  artwork?: string; appleUrl?: string; trackCount?: number;
  /** 실제 발매일(false)인지 예시 공연 일정(true)인지 */
  isDemo?: boolean; source?: string;
}
export interface Edition {
  id: string; label: string; feeKind: string; real: boolean; digital?: boolean;
  /** 현지 통화 기준 정가 (구버전 데이터는 jpy 필드를 쓴다) */
  amount?: number; jpy?: number;
  localCurrency?: 'KRW' | 'JPY';
  pricing: {
    localAmount?: number; localCurrency?: string; jpy?: number;
    rate: number; base: number; feeRate: number; fee: number; shipping: number; total: number;
    buyerCurrency?: 'KRW' | 'JPY';
  };
}
export interface Product {
  id: string; name: string; brand: string; artistId: string;
  /** 원산지 — 일본반(jp)은 한국으로, 한국반(kr)은 일본으로 보낸다 */
  origin?: 'jp' | 'kr';
  originLabel?: string; routeLabel?: string; genre?: string;
  size: 'single' | 'mini' | 'album'; sizeLabel: string; badge: string;
  price: number;
  /** 구매자가 지불하는 통화 (일본반→KRW, 한국반→JPY) */
  priceCurrency?: 'KRW' | 'JPY';
  editions: Edition[];
  rate: number; rateDate: string; rateLive: boolean;
  releaseDate: string; trackCount: number; artwork: string; appleUrl: string;
  digitalJpy?: number | null; digitalLocal?: number | null;
  operator: string | null; officialUrl: string | null;
  towerUrl?: string; shopUrl?: string; shopLabel?: string;
  searchTerm: string; stock: number; desc: string;
}
export interface PlayableTrack { title: string; artist: string; album?: string; artwork?: string; preview?: string; youtubeId?: string | null; addedAt?: string; durationMs?: number; }
export interface User { id: string; email: string; name: string; language: string; plan: { tier: string; name: string; renewsAt: string | null }; credits: number; createdAt: string; paymentMethods: { id: string; brand: string; last4: string }[]; }

/* ---------- 세션 토큰 ----------
   예전엔 서버가 세션 파일 하나로 "현재 사용자"를 전역 관리했고, 프론트는
   토큰을 받아놓고 쓰지 않았다. 그래서 나중에 로그인한 사람이 앞사람의 세션을
   덮어쓰고, 모든 계정이 같은 보관함·주문을 봤다.
   이제 토큰을 저장해 요청마다 실어 보낸다. */
const TOKEN_KEY = 'lilac.token';

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const setToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* 프라이빗 모드 등 — 토큰 없이도 공개 기능은 돌아간다 */ }
  // 쿠키에도 심는다. 헤더를 못 붙이는 경로(문서 이동 등)를 위한 폴백이다.
  try {
    document.cookie = t
      ? `lilac_token=${encodeURIComponent(t)}; path=/; max-age=${30 * 864e2}; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`
      : 'lilac_token=; path=/; max-age=0';
  } catch { /* noop */ }
};

/** 서버가 주는 오류 코드까지 붙여 던진다 — 화면이 상황별로 다르게 반응할 수 있게 */
/* 서버는 한국어 문구와 code 를 준다. 일본어 화면에서는 같은 뜻의 일본어로 바꾸고, 모르는 문구는 상태에 맞는 일반 안내로 바꾼다 */
const SERVER_JA: Record<string, string> = {"로그인이 필요합니다": "ログインが必要です", "없는 글입니다": "投稿が見つかりません", "없는 갤러리입니다": "掲示板が見つかりません", "없는 항목입니다": "項目が見つかりません", "댓글을 너무 빨리 쓰고 있습니다": "コメントの間隔が短すぎます。少し待ってからお試しください", "없는 댓글입니다": "コメントが見つかりません", "본인 댓글만 삭제할 수 있습니다": "自分のコメントのみ削除できます", "제목을 입력해 주세요": "タイトルを入力してください", "답글을 달 댓글이 없습니다": "返信先のコメントが見つかりません", "본문이 너무 깁니다": "本文が長すぎます", "댓글을 입력해 주세요": "コメントを入力してください", "내용을 입력해 주세요": "内容を入力してください", "오늘은 더 신고할 수 없습니다": "本日はこれ以上通報できません", "너무 빨리 누르고 있습니다": "操作の間隔が短すぎます。少し待ってからお試しください", "글은 20초에 한 번 쓸 수 있습니다": "投稿は20秒に1回までです。少し待ってからもう一度押してください", "이미 반대쪽을 눌렀습니다. 먼저 취소해 주세요": "すでに反対の評価をしています。先に取り消してください", "삭제되었거나 없는 글입니다": "削除されたか、存在しない投稿です", "내 글에서 찾지 못했습니다": "自分の投稿から見つかりませんでした", "본인 글만 삭제할 수 있습니다": "自分の投稿のみ削除できます", "본인 글만 고칠 수 있습니다": "自分の投稿のみ編集できます", "가입 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요": "登録のリクエストが集中しています。しばらくしてからもう一度お試しください", "요청이 너무 많습니다": "リクエストが多すぎます。しばらくしてからもう一度お試しください", "잠시 후 다시 시도해 주세요": "しばらくしてからもう一度お試しください", "접속이 많아 잠시 후 다시 시도해 주세요": "アクセスが集中しています。しばらくしてからもう一度お試しください", "올리는 글이 많아 잠시 후 다시 시도해 주세요": "投稿が集中しています。しばらくしてからもう一度お試しください", "실시간 연결이 너무 많습니다": "同時接続が多すぎます"};
export function localizeServerError(message: string, status: number, code?: string): string {
  if (typeof document === 'undefined' || document.documentElement?.lang !== 'ja') return message;
  const hit = SERVER_JA[message.replace(/[.。]$/, '')];
  if (hit) return hit + '。';
  if (!/[\uac00-\ud7a3]/.test(message)) return message;
  if (status === 429 || code === 'RATE_LIMITED' || code === 'TOO_FAST') return '操作が続いています。しばらくしてからもう一度お試しください。';
  if (status === 401) return 'ログインが必要です。';
  if (status === 403) return 'この操作はできません。';
  if (status === 404) return '見つかりませんでした。';
  if (status >= 500) return '一時的に処理できません。しばらくしてからもう一度お試しください。';
  return '入力内容をご確認ください。';
}
export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const api = async (path: string, init?: RequestInit) => {
  if (previewBlocksRequest(path, init?.method)) throw new ApiError(PREVIEW_NOTICE,403,'READ_ONLY_PREVIEW');
  const token = publicPreview ? null : getToken();
  const headers: Record<string, string> = init ? { 'content-type': 'application/json' } : {};
  const provided = init?.headers;
  if (provided && !Array.isArray(provided) && typeof (provided as Headers).forEach === 'function') {
    (provided as Headers).forEach((value, name) => { headers[name.toLowerCase()] = value; });
  } else {
    for (const [name, value] of (Array.isArray(provided) ? provided : Object.entries(provided || {}))) headers[name.toLowerCase()] = value;
  }
  if (publicPreview) { delete headers.authorization; delete headers.cookie; }
  if (token) headers.authorization = `Bearer ${token}`;

  // Vercel's same-origin gateway cookie is required; Lilac application credentials are not.
  const r = await fetch(path, { ...init, headers, ...(publicPreview ? { credentials: 'same-origin' as RequestCredentials } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    // A rejected login concerns the submitted password, not an existing session.
    // Late failures from a previous account must not clear a newer login either.
    if (r.status === 401 && !publicPreview && path.split('?')[0] !== '/api/auth/login' && token === getToken()) {
      // 토큰이 죽었으면 들고 있어봐야 계속 401 이 난다. 지운다.
      setToken(null);
      /* 인증 필요를 한 곳에서 알린다.
         이걸 안 하면 각 호출부가 개별로 처리해야 하는데, 실제로 아무도 안 해서
         좋아요·팔로우·플리추가가 비로그인에서 "눌러도 아무 일 없음"이 됐다.

         ⚠️ 단, 조회(GET)에는 알리지 않는다.
         화면을 그리려고 배경에서 부르는 GET 이 많고(보관함 요약, 오시 목록 등)
         그것까지 로그인 유도로 처리하면 아티스트 목록 같은 공개 화면이
         로그인으로 튕긴다 — 실제로 그 회귀를 냈다.
         쓰기(POST/PATCH/PUT/DELETE)는 언제나 사용자가 누른 결과다. */
      const method = (init?.method || 'GET').toUpperCase();
      if (method !== 'GET') {
        document.dispatchEvent(new CustomEvent('lilac:auth-required', { detail: { path } }));
      }
    }
    throw new ApiError(localizeServerError(j.error || `HTTP ${r.status}`, r.status, j.code), r.status, j.code);
  }
  return j;
};

/** 로그인이 필요한 동작 앞에 세우는 가드.
 *  서버까지 갔다 와서 실패하는 것보다 즉시 알려주는 편이 낫다. */
export function needsLogin(action = '이 기능'): boolean {
  if (me) return false;
  document.dispatchEvent(new CustomEvent('lilac:auth-required', { detail: { action } }));
  return true;
}

const catalogCache = new Map<string, CatalogTrack | null>();
/* 아트워크 조회 배칭
   한 화면에서 수십 개 카드가 각자 요청을 보내면 요청 수 자체가 병목이 된다.
   같은 틱에 들어온 요청을 모아 한 번에 보낸다. */
let batchQueue: { term: string; resolve: (v: CatalogTrack | null) => void }[] = [];
let batchTimer: number | null = null;

async function flushBatch() {
  const queue = batchQueue;
  batchQueue = [];
  batchTimer = null;
  if (!queue.length) return;

  const terms = [...new Set(queue.map((q) => q.term))];
  try {
    const r = await fetch('/api/catalog/batch', {
      ...(publicPreview ? { credentials: 'same-origin' as RequestCredentials } : {}),
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ terms }),
    });
    const { results } = await r.json();
    queue.forEach((q) => {
      const hit = (results?.[q.term] ?? null) as CatalogTrack | null;
      catalogCache.set(q.term, hit);
      q.resolve(hit);
    });
  } catch {
    queue.forEach((q) => q.resolve(null));
  }
}

export function findCatalog(term: string): Promise<CatalogTrack | null> {
  if (catalogCache.has(term)) return Promise.resolve(catalogCache.get(term)!);
  return new Promise((resolve) => {
    batchQueue.push({ term, resolve });
    // 40개가 모이면 즉시, 아니면 다음 프레임에 전송
    if (batchQueue.length >= 40) flushBatch();
    else if (batchTimer === null) batchTimer = window.setTimeout(flushBatch, 16);
  });
}
/** 표시 크기에 맞는 아트워크 URL — Apple CDN은 임의 크기를 지원한다.
 *  원본(600px)을 썸네일에 쓰면 대역폭과 디코딩 비용이 그대로 낭비된다. */
export const artUrl = (t: { artwork?: string } | null, size = 400) => {
  if (!t?.artwork) return '';
  // 고밀도 화면에서도 2배를 넘기지 않는다 (그 이상은 육안 차이가 없다)
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
  const px = Math.min(Math.round(size * dpr), 1200);
  return t.artwork.replace(/\/\d+x\d+bb\.(jpg|png|webp)/, `/${px}x${px}bb.$1`);
};

// 세션 상태 (모듈 전역)
export let me: User | null = null;
export async function refreshMe() { me = (await api('/api/me').catch(() => ({ user: null }))).user; return me; }
export const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* style="background-image:url(...)" 용: http(s) 이미지 주소만, CSS 구문을 깨는 문자는 퍼센트 인코딩 */
export const cssUrl = (s: string | null | undefined) => {
  const v = String(s ?? '');
  if (!/^https?:\/\//i.test(v) || /[\u0000-\u001f\u007f]/.test(v)) return 'none';
  return `url("${v.replace(/["'()\\\s<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))}")`;
};
export const icon = (id: string, cls = 'ic') => `<svg class="${cls}"><use href="#${id}"/></svg>`;
