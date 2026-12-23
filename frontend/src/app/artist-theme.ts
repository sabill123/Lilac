/* 아티스트 테마 — 아티스트 페이지·커뮤니티·팬클럽 화면에 그 아티스트의 색과 무늬를 입힌다.
 *
 *  · 대표 테마(SIGNATURE): 한국에서 많이 듣는 일본 아티스트, 일본에서 많이 듣는 한국 아티스트 몇 팀에
 *    Lilac 이 직접 그린 색·무늬를 준다(예: Mrs. GREEN APPLE = 풋사과). 공식 로고·공식 색을 뜻하지 않는다.
 *  · 그 밖의 모든 아티스트: 프로필 사진에서 가장 또렷한 색을 뽑아 같은 규칙으로 테마를 만든다.
 *    사진을 읽지 못하면 아티스트 id 로 정한 색을 쓴다. 로스터에 새 아티스트가 들어와도 자동으로 적용된다.
 *  · 글자색은 대비 4.5:1 이상이 되도록 계산해서 정한다(손으로 고르지 않는다). */

import { photoSrc } from './ui';

export interface ArtistTheme {
  key: string; signature: boolean;
  accent: string; on: string; ink: string; soft: string; line: string; deep: string;
  motif: string; motifSize: number;
  label: { ko: string; ja: string } | null;
}

type RGB = [number, number, number];
const clamp = (n: number, a = 0, b = 255) => Math.min(b, Math.max(a, n));
const hexToRgb = (h: string): RGB => { const s = h.replace('#', ''); const v = s.length === 3 ? s.split('').map((c) => c + c).join('') : s; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) as RGB; };
const rgbToHex = (c: RGB) => '#' + c.map((v) => Math.round(clamp(v)).toString(16).padStart(2, '0')).join('');
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as RGB;
const lum = (c: RGB) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (a: RGB, b: RGB) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const WHITE: RGB = [255, 255, 255];
const NIGHT: RGB = [20, 16, 26];

function hslToRgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/* accent 하나에서 나머지 색을 계산한다 */
function derive(accentHex: string, deepHex?: string) {
  let accent = hexToRgb(accentHex);
  /* 흰 글자도 짙은 글자도 4.5:1 에 못 미치는 좁은 밝기 구간이 있다. 그럴 땐 포인트 색을 조금씩 어둡게 해서 흰 글자가 읽히게 한다. */
  for (let i = 0; i < 24 && contrast(accent, WHITE) < 4.5 && contrast(accent, NIGHT) < 4.5; i++) accent = mix(accent, NIGHT, 0.04);
  const on = contrast(accent, WHITE) >= 4.5 ? '#ffffff' : '#14101a';
  let ink = accent; let t = 0;
  while (contrast(ink, WHITE) < 5.2 && t < 1) { t += 0.06; ink = mix(accent, NIGHT, t); }
  return { accent: rgbToHex(accent), on, ink: rgbToHex(ink), soft: rgbToHex(mix(accent, WHITE, 0.9)), line: rgbToHex(mix(accent, WHITE, 0.68)), deep: deepHex || rgbToHex(mix(accent, NIGHT, 0.82)) };
}

/* ---------- 무늬(직접 그린 SVG 타일) ---------- */
const tile = (size: number, body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'>${body}</svg>`)}")`;
type Motif = (c: string) => { css: string; size: number };
const M: Record<string, Motif> = {
  apple: (c) => { const one = `<path d='M30 30c-6-5-17-2-17 10 0 10 7 18 13 18 2 0 3-1 4-1s2 1 4 1c6 0 13-8 13-18 0-12-11-15-17-10z'/><path d='M31 28c0-6 3-9 8-10 0 6-3 9-8 10z'/>`; return { size: 96, css: tile(96, `<g fill='${c}'><g opacity='.5'>${one}</g><g transform='translate(50 48) scale(.62)' opacity='.28'>${one}</g></g>`) }; },
  night: (c) => ({ size: 88, css: tile(88, `<g fill='${c}'><path d='M20 12l2.200 5.800L28 20l-5.800 2.200L20 28l-2.200-5.800L12 20l5.800-2.200z' opacity='.6'/><path d='M64 52l1.500 4 4 1.500-4 1.500-1.500 4-1.500-4-4-1.500 4-1.500z' opacity='.4'/><circle cx='70' cy='16' r='1.600' opacity='.5'/><circle cx='30' cy='66' r='2' opacity='.35'/><path d='M50 26a9 9 0 1 0 9 11 7 7 0 0 1-9-11z' opacity='.3'/></g>`) }),
  lemon: (c) => ({ size: 92, css: tile(92, `<g fill='none' stroke='${c}' stroke-width='2'><circle cx='28' cy='28' r='15' opacity='.55'/><path d='M28 13v30M13 28h30M17.400 17.400l21.200 21.200M38.600 17.400L17.400 38.600' opacity='.35'/><circle cx='72' cy='70' r='9' opacity='.35'/><path d='M72 61v18M63 70h18' opacity='.25'/></g>`) }),
  stripe: (c) => ({ size: 28, css: tile(28, `<path d='M-7 21L21-7M0 28L28 0M7 35L35 7' stroke='${c}' stroke-width='5' opacity='.22'/>`) }),
  marigold: (c) => ({ size: 84, css: tile(84, `<g fill='${c}'><g opacity='.42'>${[0, 45, 90, 135, 180, 225, 270, 315].map((r) => `<ellipse cx='24' cy='12' rx='4' ry='8' transform='rotate(${r} 24 24)'/>`).join('')}</g><circle cx='24' cy='24' r='4.500' opacity='.7'/><g opacity='.26'>${[0, 60, 120, 180, 240, 300].map((r) => `<ellipse cx='64' cy='56' rx='3' ry='6' transform='rotate(${r} 64 64)'/>`).join('')}</g></g>`) }),
  crown: (c) => ({ size: 80, css: tile(80, `<g fill='${c}'><path d='M12 34l4-14 7 8 7-12 7 12 7-8 4 14z' opacity='.5'/><rect x='12' y='36' width='36' height='3' opacity='.5'/><path d='M52 70l2.500-8 4 4.500 4-7 4 7 4-4.500 2.500 8z' opacity='.28'/></g>`) }),
  rose: (c) => ({ size: 88, css: tile(88, `<g fill='none' stroke='${c}' stroke-width='2.200' stroke-linecap='round'><path d='M26 26c0-4 6-4 6 0s-9 6-9 0 11-10 14-2-6 15-14 12-9-13-3-18' opacity='.55'/><path d='M27 40c-1 8-5 12-10 14M27 46c4 1 7 0 9-3' opacity='.4'/><path d='M68 66c0-3 4-3 4 0s-6 4-6 0 8-7 10-1.500-4 10-10 8' opacity='.3'/></g>`) }),
  comet: (c) => ({ size: 96, css: tile(96, `<g stroke='${c}' stroke-linecap='round'><path d='M12 44L44 12' stroke-width='2.400' opacity='.5'/><circle cx='46' cy='10' r='3.200' fill='${c}' stroke='none' opacity='.7'/><path d='M52 88l24-24' stroke-width='1.800' opacity='.3'/><circle cx='78' cy='62' r='2.200' fill='${c}' stroke='none' opacity='.45'/></g>`) }),
  hash: (c) => ({ size: 72, css: tile(72, `<g stroke='${c}' stroke-width='2.400' stroke-linecap='round' opacity='.38'><path d='M20 12l-4 24M30 12l-4 24M12 19h24M10 29h24'/><path d='M54 46l-2.500 15M61 46l-2.500 15M48 51h16M47 57h16' opacity='.6'/></g>`) }),
  heart: (c) => ({ size: 76, css: tile(76, `<g fill='${c}'><path d='M22 34C12 27 9 22 9 17a7 7 0 0 1 13-3.500A7 7 0 0 1 35 17c0 5-3 10-13 17z' opacity='.42'/><path d='M56 68c-6-4.200-8-7.200-8-10a4.300 4.300 0 0 1 8-2.200 4.300 4.300 0 0 1 8 2.200c0 2.800-2 5.800-8 10z' opacity='.26'/></g>`) }),
  bunny: (c) => ({ size: 92, css: tile(92, `<g fill='${c}'><g opacity='.45'><ellipse cx='20' cy='16' rx='5' ry='12' transform='rotate(-10 20 16)'/><ellipse cx='36' cy='16' rx='5' ry='12' transform='rotate(10 36 16)'/><ellipse cx='28' cy='36' rx='14' ry='11'/></g><g opacity='.24'><ellipse cx='65' cy='60' rx='3.200' ry='8' transform='rotate(-10 65 60)'/><ellipse cx='75' cy='60' rx='3.200' ry='8' transform='rotate(10 75 60)'/><ellipse cx='70' cy='73' rx='9' ry='7'/></g></g>`) }),
  wave: (c) => ({ size: 80, css: tile(80, `<g fill='none' stroke='${c}' stroke-width='2' opacity='.34'><path d='M0 20c10-10 30-10 40 0s30 10 40 0M0 40c10-10 30-10 40 0s30 10 40 0M0 60c10-10 30-10 40 0s30 10 40 0'/></g>`) }),
  diamond: (c) => ({ size: 64, css: tile(64, `<g fill='${c}'><path d='M16 4l10 12-10 12L6 16z' opacity='.4'/><path d='M48 38l7 8-7 8-7-8z' opacity='.24'/></g>`) }),
  plus: (c) => ({ size: 60, css: tile(60, `<g stroke='${c}' stroke-width='3' stroke-linecap='round'><path d='M16 8v16M8 16h16' opacity='.42'/><path d='M44 38v10M39 43h10' opacity='.26'/></g>`) }),
  dash: (c) => ({ size: 64, css: tile(64, `<g stroke='${c}' stroke-width='4' stroke-linecap='round'><path d='M8 16h20' opacity='.42'/><path d='M36 46h18' opacity='.26'/></g>`) }),
  flower: (c) => ({ size: 76, css: tile(76, `<g fill='${c}'><g opacity='.4'>${[0, 72, 144, 216, 288].map((r) => `<circle cx='22' cy='12' r='6' transform='rotate(${r} 22 22)'/>`).join('')}</g><circle cx='22' cy='22' r='3.500' fill='#fff' opacity='.9'/><g opacity='.22'>${[0, 72, 144, 216, 288].map((r) => `<circle cx='58' cy='51' r='4' transform='rotate(${r} 58 58)'/>`).join('')}</g></g>`) }),
  chevron: (c) => ({ size: 60, css: tile(60, `<g fill='none' stroke='${c}' stroke-width='3.200' stroke-linecap='round' stroke-linejoin='round'><path d='M8 26l10-10 10 10M8 16L18 6l10 10' opacity='.4'/><path d='M36 54l8-8 8 8' opacity='.24'/></g>`) }),
  dots: (c) => ({ size: 28, css: tile(28, `<circle cx='6' cy='6' r='2' fill='${c}' opacity='.3'/><circle cx='20' cy='20' r='2' fill='${c}' opacity='.18'/>`) }),
  bars: (c) => ({ size: 72, css: tile(72, `<g fill='${c}' opacity='.36'>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x='${8 + i * 9}' y='${30 - (i % 3) * 7}' width='4' height='${14 + (i % 3) * 14}' rx='2'/>`).join('')}</g>`) }),
};

/* ---------- 대표 테마 ---------- */
interface Sig { key: string; names: string[]; accent: string; deep?: string; motif: keyof typeof M; label: { ko: string; ja: string } }
const SIGNATURE: Sig[] = [
  /* 일본 아티스트 */
  { key: 'mga', names: ['mrs-green-apple', 'mrs. green apple', 'ミセスグリーンアップル', '미세스 그린 애플', '미세스 그린애플'], accent: '#7CC028', deep: '#14300b', motif: 'apple', label: { ko: '풋사과', ja: '青りんご' } },
  { key: 'yoasobi', names: ['yoasobi', '요아소비'], accent: '#3B3BD6', deep: '#0d0d3a', motif: 'night', label: { ko: '밤하늘', ja: '夜空' } },
  { key: 'yonezu', names: ['米津玄師', 'kenshi yonezu', '요네즈 켄시'], accent: '#E9C81A', deep: '#2a2406', motif: 'lemon', label: { ko: '레몬', ja: 'レモン' } },
  { key: 'vaundy', names: ['vaundy', '바운디'], accent: '#E23A1C', deep: '#2b0c06', motif: 'stripe', label: { ko: '레드 스트라이프', ja: 'レッドストライプ' } },
  { key: 'higedan', names: ['official髭男dism', 'official hige dandism', '오피셜히게단디즘', '히게단'], accent: '#0E8C7F', deep: '#062a26', motif: 'wave', label: { ko: '청록 물결', ja: '青緑の波' } },
  { key: 'aimyon', names: ['あいみょん', 'aimyon', '아이묜'], accent: '#F29A0B', deep: '#2e1c02', motif: 'marigold', label: { ko: '금잔화', ja: 'マリーゴールド' } },
  { key: 'kinggnu', names: ['king-gnu', 'king gnu', '킹누'], accent: '#B08A2E', deep: '#0c0b08', motif: 'crown', label: { ko: '블랙 앤 골드', ja: 'ブラック＆ゴールド' } },
  { key: 'ado', names: ['ado', '아도'], accent: '#2445D8', deep: '#080f3a', motif: 'rose', label: { ko: '푸른 장미', ja: '青い薔薇' } },
  { key: 'backnumber', names: ['back-number', 'back number', '백넘버'], accent: '#4F6485', deep: '#111824', motif: 'hash', label: { ko: '슬레이트', ja: 'スレート' } },
  { key: 'radwimps', names: ['radwimps', '래드윔프스'], accent: '#0B9FB4', deep: '#04252b', motif: 'comet', label: { ko: '혜성', ja: '彗星' } },
  /* 한국 아티스트 */
  { key: 'bts', names: ['bts', '방탄소년단', '防弾少年団', '정국', 'jung kook', 'jungkook'], accent: '#7A45E5', deep: '#1a0d3d', motif: 'heart', label: { ko: '보라', ja: 'パープル' } },
  { key: 'newjeans', names: ['newjeans', '뉴진스', 'ニュージーンズ'], accent: '#3F7FE8', deep: '#0b1c3b', motif: 'bunny', label: { ko: '데님 블루', ja: 'デニムブルー' } },
  { key: 'aespa', names: ['aespa', '에스파', 'エスパ'], accent: '#5B6080', deep: '#0d0e16', motif: 'wave', label: { ko: '크롬', ja: 'クローム' } },
  { key: 'ive', names: ['ive', '아이브'], accent: '#C4122F', deep: '#2b050c', motif: 'diamond', label: { ko: '크림슨', ja: 'クリムゾン' } },
  { key: 'txt', names: ['tomorrow-x-together', 'tomorrow x together', 'txt', '투모로우바이투게더'], accent: '#1F9BD9', deep: '#06202e', motif: 'plus', label: { ko: '스카이', ja: 'スカイ' } },
  { key: 'enhypen', names: ['enhypen', '엔하이픈'], accent: '#8A1F45', deep: '#1f0710', motif: 'dash', label: { ko: '와인', ja: 'ワイン' } },
  { key: 'iu', names: ['아이유', 'iu', 'アイユー'], accent: '#22A693', deep: '#06241f', motif: 'flower', label: { ko: '민트 꽃', ja: 'ミントの花' } },
  { key: 'riize', names: ['riize', '라이즈'], accent: '#F26A0C', deep: '#2c1202', motif: 'chevron', label: { ko: '오렌지', ja: 'オレンジ' } },
  { key: 'illit', names: ['illit', '아일릿', 'アイリット'], accent: '#F4649F', deep: '#2e0b1b', motif: 'heart', label: { ko: '핑크', ja: 'ピンク' } },
  { key: 'bigbang', names: ['bigbang', '빅뱅'], accent: '#EDC10C', deep: '#17140a', motif: 'crown', label: { ko: '옐로 크라운', ja: 'イエロークラウン' } },
  { key: 'day6', names: ['day6', '데이식스'], accent: '#2E8160', deep: '#082016', motif: 'bars', label: { ko: '포레스트', ja: 'フォレスト' } },
  { key: 'lesserafim', names: ['le-sserafim', 'le sserafim', '르세라핌', 'ルセラフィム'], accent: '#1D2FC4', deep: '#070b33', motif: 'stripe', label: { ko: '코발트', ja: 'コバルト' } },
];
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const SIG_BY_NAME = new Map<string, Sig>();
SIGNATURE.forEach((s) => s.names.forEach((n) => SIG_BY_NAME.set(norm(n), s)));

export interface ThemeKey { id?: string | null; name?: string | null; names?: (string | null | undefined)[]; nameOriginal?: string | null; nameKo?: string | null; nameJa?: string | null }

function hashHue(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 360; }

function build(key: string, signature: boolean, accent: string, deep: string | undefined, motif: keyof typeof M, label: ArtistTheme['label']): ArtistTheme {
  const d = derive(accent, deep);
  const m = M[motif](signature ? d.accent : d.line);
  return { key, signature, ...d, motif: m.css, motifSize: m.size, label };
}

const cache = new Map<string, ArtistTheme>();
export function themeOf(a: ThemeKey | null | undefined): ArtistTheme {
  const cands = [a?.id, a?.name, a?.nameOriginal, a?.nameKo, a?.nameJa, ...(a?.names || [])].filter(Boolean).map((x) => norm(String(x)));
  const ck = cands[0] || 'lilac';
  const hit = cache.get(ck);
  if (hit) return hit;
  const sig = cands.map((c) => SIG_BY_NAME.get(c)).find(Boolean);
  const th = sig
    ? build(sig.key, true, sig.accent, sig.deep, sig.motif, sig.label)
    : build('auto', false, rgbToHex(hslToRgb(hashHue(ck), 0.5, 0.46)), undefined, 'dots', null);
  cache.set(ck, th);
  return th;
}

export const themeVars = (th: ArtistTheme) => `--th:${th.accent};--th-on:${th.on};--th-ink:${th.ink};--th-soft:${th.soft};--th-line:${th.line};--th-deep:${th.deep};--th-motif:${th.motif};--th-motif-size:${th.motifSize}px`;
/* 요소에 붙일 속성 문자열. motif 의 따옴표는 이미 인코딩돼 있어 style="" 안에서 안전하다. */
export const themeAttrs = (a: ThemeKey | null | undefined) => { const th = themeOf(a); return ` data-th="${th.key}"${th.signature ? ' data-th-sig' : ''} style="${themeVars(th).replace(/"/g, '&quot;')}"`; };
export const themeLabel = (th: ArtistTheme, ja: boolean) => th.label ? (ja ? th.label.ja : th.label.ko) : '';

/* ---------- 사진에서 색 뽑기(대표 테마가 없는 아티스트) ---------- */
const photoCache = new Map<string, Promise<string | null>>();
function vividFromPhoto(src: string): Promise<string | null> {
  if (!photoCache.has(src)) photoCache.set(src, new Promise((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous'; im.decoding = 'async';
    const done = (v: string | null) => resolve(v);
    const timer = setTimeout(() => done(null), 6000);
    im.onload = () => {
      clearTimeout(timer);
      try {
        const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
        const ctx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        ctx.drawImage(im, 0, 0, 32, 32);
        const d = ctx.getImageData(0, 0, 32, 32).data;
        const buckets = Array.from({ length: 18 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 128) continue;
          const r = d[i], g = d[i + 1], b = d[i + 2];
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
          if (c < 36 || mx < 60) continue; /* 무채색·아주 어두운 점은 뺀다 */
          let h = c === 0 ? 0 : mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
          h = (h * 60 + 360) % 360;
          /* 살색(주황 저채도)은 비중을 낮춘다 — 인물 사진은 피부가 넓다 */
          const skin = h > 10 && h < 45 && c / mx < 0.55;
          const w = (c / 255) * (mx / 255) * (skin ? 0.25 : 1);
          const k = buckets[Math.floor(h / 20)];
          k.w += w; k.r += r * w; k.g += g * w; k.b += b * w;
        }
        const top = buckets.slice().sort((a, b) => b.w - a.w)[0];
        if (!top || top.w < 1.2) return done(null);
        done(rgbToHex([top.r / top.w, top.g / top.w, top.b / top.w]));
      } catch { done(null); }
    };
    /* 공식 사진은 줄인 판으로 색만 읽고, 줄인 판이 없는 포스터는 중계한 원본으로 읽는다 */
    const proxied = `/api/live/img?u=${encodeURIComponent(src)}`, small = photoSrc(src, 160);
    im.onerror = () => { if (im.src.endsWith(proxied)) { clearTimeout(timer); done(null); } else im.src = proxied; };
    im.src = small.startsWith('/api/live/img') ? small : proxied;
  }));
  return photoCache.get(src)!;
}

/* 대표 테마가 아닌 요소에 사진 색을 입힌다. 실패하면 id 로 정한 색이 그대로 남는다. */
export function refineThemeFromPhoto(el: HTMLElement | null, src: string | null | undefined) {
  if (!el || !src || el.hasAttribute('data-th-sig') || !/^https:\/\//.test(src)) return;
  void vividFromPhoto(src).then((hex) => {
    if (!hex || !el.isConnected) return;
    const [r, g, b] = hexToRgb(hex);
    /* 너무 밝거나 탁한 색은 채도·명도를 맞춘다 */
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = (mx + mn) / 510; const tuned: RGB = l > 0.62 ? mix([r, g, b], NIGHT, (l - 0.5) * 0.9) : l < 0.3 ? mix([r, g, b], WHITE, (0.38 - l) * 0.8) : [r, g, b];
    const th = build('photo', false, rgbToHex(tuned), undefined, 'dots', null);
    el.setAttribute('data-th', 'photo');
    themeVars(th).split(';').forEach((kv) => { const i = kv.indexOf(':'); if (i > 0) el.style.setProperty(kv.slice(0, i), kv.slice(i + 1)); });
  });
}

export const SIGNATURE_KEYS = SIGNATURE.map((s) => s.key);
