const clean = (s, max) =>
  typeof s === 'string' && s.length > 0 && s.length <= max && !/[\u0000-\u001f\u007f]/u.test(s);
export function validEvent(x) {
  return (
    x &&
    typeof x === 'object' &&
    !Array.isArray(x) &&
    Object.keys(x).every((k) =>
      ['id', 'title', 'at', 'route', 'kind', 'done', 'alert', 'version'].includes(k),
    ) &&
    clean(x.title, 180) &&
    clean(x.id, 300) &&
    clean(x.route, 450) &&
    /^#\/(?:plan|concert|fanclub|release|artist)\/[\p{L}\p{N}._%~-]+$/u.test(x.route) &&
    ['start', 'end', 'result', 'pay', 'show', 'ticket', 'renew', 'sale', 'release'].includes(x.kind) &&
    typeof x.at === 'string' &&
    /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?(?:Z|\+09:00)$/.test(x.at) &&
    Number.isFinite(Date.parse(x.at)) &&
    typeof x.alert === 'boolean' &&
    typeof x.done === 'boolean' &&
    (!('version' in x) || clean(x.version, 128))
  );
}
export function installAgenda(app, { requireUser, readJson, writeJson, userPath }) {
  const key = (req) => userPath(req.user.id, 'agenda');
  const read = (req) => readJson(key(req), { rev: 0, items: [] });
  app.get(
    '/api/agenda',
    requireUser(async (req, res) => res.set('Cache-Control', 'private,no-store').json(await read(req))),
  );
  // requireUser serializes mutations per authenticated account. Reject stale tabs; never merge silently.
  app.put(
    '/api/agenda',
    requireUser(async (req, res) => {
      const { rev, items } = req.body || {};
      if (
        !Number.isSafeInteger(rev) ||
        !Array.isArray(items) ||
        items.length > 120 ||
        !items.every(validEvent) ||
        new Set(items.map((x) => x.id)).size !== items.length
      )
        return res.status(400).json({ code: 'INVALID_INPUT' });
      const current = await read(req);
      if (current.rev !== rev) return res.status(409).json({ code: 'AGENDA_CHANGED' });
      const next = { rev: rev + 1, items };
      await writeJson(key(req), next);
      res.json(next);
    }),
  );
}
