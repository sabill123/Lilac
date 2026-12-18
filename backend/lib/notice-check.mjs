import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
// Only locally reviewed public pages. No input from requests, no cookies or redirects.
export function digest(html, scope) {
  // Compare the actual notice, not view counters, recommendations or unrelated sale tabs.
  if (scope === 'melon') {
    const article = html.match(/<div class="box_concert_time">([\s\S]*?)<div class="box_agency">/);
    if (!article) throw Error('notice body missing');
    html = article[1];
  }
  if (scope === 'mgtour') {
    const anchor = html.indexOf('2_6f4f6f420063c8180aec3dfc7350ed39');
    const start = html.lastIndexOf('<h3 class="slide-toggle">', anchor),
      end = html.indexOf('<h3 class="slide-toggle">', anchor);
    if (anchor < 0 || start < 0 || end < 0) throw Error('sale section missing');
    html = html.slice(start, end);
  }
  const content = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a\b[^>]*?href=["'](https?:\/\/[^"']+)["'][^>]*>/gi, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return createHash('sha256').update(content).digest('hex');
}
export function monitor(sources, get = fetch) {
  const status = Object.create(null);
  for (const [id, item] of Object.entries(sources))
    status[id] = { state: 'reviewed', at: Date.parse(item.checked), hash: item.hash };
  let running;
  async function check() {
    for (const [id, item] of Object.entries(sources)) {
      let state = 'unavailable';
      try {
        const url = new URL(item.url);
        if (
          url.protocol !== 'https:' ||
          !['member.vaundy.jp', 'mrsgreenapple.com', 'ticket.melon.com'].includes(url.host)
        )
          throw Error();
        const r = await get(url, { redirect: 'error', signal: AbortSignal.timeout(9000) });
        if (!r.ok || !r.body) throw Error();
        let size = 0;
        const buffers = [];
        for await (const b of r.body) {
          size += b.length;
          if (size > 1250000) throw Error();
          buffers.push(b);
        }
        state = digest(Buffer.concat(buffers).toString(), id) === item.hash ? 'same' : 'changed';
      } catch {
        /* no upstream details in responses */
      }
      status[id] = { state, at: Date.now(), hash: item.hash };
      if (state !== 'same') console.warn('[notice]', id, state);
    }
  }
  return {
    status,
    refresh: () =>
      (running ||= check().finally(() => {
        running = null;
      })),
  };
}
export function installNotices(app, schedule) {
  const sources = JSON.parse(
    readFileSync(new URL('../../frontend/src/app/pilot/sources.json', import.meta.url)),
  );
  const m = monitor(sources);
  app.get('/api/live/notice-check', (_req, res) => res.set('Cache-Control', 'no-store').json(m.status));
  if (process.env.LILAC_DISABLE_BACKGROUND !== '1') {
    schedule(m.refresh, 3000);
    schedule(m.refresh, 30 * 60000, true);
  }
}
