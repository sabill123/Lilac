/* 트래픽 보호 장치 — 무료 단일 인스턴스(512MB, CPU 0.1)가 몰리는 요청에 무너지지 않게 한다.
   1) 공개 조회 응답은 CDN(Vercel 엣지)이 대신 답하도록 캐시 헤더를 붙인다.
   2) 사진이 든 큰 본문(8MB)은 동시에 몇 개만 읽는다.
   3) 메모리가 한도에 가까우면 무거운 요청을 잠시 거절한다(가벼운 조회는 계속 답한다). */

/* 누가 불러도 같은 답인 조회만 적는다. 글 목록·글 보기(내 글 표시·조회수), 계정, 번역 도우미는 넣지 않는다. */
const EDGE_RULES = [
  [/^\/api\/live\/(?:home|artists|concerts|tickets|festivals|fanclubs|fanclub-list|awards|releases|chart-moves|fx|status)$/, 60, 120],
  [/^\/api\/live\/(?:artist|news|goods|detail)$/, 120, 300],
  [/^\/api\/community\/galleries$/, 60, 120],
  [/^\/api\/(?:charts|chart|editorial|releases|fx\/series|store\/releases|fandom\/mechanics)$/, 120, 300],
  [/^\/api\/db\/(?:artists|tracks|events|products|fx|releases)$/, 300, 600],
];
export function edgePolicy(method, path) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  for (const [re, ttl, swr] of EDGE_RULES) if (re.test(path)) return { ttl, swr };
  return null;
}
/* 성공한 JSON 응답에만 캐시 헤더를 붙인다. 오류나 { error } 응답은 저장되지 않게 no-store 로 둔다. */
export function edgeCache() {
  return (req, res, next) => {
    const pol = edgePolicy(req.method, req.path);
    if (!pol) return next();
    const json = res.json.bind(res);
    res.json = (body) => {
      const bad = res.statusCode !== 200 || (body && typeof body === 'object' && !Array.isArray(body) && body.error);
      const own = String(res.get('Cache-Control') || '');
      if (bad) { res.set('Cache-Control', 'no-store'); res.removeHeader('CDN-Cache-Control'); } else if (!/private/.test(own)) {
        res.set('Cache-Control', `public, max-age=15, s-maxage=${pol.ttl}, stale-while-revalidate=${pol.swr}`);
        res.set('CDN-Cache-Control', `public, s-maxage=${pol.ttl}, stale-while-revalidate=${pol.swr}`);
      }
      return json(body);
    };
    next();
  };
}

/* 큰 본문을 동시에 max 개만 읽는다. 자리가 없으면 바로 false(호출부가 503 + Retry-After). */
export function createGate(max = 2) {
  let active = 0;
  return {
    get active() { return active; },
    enter(res) {
      if (active >= max) return false;
      active++;
      let done = false;
      const leave = () => { if (!done) { done = true; active = Math.max(0, active - 1); } };
      res.once('finish', leave); res.once('close', leave);
      return true;
    },
  };
}

/* 메모리 압박 감시. limitMb 를 넘으면 pressured() 가 true, 그 85% 아래로 내려오면 풀린다. */
export function createPressure({ limitMb = 430, read = () => process.memoryUsage().rss, everyMs = 5000, log = console.warn } = {}) {
  let hot = false, peak = 0, since = 0, shed = 0;
  const check = () => {
    const mb = read() / 1048576;
    if (mb > peak) peak = mb;
    if (!hot && mb >= limitMb) { hot = true; since = Date.now(); log(`[lilac] 메모리 압박 시작: ${Math.round(mb)}MB (한도 ${limitMb}MB) — 무거운 요청을 잠시 거절합니다`); }
    else if (hot && mb < limitMb * 0.85) { hot = false; log(`[lilac] 메모리 압박 해제: ${Math.round(mb)}MB, 거절 ${shed}건`); shed = 0; }
    return hot;
  };
  const timer = everyMs > 0 ? setInterval(check, everyMs) : null;
  timer?.unref?.();
  return { check, pressured: () => hot, count: () => { shed++; }, stats: () => ({ hot, peakMb: Math.round(peak), since: hot ? since : 0, shed }), stop: () => timer && clearInterval(timer) };
}
/* 압박 때 거절할 무거운 요청: 큰 업로드, 글쓰기 도우미, 검색, 외부 사이트를 부르는 조회 */
export const HEAVY_RE = /^\/api\/(?:ai\/|search$|live\/(?:search|assistance|detail|notice-check|img)$|catalog\/search$|community\/b\/[^/]+(?:\/\d+)?$)/;
export function isHeavy(method, path) {
  if (!HEAVY_RE.test(path)) return false;
  if (/^\/api\/community\/b\//.test(path)) return method === 'POST' || method === 'PUT';
  return true;
}
