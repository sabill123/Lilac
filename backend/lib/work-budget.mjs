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
  return async (key, run, heavy = false) => {
    if (active.has(key)) return active.get(key).promise;
    const start = rss();
    if (start >= limit || active.size >= max || (heavy && [...active.values()].some((x) => x.heavy))) {
      log('[budget] deferred', key, Math.round(start / 1048576));
      return { lastError: 'budget_deferred' };
    }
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
}
export const scheduled = createBudget({ limit: (Number(process.env.LILAC_RSS_LIMIT_MB) || 385) * 1048576 });
