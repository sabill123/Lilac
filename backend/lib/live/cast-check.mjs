/* 공연 출연자 확인(ぴあ 이벤트 페이지)을 화면이 기다릴 수 있는 만큼만 기다린다.
 * 예전에는 검색 결과를 한 건씩 차례로 확인해서, 후보가 17건인 팀의 첫 화면이 21초 걸렸다(2026-12-23 격리 시험).
 * 여기서는 서버 전체에서 동시에 max건만 확인하고, budgetMs가 지나면 그때까지 확인된 것만 먼저 돌려준다.
 * 남은 확인은 뒤에서 계속하고 끝나면 onLate로 알린다. 확인하지 못한 공연을 이 팀 공연이라고 하지 않는다. */
export function createCastCheck({ max = 4, maxQueue = 200 } = {}) {
  let busy = 0;
  const queue = [], flying = new Map();
  const next = () => { while (busy < max && queue.length) { busy++; queue.shift()().finally(() => { busy--; next(); }); } };
  /* 같은 확인이 이미 진행 중이면 그 결과를 같이 쓴다. 대기가 너무 길면 이번에는 확인하지 않은 것으로 둔다 */
  function once(key, run) {
    if (flying.has(key)) return flying.get(key);
    if (queue.length >= maxQueue) return Promise.resolve(false);
    const p = new Promise((done) => queue.push(() => Promise.resolve().then(run).then((v) => done(v === true), () => done(false)))).finally(() => flying.delete(key));
    flying.set(key, p); next();
    return p;
  }
  async function within(items, check, { budgetMs = 2500, onLate } = {}) {
    const ok = new Set(); let left = items.length, timer;
    if (!left) return { items: [], pending: 0 };
    const all = Promise.all(items.map((it) => Promise.resolve(check(it)).catch(() => false).then((v) => { left--; if (v) ok.add(it); })));
    await Promise.race([all, new Promise((r) => { timer = setTimeout(r, budgetMs); })]);
    clearTimeout(timer);
    const now = items.filter((it) => ok.has(it)), pending = left;
    if (pending) all.then(() => { if (ok.size > now.length) onLate?.(ok.size - now.length); });
    return { items: now, pending };
  }
  return { once, within, stats: () => ({ busy, queued: queue.length }) };
}
