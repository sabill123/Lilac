/* 방문 집계 — 쿠키·외부 분석 도구 없이 하루 단위로 페이지뷰·방문자 수·유입 경로만 센다.
   방문자는 (IP + 브라우저 종류 + 날짜 + 서버 비밀값)의 해시로만 구분하고, IP 는 저장하지 않는다.
   날짜가 바뀌면 해시가 달라져 며칠에 걸친 추적은 되지 않는다. 지난 날은 숫자만 남긴다. */
import { createHash, randomBytes } from 'node:crypto';

const BOT_RE = /bot|crawl|spider|slurp|preview|headless|curl|wget|python|node-fetch|axios|monitor|uptime|lighthouse|pingdom|scrap|lilac-self-ping/i;
const ROUTE_RE = /^[a-z][a-z0-9-]{0,23}$/;
const HOST_RE = /^(?=.{3,80}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const UTM_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const KEEP_DAYS = 35;
const MAX_VISITORS = 80_000;
const MAX_KEYS = 60;
const kstDay = (t) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);

export function createMetrics({ readJson, writeJson, now = () => Date.now(), flushMs = 60_000, log = console.warn } = {}) {
  let state = null, dirty = false, seen = new Set(), seenDay = '';
  const load = async () => {
    if (state) return state;
    const saved = await readJson('metrics', null).catch(() => null);
    state = saved && typeof saved === 'object' && saved.days ? saved : { secret: randomBytes(16).toString('hex'), days: {}, seen: { day: '', ids: [] } };
    if (!state.secret) state.secret = randomBytes(16).toString('hex');
    seenDay = state.seen?.day || ''; seen = new Set(state.seen?.ids || []);
    return state;
  };
  const day = (d) => (state.days[d] ||= { views: 0, visitors: 0, routes: {}, refs: {}, utm: {}, signups: 0, posts: 0 });
  const bump = (map, key) => { if (key in map || Object.keys(map).length < MAX_KEYS) map[key] = (map[key] || 0) + 1; else map._other = (map._other || 0) + 1; };
  const roll = (d) => {
    if (seenDay === d) return;
    seenDay = d; seen = new Set();
    const keep = Object.keys(state.days).sort().slice(-KEEP_DAYS);
    for (const k of Object.keys(state.days)) if (!keep.includes(k)) delete state.days[k];
  };
  async function hit({ ip = '', ua = '', route = '', ref = '', utm = '' } = {}) {
    if (!ua || BOT_RE.test(ua)) return false;
    await load();
    const d = kstDay(now()); roll(d);
    const rec = day(d);
    rec.views++;
    bump(rec.routes, ROUTE_RE.test(route) ? route : route === '' ? 'home' : 'other');
    const id = createHash('sha256').update(`${state.secret}|${d}|${ip}|${ua.slice(0, 160)}`).digest('base64url').slice(0, 11);
    if (!seen.has(id) && seen.size < MAX_VISITORS) {
      seen.add(id); rec.visitors++;
      /* 유입 경로는 그날 처음 온 방문에서만 센다 */
      const host = String(ref || '').toLowerCase().replace(/^www\./, '');
      bump(rec.refs, HOST_RE.test(host) ? host : 'direct');
      const u = String(utm || '').toLowerCase();
      if (UTM_RE.test(u)) bump(rec.utm, u);
    }
    dirty = true;
    return true;
  }
  async function count(what) {
    if (what !== 'signups' && what !== 'posts') return;
    await load(); const d = kstDay(now()); roll(d); day(d)[what]++; dirty = true;
  }
  async function flush() {
    if (!dirty || !state) return false;
    dirty = false;
    state.seen = { day: seenDay, ids: [...seen] };
    try { await writeJson('metrics', state); return true; } catch (e) { dirty = true; log('[lilac] 방문 집계 저장 실패:', e?.message || e); return false; }
  }
  const timer = flushMs > 0 ? setInterval(() => { void flush(); }, flushMs) : null;
  timer?.unref?.();
  const rows = (n) => Object.keys(state.days).sort().slice(-n).map((date) => ({ date, ...state.days[date] }));
  /* 유입을 네 갈래로만 묶는다. 어느 사이트인지는 공개하지 않는다 */
  const channel = (h) => (h === 'direct' ? 'direct' : /^(google|bing|duckduckgo|yandex)\.|(^|\.)search\.(naver|daum|yahoo)\./.test(h) ? 'search' : 'other');
  /* 공개 요약: 날짜별 합계와, 우리가 링크에 붙인 utm_source·검색/직접/그 밖의 합계만. 사이트별·화면별 수는 관리자용에만 싣는다 */
  async function summary(n = 14) {
    await load();
    const days = rows(Math.min(Math.max(Number(n) || 14, 1), KEEP_DAYS)).map(({ date, views, visitors, signups, posts }) => ({ date, views, visitors, signups, posts }));
    const source = { search: 0, direct: 0, other: 0 }, campaign = {};
    for (const x of rows(Math.min(Math.max(Number(n) || 14, 1), KEEP_DAYS))) {
      for (const [h, c] of Object.entries(x.refs || {})) source[channel(h)] += c;
      for (const [u, c] of Object.entries(x.utm || {})) if (/^(dc|rss|calendar|push|x|insta|threads|naver|theqoo)(-[a-z0-9-]{1,24})?$/.test(u)) campaign[u] = (campaign[u] || 0) + c;
    }
    return { timezone: 'Asia/Seoul', days, source, campaign, total: days.reduce((a, x) => ({ views: a.views + x.views, visitors: a.visitors + x.visitors, signups: a.signups + x.signups, posts: a.posts + x.posts }), { views: 0, visitors: 0, signups: 0, posts: 0 }), note: 'visitors = 날짜별 방문자 수의 합(여러 날 온 사람은 날마다 한 번씩 센다). 검색 로봇은 뺀다.' };
  }
  async function detail(n = 14) { await load(); return { timezone: 'Asia/Seoul', days: rows(Math.min(Math.max(Number(n) || 14, 1), KEEP_DAYS)) }; }
  return { hit, count, flush, summary, detail, stop: () => timer && clearInterval(timer) };
}
