// Keep completed values by file revision. Share the *pending* read too: concurrent
// first hits used to decode the 19 MB catalogue once per request.
export function revisionReader(revision, read, empty) {
  let last,
    value = empty,
    pending;
  return () => {
    if (pending) return pending;
    pending = (async () => {
      const rev = await revision();
      if (last !== rev) {
        const next = await read();
        if (next?.artists && typeof next.artists === 'object') {
          value = next;
          last = rev;
        }
      }
      return value;
    })()
      .catch(() => value)
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}

export function createBudget({
  max = 2,
  rss = () => process.memoryUsage.rss(),
  limit = 385 * 1048576,
  log = console.warn,
} = {}) {
  const active = new Map();
  /* 미룬 이유를 나눠 센다. 예전 기록은 "deferred charts 358"뿐이라 자리가 없어 기다린 것도 메모리 부족으로 읽혔다 */
  const deferred = { memory: 0, busy: 0, heavy: 0 };
  const waiting = new Map();
  const scheduled = async (key, run, heavy = false) => {
    if (active.has(key)) return active.get(key).promise;
    const start = rss();
    const reason = start >= limit ? 'memory' : heavy && [...active.values()].some((x) => x.heavy) ? 'heavy' : active.size >= max ? 'busy' : null;
    if (reason) {
      deferred[reason]++;
      /* 같은 작업이 같은 이유로 계속 기다리면 처음 한 번만 적는다 */
      if (waiting.get(key) !== reason) log('[budget] deferred', key, reason, Math.round(start / 1048576), reason === 'memory' ? '' : `(${[...active.keys()].join(', ')})`);
      waiting.set(key, reason);
      return { lastError: 'budget_deferred' };
    }
    waiting.delete(key);
    const promise = Promise.resolve()
      .then(run)
      .finally(() => {
        active.delete(key);
        if (process.env.LILAC_PROFILE_MEMORY === '1')
          log('[budget]', key, Math.round(start / 1048576), Math.round(rss() / 1048576));
      });
    active.set(key, { promise, heavy });
    return promise;
  };
  scheduled.stats = () => ({ active: [...active.keys()], waiting: [...waiting.keys()], deferred: { ...deferred } });
  return scheduled;
}
export const scheduled = createBudget({ limit: (Number(process.env.LILAC_RSS_LIMIT_MB) || 385) * 1048576 });
