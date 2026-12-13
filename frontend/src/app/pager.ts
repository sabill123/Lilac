/* 번호 페이지네이션 — 주소(?page=N)에 현재 쪽이 남아, 뒤로 가기·공유·새로 고침에도 같은 쪽이 열린다.
   1 … 4 5 [6] 7 8 … 20 형태. 휴대폰에서는 가운데 번호를 줄이고 "6 / 20"을 함께 보여 준다. */
import { getLocale } from './i18n';
import { esc, icon } from './ui';

export function pageWindow(page: number, pages: number, span = 2): (number | '…')[] {
  if (pages <= 1) return [1];
  const out: (number | '…')[] = [];
  const from = Math.max(2, page - span), to = Math.min(pages - 1, page + span);
  out.push(1);
  if (from > 2) out.push('…');
  for (let i = from; i <= to; i++) out.push(i);
  if (to < pages - 1) out.push('…');
  out.push(pages);
  return out;
}

export function pagerHtml(page: number, pages: number, href: (p: number) => string, total?: number) {
  if (pages <= 1) return '';
  const ja = getLocale() === 'ja';
  const lab = { prev: ja ? '前のページ' : '이전 쪽', next: ja ? '次のページ' : '다음 쪽', nav: ja ? 'ページ' : '쪽 이동', of: (p: number) => (ja ? `${p}ページ` : `${p}쪽`) };
  const a = (p: number, body: string, cls = '', label = '') => `<a class="pg-b ${cls}" href="${esc(href(p))}"${label ? ` aria-label="${esc(label)}"` : ''}${p === page ? ' aria-current="page"' : ''}>${body}</a>`;
  const off = (body: string, label: string) => `<span class="pg-b is-off" aria-disabled="true" aria-label="${esc(label)}">${body}</span>`;
  return `<nav class="pg" aria-label="${esc(lab.nav)}">
    ${page > 1 ? a(page - 1, icon('i-chev-l', 'ic xs'), 'pg-arrow', lab.prev) : off(icon('i-chev-l', 'ic xs'), lab.prev)}
    <span class="pg-nums">${pageWindow(page, pages).map((x) => x === '…' ? '<span class="pg-gap" aria-hidden="true">…</span>' : a(x, String(x), x === page ? 'on' : '', lab.of(x))).join('')}</span>
    <span class="pg-now" aria-hidden="true"><b>${page}</b> / ${pages}</span>
    ${page < pages ? a(page + 1, icon('i-chev-r', 'ic xs'), 'pg-arrow', lab.next) : off(icon('i-chev-r', 'ic xs'), lab.next)}
    ${typeof total === 'number' ? `<span class="pg-total">${ja ? `全${total.toLocaleString()}件` : `전체 ${total.toLocaleString()}건`}</span>` : ''}
  </nav>`;
}
