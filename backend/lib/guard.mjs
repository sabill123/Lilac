/* 트래픽 보호 장치 — 무료 단일 인스턴스(512MB, CPU 0.1)가 몰리는 요청에 무너지지 않게 한다.
   1) 공개 조회 응답은 CDN(Vercel 엣지)이 대신 답하도록 캐시 헤더를 붙인다.
   2) 사진이 든 큰 본문(8MB)은 동시에 몇 개만 읽는다.
   3) 메모리가 한도에 가까우면 무거운 요청을 잠시 거절한다(가벼운 조회는 계속 답한다). */

/* 누가 불러도 같은 답인 조회만 적는다. 글 목록·글 보기(내 글 표시·조회수), 계정, 번역 도우미는 넣지 않는다. */
/* 첫 화면을 여는 조회는 하루까지 묵은 답을 먼저 준다. 무료 서버는 요청이 없으면 잠들고(깨우기 작업이 실제로는 몇 시간에 한 번 돈다),
   잠든 뒤 첫 방문자는 30초 넘게 빈 홈을 봤다(운영 2026-12-23). CDN은 묵은 답을 바로 보내면서 뒤에서 새로 받고, 화면은 fetchedAt 을 보고 다시 읽는다.
   접수 상태를 다시 확인하는 tickets·concerts 는 그대로 짧게 둔다. */
const DAY_SEC = 86_400;
const EDGE_RULES = [
  [/^\/api\/live\/(?:home|artists|fanclub-list|awards)$/, 60, DAY_SEC],
  [/^\/api\/live\/(?:concerts|tickets|festivals|fanclubs|releases|chart-moves|fx|status)$/, 60, 120],
  [/^\/api\/live\/(?:artist|news|goods|detail)$/, 120, 300],
  [/^\/api\/community\/galleries$/, 60, 120],
  [/^\/api\/stats$/, 300, 600],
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

/* 컨테이너 메모리 한도(MB). cgroup 한도가 없거나 비현실적이면 Render Free 의 512MB 로 본다. */
export function containerLimitMb(read = () => process.constrainedMemory?.() || 0) {
  const mb = Number(read()) / 1048576;
  return mb >= 128 && mb <= 65536 ? Math.round(mb) : 512;
}
/* 메모리 압박 감시. limitMb 를 넘으면 pressured() 가 true, 그 release 비율 아래로 내려오면 풀린다.
   일본어 읽기 사전을 서버 안에 올리던 때는 평소에도 350~430MB를 썼다(2026-12-23부터 별도 프로세스가 읽고 끝난다).
   기준은 한도의 94%(512MB → 481MB)로 잡고, 해제는 그 97%로 둔다(낮게 잡으면 영영 풀리지 않는다). */
export function createPressure({ limitMb = Math.round(containerLimitMb() * 0.94), release = 0.97, read = () => process.memoryUsage().rss, everyMs = 5000, reportMs = 10 * 60_000, log = console.warn } = {}) {
  let hot = false, peak = 0, since = 0, shed = 0;
  const check = () => {
    const mb = read() / 1048576;
    if (mb > peak) peak = mb;
    if (!hot && mb >= limitMb) { hot = true; since = Date.now(); log(`[lilac] 메모리 압박 시작: ${Math.round(mb)}MB (한도 ${limitMb}MB) — 무거운 요청을 잠시 거절합니다`); }
    else if (hot && mb < limitMb * release) { hot = false; log(`[lilac] 메모리 압박 해제: ${Math.round(mb)}MB, 거절 ${shed}건`); shed = 0; }
    return hot;
  };
  const timer = everyMs > 0 ? setInterval(check, everyMs) : null;
  timer?.unref?.();
  /* 무료 플랜은 메모리 그래프가 없어 로그로 남긴다(10분마다 한 줄) */
  const mbOf = (n) => Math.round(n / 1048576);
  const report = () => { const m = process.memoryUsage(); log(`[lilac] 메모리 ${mbOf(m.rss)}MB (힙 ${mbOf(m.heapUsed)}/${mbOf(m.heapTotal)}MB, 버퍼 ${mbOf(m.external)}MB, 최고 ${Math.round(peak)}MB, 기준 ${limitMb}MB, arena ${process.env.MALLOC_ARENA_MAX || '기본'}${hot ? ', 압박 중' : ''})`); };
  const reporter = everyMs > 0 && reportMs > 0 ? setInterval(report, reportMs) : null;
  const early = everyMs > 0 && reportMs > 0 ? setTimeout(report, 90_000) : null; early?.unref?.();
  reporter?.unref?.();
  return { check, pressured: () => hot, count: () => { shed++; }, stats: () => ({ hot, peakMb: Math.round(peak), since: hot ? since : 0, shed }), limitMb, stop: () => { if (timer) clearInterval(timer); if (reporter) clearInterval(reporter); } };
}
/* 압박 때 거절할 무거운 요청: 큰 업로드, 글쓰기 도우미, 검색, 외부 사이트를 부르는 조회 */
export const HEAVY_RE = /^\/api\/(?:ai\/|search$|live\/(?:search|assistance|detail|notice-check|img)$|catalog\/search$|community\/b\/[^/]+(?:\/\d+)?$)/;
export function isHeavy(method, path) {
  if (!HEAVY_RE.test(path)) return false;
  if (/^\/api\/community\/b\//.test(path)) return method === 'POST' || method === 'PUT';
  return true;
}

/* ---------- 실시간 스트림(SSE) 자리 관리 ----------
   앞단 프록시(Render·Vercel)는 방문자가 떠나도 서버 쪽 연결을 한동안 열어 둔다. 닫힘 신호만 믿으면
   떠난 사람의 자리가 계속 남아 상한이 차고, 그 뒤로는 아무도 붙지 못한다.
   그래서 연결마다 최대 유지 시간을 두고 서버가 먼저 끝낸다. 화면(EventSource)은 끊기면 스스로 다시 붙는다. */
/* group: 꾸밀 수 없는 상대 주소(프록시 서버 등). 방문자 주소(key)는 원본으로 직접 보내면 꾸밀 수 있으므로,
   key 를 바꿔 가며 전체 자리를 다 차지하지 못하게 상대 주소 하나가 잡을 수 있는 자리에도 상한을 둔다.
   evictAfterMs: 프록시를 거치면 브라우저가 연결을 닫아도 닫힘 신호가 오지 않는다(운영 실측: 열고 닫기 8번 뒤 9번째가 거절).
   그래서 방문자 상한에 닿았을 때 그 방문자의 가장 오래된 연결이 이 시간보다 오래됐으면 그것을 끝내고 새 연결을 받는다.
   살아 있던 연결이 끊긴 쪽은 브라우저(EventSource)가 다시 붙는다. */
export function createStreamSlots({ maxTotal = 300, maxPerKey = 8, maxPerGroup = Infinity, ttlMs = 3 * 60_000, evictAfterMs = Infinity, now = Date.now } = {}) {
  let total = 0;
  const perKey = new Map(); // key → Set(연결), 넣은 순서 = 오래된 순서
  const perGroup = new Map();
  return {
    get total() { return total; },
    count: (key) => perKey.get(key)?.size || 0,
    groupCount: (group) => perGroup.get(group) || 0,
    /** 자리가 없으면 false. 있으면 잡고, 닫히거나 시간이 지나면 한 번만 놓는다 */
    enter(key, req, res, group = '') {
      const list = perKey.get(key);
      const g = group ? perGroup.get(group) || 0 : 0;
      if (list && list.size >= maxPerKey) {
        const oldest = list.values().next().value;
        const freesGroup = oldest.group && oldest.group === group ? 1 : 0;
        if (now() - oldest.at < evictAfterMs || total - 1 >= maxTotal || g - freesGroup >= maxPerGroup) return false;
        oldest.end();
      } else if (total >= maxTotal || g >= maxPerGroup) return false;
      const entry = { at: now(), group, end: () => {} };
      let done = false, timer = null;
      const release = () => {
        if (done) return; done = true; clearTimeout(timer);
        total = Math.max(0, total - 1);
        const set = perKey.get(key);
        if (set) { set.delete(entry); if (!set.size) perKey.delete(key); }
        if (group) { const gc = (perGroup.get(group) || 1) - 1; if (gc <= 0) perGroup.delete(group); else perGroup.set(group, gc); }
      };
      entry.end = () => { try { res.end(); } catch { /* 이미 닫힘 */ } release(); };
      total++;
      if (!perKey.has(key)) perKey.set(key, new Set());
      perKey.get(key).add(entry);
      if (group) perGroup.set(group, (perGroup.get(group) || 0) + 1);
      timer = setTimeout(entry.end, ttlMs);
      timer.unref?.();
      res.once('close', release);
      req.once('close', release);
      return true;
    },
  };
}
