import {guide} from '../membership/guides';
import { getLocale } from '../i18n';
import { state } from '../state';
import { esc, ticketNow, photoSrc, photoFallback, PHOTO_ERROR } from '../ui';
import notices from './notices.json';
import sources from './sources.json';
import { phase } from './rules';
import type { Notice } from './rules';
export { notices, sources };
export const ja = () => getLocale() === 'ja';
export const l = (ko: string, jp: string) => (ja() ? jp : ko);
export const tr = (pair: string[]) => pair[+ja()];
export const fmt = (s: string | number) =>
  new Date(new Date(s).getTime() + 9 * 3600000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ')
    .replaceAll('-', '.');
export const findNotice = (id?: string | null) => notices.find((n) => n.artist === id);
export const route = (n: Notice) => '#/plan/' + n.slug;
export const source = (id: string) => sources[id as keyof typeof sources];
export const version = (n: Notice) => n.proof.map((id) => source(id).hash.slice(0, 10)).join('');
export const ext = (url: string, text: string, cls = '') =>
  `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
export type Proof = Record<string, { state: string; at: number; hash: string }>;
export function verified(n: Notice, data: Proof | null, now: number | null) {
  if (!data || now === null || !n.proof.length) return false;
  return n.proof.every((k) => {
    const x = data[k],
      s = source(k);
    // Until the first poll, use the reviewed copy for at most 24 hours, never after a failed poll.
    if (!x || x.hash !== s.hash) return false;
    if (x.state === 'reviewed') return x.at === Date.parse(s.checked) && now >= x.at && now - x.at < 86400000;
    return x.state === 'same' && now >= x.at && now - x.at < 3600000;
  });
}
export async function check(): Promise<Proof | null> {
  try {
    const r = await fetch('/api/live/notice-check', { cache: 'no-store', signal: AbortSignal.timeout(6500) });
    if (!r.ok) return null;
    const d = await r.json();
    return d && typeof d === 'object' && !Array.isArray(d) ? d : null;
  } catch {
    return null;
  }
}
export function related(id?: string | null) {
  const n = findNotice(id);
  return n
    ? `<a class="pl-link" href="${route(n)}">${esc(n.name)} · ${tr(n.city)} ${n.rounds.every((r) => 'archive' in r && r.archive) ? l('지난 접수 조건', '過去の受付条件') : l('응모 조건 비교', '申込条件の比較')} →</a>`
    : '';
}
const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.ー·-]/gu, '');
export function directory(query = '', emergency = false) {
  const q = norm(query);
  const rows = notices
    .filter((n) =>
      q
        ? [n.name, n.title, ...n.aliases, ...n.city, n.place].some(
            (x) => norm(x).includes(q) || q.includes(norm(x)),
          )
        : state.edition === 'all' || n.edition === state.edition,
    )
    .sort(
      (a, b) =>
        Number(state.follows.some((f) => f.artistId === b.artist)) -
        Number(state.follows.some((f) => f.artistId === a.artist)),
    );
  if (!rows.length) return '';
  return `<section class="pl-list" translate="no"><h2>${emergency ? l('저장된 공식 안내', '保存済みの公式案内') : l('해외 팬 응모 안내', '海外ファンの申込案内')}</h2>${rows
    .map((n) => {
      const next = n.rounds.find((r) => phase(r, ticketNow()) !== 'closed');
      const photo=guide(n.artist)?.photo;return `<div data-band="${esc(n.artist)}"><a href="${route(n)}">${photo?`<img src="${esc(photoSrc(photo,480))}"${photoFallback(photo,photoSrc(photo,480))} loading="lazy" alt="" referrerpolicy="no-referrer" onerror="${PHOTO_ERROR}">`:""}<b>${esc(n.name)} · ${tr(n.city)}<small>${esc(n.title)}</small></b><span>${next ? l('공고상 마감', '告知上の締切') + ' ' + fmt(next.end) : l('지난 접수 · 조건 보기', '過去の受付・条件を見る')} →</span></a>${emergency ? ext(source(n.proof[0]).url, l('공식 공지', '公式発表')) : ''}</div>`;
    })
    .join('')}</section>`;
}
