/* 공식 사진 줄이기를 백엔드 밖(Vercel 함수)에서 처리한다.
   백엔드는 512MB라 큰 사진을 풀 때 505MB까지 올라 다른 요청을 거절했다(운영 로그 2026-12-23).
   신뢰 범위는 그대로다: 백엔드가 확인한 공식 사진 목록과 문자까지 같은 주소만, DNS·리다이렉트·형식 검사도 같은 코드를 쓴다. */
import { fetchArtwork } from './image-proxy.mjs';
import { createThumbs, thumbWidth } from './photo-thumb.mjs';

/** 화면이 만드는 주소와 똑같은 질의 문자열만 받는다. 순서를 바꾸거나 값을 덧붙여 캐시를 비켜 가면 변환 시간을 계속 쓰게 된다. */
export function canonicalPhotoQuery(search) {
  const m = /^\?w=(\d{1,4})&u=([^&]+)$/.exec(String(search || ''));
  if (!m || !thumbWidth(m[1]) || String(Number(m[1])) !== m[1]) return null;
  try {
    /* 브라우저는 주소의 작은따옴표를 %27 로 바꿔 보낸다 */
    const u = decodeURIComponent(m[2]);
    return new URL(u).href === u && encodeURIComponent(u) === m[2].replace(/%27/g, "'") ? { width: Number(m[1]), url: u } : null;
  } catch { return null; }
}
const statusOf = (e) => (Number.isInteger(e?.status) && e.status >= 400 && e.status < 600 ? e.status : 502);

export function createPhotoHandler({ loadSources, fetcher = fetchArtwork, thumbs = createThumbs({ fetcher }), now = Date.now, freshMs = 5 * 60_000, retryMs = 20_000 }) {
  let known = new Set(), okAt = -Infinity, triedAt = -Infinity, loading = null;
  const refresh = () => (loading ||= (async () => {
    triedAt = now();
    try { const urls = await loadSources(); if (!Array.isArray(urls)) throw new Error('bad list'); known = new Set(urls); okAt = now(); }
    finally { loading = null; }
  })());
  const trusted = (href) => known.has(href);
  async function allow(url) {
    const t = now();
    /* 목록에 없는 주소를 아무리 보내도 백엔드에는 20초에 한 번만 묻는다 */
    if ((t - okAt > freshMs || !known.has(url)) && (loading || t - triedAt > retryMs)) await refresh().catch(() => {});
    if (okAt === -Infinity) throw Object.assign(new Error('Photo list unavailable'), { status: 503 });
    return known.has(url);
  }
  return async function handler(req, res) {
    const end = (status, headers = {}, body) => { res.statusCode = status; for (const [k, v] of Object.entries({ 'x-content-type-options': 'nosniff', ...headers })) res.setHeader(k, v); res.end(body); };
    const no = (status) => end(status, { 'cache-control': 'no-store' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return no(405);
    const url = String(req.url || ''), q = canonicalPhotoQuery(url.includes('?') ? url.slice(url.indexOf('?')) : '');
    if (!q) return no(400);
    try {
      if (!(await allow(q.url))) return no(403);
      const t = await thumbs.get(q.url, q.width, trusted);
      return end(200, { 'content-type': t.type, 'cache-control': 'public, max-age=86400', 'cdn-cache-control': 'max-age=604800, stale-while-revalidate=86400', 'access-control-allow-origin': '*' }, req.method === 'HEAD' ? undefined : t.buf);
    } catch (e) { return no(statusOf(e)); }
  };
}
