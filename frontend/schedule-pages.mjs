/* 검색 엔진과 링크 미리보기가 읽는 일정 페이지. 화면 앱과 같은 공개 조회 결과를 그대로 옮긴다(새로 지어내는 값 없음).
   사람이 다시 올리지 않아도 접수·공연이 바뀌면 이 페이지·RSS·캘린더가 함께 바뀐다. Vercel 함수(api/schedule.mjs)가 부른다. */
import { BEACON, SITE, esc, head, top } from './page-shell.mjs';

export const VIEWS = ['concerts', 'tickets'];
export const LANGS = ['ko', 'ja'];
export const pathOf = (lang, view) => `/schedule/${lang}/${view}/`;
const FEEDS = (lang) => ({ rss: `/schedule/${lang}/rss.xml`, ics: `/schedule/${lang}/tickets.ics` });
const T = {
  concerts: {
    title: [(n) => `내한 공연 일정 ${n} · J-POP 콘서트 예매처`, (n) => `K-POP 来日公演スケジュール ${n} · チケット販売先`],
    h1: ['내한 공연 일정', 'K-POP 来日公演日程'],
    lede: [(a, b) => `한국에서 열리는 일본 가수 공연 ${a}건을 날짜순으로 정리했습니다.${b ? ` 일본 가수인지 확인 중인 공연 ${b}건은 아래에 따로 적었습니다.` : ''} 예매는 각 예매처에서 합니다.`, (a, b) => `日本で開催されるK-POPアーティストの公演${a}件を日付順にまとめました。${b ? `アーティストの国籍を確認中の公演${b}件は下に分けています。` : ''}予約は各プレイガイドで行います。`],
  },
  tickets: {
    title: [(n) => `일본 콘서트 티켓 접수 일정 ${n} · 팬클럽 선행 마감`, (n) => `韓国公演・K-POP チケット受付スケジュール ${n}`],
    h1: ['일본 공연 티켓 접수 일정', 'K-POP チケット受付日程'],
    lede: [(a) => `지금 신청할 수 있거나 곧 열리는 접수 ${a}건을 마감이 가까운 순서로 적었습니다. 누가 신청할 수 있는지는 공식 공지에 적힌 말을 그대로 옮겼습니다.`, (a) => `受付中・まもなく開始の販売${a}件を締切の近い順にまとめました。申込条件は公式案内の表記をそのまま載せています。`],
  },
  other: ['일본 가수인지 확인 중인 공연', '国籍を確認中の公演'], tba: ['날짜는 예매처에서 확인', '日付は販売先で確認'],
  open: ['접수 시작', '受付開始'], close: ['마감', '締切'], cond: ['신청 조건(원문)', '申込条件'], when: ['공연일', '公演日'], where: ['공연장', '会場'], buy: ['예매처', '販売先'], round: ['접수', '受付'], area: ['대상 공연', '対象公演'],
  over: ['해외 거주자 접수', '海外在住者向け'], lottery: ['추첨', '抽選'], soon: ['접수 전', '受付前'], now: ['접수 중', '受付中'], sold: ['매진', '完売'],
  more: [(n) => `외 ${n}곳`, (n) => `ほか${n}会場`], shows: [(n) => `${n}회`, (n) => `${n}公演`],
  empty: ['지금 확인된 접수가 없습니다. 새 접수가 올라오면 이 페이지에 나옵니다.', '確認できている受付はありません。新しい受付が出ると、このページに表示されます。'],
  at: [(d) => `${d} 확인 · 한국·일본 시간(UTC+9)`, (d) => `${d} 確認 · 日本・韓国時間（UTC+9）`],
  ics: ['접수 마감을 내 캘린더에 넣기', '受付締切をカレンダーに入れる'], icsNote: ['휴대폰 캘린더에서 구독하면 새 접수와 마감이 자동으로 들어옵니다. 회원 가입은 필요 없습니다.', 'スマホのカレンダーで購読すると、新しい受付と締切が自動で入ります。会員登録は不要です。'],
  next: ['같이 보면 좋은 안내', 'あわせて読む'],
  dis: ['Lilac은 예매를 대신하거나 티켓을 팔지 않습니다. 일정과 조건은 바뀔 수 있으니 신청 전에 공식 페이지를 다시 확인하세요.', 'Lilacはチケットの販売や代行を行いません。日程や条件は変更される場合があります。申込前に公式ページをご確認ください。'],
};
const LINKS = {
  ko: [['/how-to/ko/japan-tickets/', '일본 공연 예매 방법'], ['/how-to/ko/fanclub/', '팬클럽 가입과 선행'], ['/fanclub-guide/ko/', '팀별 팬클럽 회비'], ['/how-to/ko/faq/', '자주 묻는 질문']],
  ja: [['/how-to/ja/korea-tickets/', '韓国公演チケットの取り方'], ['/how-to/ja/fanclub/', 'ファンクラブ入会と先行'], ['/fanclub-guide/ja/', 'アーティスト別の会費'], ['/how-to/ja/faq/', 'よくある質問']],
};
const https = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
const day = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s || '') ? s.slice(0, 10) : '');
const dot = (d) => d.replaceAll('-', '.');
const kst = (t) => new Date(t + 9 * 3600e3).toISOString();
const stamp = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? dot(kst(t).slice(0, 10)) + ' ' + kst(t).slice(11, 16) : ''; };
const flat = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const nameOf = (x, j) => (j ? x.performer || x.title : x.performerKo || x.performer || x.title);
/* 버스표처럼 공연이 아닌 상품은 뺀다 */
const isShow = (x) => x && x.title && x.kind !== 'goods' && !x.trade && !/シャトルバス|駐車券|주차권|셔틀버스/.test(x.title);

/** 같은 공연을 여러 예매처가 팔면 한 줄로 합치고 예매처만 나란히 둔다 */
export function mergeConcerts(items, today) {
  const out = [];
  for (const x of items.filter(isShow)) {
    const start = day(x.startDate), end = day(x.endDate) || start;
    if (end && end < today) continue;
    const shop = { name: x.providerLabel || '', url: https(x.url) };
    const keys = [x.performer, x.title].map((s) => flat(String(s || '').replace(/[(（][^)）]*[)）]/g, ''))).filter((s) => s.length > 2);
    const same = out.find((o) => keys.some((k) => o.keys.includes(k)) && (!start || !o.start || o.start === start));
    if (!same) { out.push({ ...x, start, end, keys, shops: [shop] }); continue; }
    if (!same.start && start) Object.assign(same, { start, end, venue: x.venue, city: x.city });
    if (shop.name && !same.shops.some((s) => s.name === shop.name)) same.shops.push(shop);
    same.keys.push(...keys);
    if (!x.unconfirmed) same.unconfirmed = false;
  }
  return out.sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'));
}
export function openTickets(items, now) {
  const at = (x) => Date.parse(x.closesAt || x.ticketOpenAt || '');
  return items.filter((x) => isShow(x) && !x.unconfirmed && x.status !== 'soldout' && x.status !== 'closed' && (Date.parse(x.closesAt || '') > now || Date.parse(x.ticketOpenAt || '') > now)).sort((a, b) => at(a) - at(b));
}
/* 접수 이름은 원문 그대로. 일본어 페이지에서는 한국 예매처가 늘 쓰는 세 낱말에만 뜻을 덧붙인다 */
const KO_SALE = { '팬클럽 선예매': 'ファンクラブ先行', 선예매: '先行予約', 일반예매: '一般予約', 티켓오픈: 'チケット発売' };
const roundOf = (x, j) => { const s = String(x.saleType || x.ticketOpenLabel || '').trim(), k = KO_SALE[s] || KO_SALE[s.replace(/\s/g, '')]; return j && k ? `${k}（${s}）` : s; };
const CSS2 = `.list{margin-top:36px}.row{padding:20px 0;border-top:1px solid var(--rule)}.row h3{margin:0;font-size:19px;line-height:1.35}.row .t{margin:2px 0 0;font-size:15px;color:#3a3540}.row dl{display:grid;grid-template-columns:auto 1fr;gap:3px 14px;margin:10px 0 0;font-size:15px}.row dt{color:var(--ink2);white-space:nowrap}.row dd{margin:0}.row dd a{display:inline-flex;align-items:center;min-height:44px;margin:-9px 14px -9px 0;font-weight:600;text-underline-offset:4px}.st{display:inline-block;margin:8px 6px 0 0;padding:2px 10px;border-radius:99px;background:var(--soft);font-size:13px;font-weight:600}.st.d{background:#f6e3dc}h2.m{margin:44px 0 10px;font-size:22px}`;
const dl = (rows) => `<dl>${rows.filter((r) => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const span = (a, b) => (!a ? '' : !b || a === b ? dot(a) : `${dot(a)} ~ ${dot(b)}`);
const title2 = (x, j) => (flat(x.title) !== flat(nameOf(x, j)) ? `<p class="t" data-content-original>${esc(x.title)}</p>` : '');
function concertRow(x, j) {
  const place = [x.venue, x.city].filter(Boolean).join(', ') + (x.venueCount > 1 ? ` ${T.more[j](x.venueCount - 1)}` : '');
  const shops = x.shops.filter((s) => s.url && s.name).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener nofollow">${esc(s.name)} ↗</a>`).join('');
  return `<article class="row"><h3>${esc(nameOf(x, j))}</h3>${title2(x, j)}${x.status === 'soldout' ? `<span class="st">${T.sold[j]}</span>` : ''}${dl([[T.when[j], span(x.start, x.end) + (x.showCount > 1 ? ` (${T.shows[j](x.showCount)})` : '')], [T.where[j], esc(place)], [T.buy[j], shops]])}</article>`;
}
function ticketRow(x, j, now) {
  const opens = Date.parse(x.ticketOpenAt || ''), closes = Date.parse(x.closesAt || ''), later = opens > now;
  const url = https(x.url);
  return `<article class="row"><h3>${esc(nameOf(x, j))}</h3>${title2(x, j)}<span class="st">${later ? T.soon[j] : T.now[j]}</span>${x.lottery ? `<span class="st">${T.lottery[j]}</span>` : ''}${x.overseasOk ? `<span class="st d">${T.over[j]}</span>` : ''}${dl([
    [T.round[j], esc(roundOf(x, j))], [T.open[j], later ? stamp(x.ticketOpenAt) : ''], [T.close[j], Number.isFinite(closes) ? `<b>${stamp(x.closesAt)}</b>` : ''], [T.cond[j], esc(x.condition || '')],
    [T.area[j], esc((x.saleScope || []).join(', '))], [T.when[j], span(day(x.startDate), day(x.endDate))], [T.where[j], esc((x.venue || '') + (x.venueCount > 1 ? ` ${T.more[j](x.venueCount - 1)}` : ''))],
    [T.buy[j], url ? `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(x.providerLabel || x.fanclub?.name || new URL(url).hostname)} ↗</a>` : '']])}</article>`;
}
export function schedulePage(view, lang, data, now) {
  const j = lang === 'ja' ? 1 : 0, t = T[view], today = kst(now).slice(0, 10), url = pathOf(lang, view), alt = { ko: pathOf('ko', view), ja: pathOf('ja', view) };
  let body, lede;
  if (view === 'concerts') {
    const all = mergeConcerts(data.items || [], today), sure = all.filter((x) => !x.unconfirmed), rest = all.filter((x) => x.unconfirmed);
    lede = t.lede[j](sure.length, rest.length);
    const months = Map.groupBy(sure, (x) => x.start.slice(0, 7));
    body = [...months].map(([m, xs]) => `<h2 class="m">${m ? (j ? `${m.slice(0, 4)}年${Number(m.slice(5))}月` : `${m.slice(0, 4)}년 ${Number(m.slice(5))}월`) : T.tba[j]}</h2>${xs.map((x) => concertRow(x, j)).join('')}`).join('') + (rest.length ? `<h2 class="m">${T.other[j]}</h2>${rest.map((x) => concertRow(x, j)).join('')}` : '');
  } else {
    const xs = openTickets(data.items || [], now);
    lede = t.lede[j](xs.length);
    body = xs.length ? xs.map((x) => ticketRow(x, j, now)).join('') : `<p class="note">${T.empty[j]}</p>`;
  }
  const years = `${today.slice(0, 4)}~${Number(today.slice(0, 4)) + 1}`, title = t.title[j](years), checked = Date.parse(data.fetchedAt || '') || now;
  const ld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, inLanguage: lang, dateModified: new Date(checked).toISOString(), url: SITE + url, publisher: { '@type': 'Organization', name: 'Lilac', url: SITE + '/' } };
  const feed = FEEDS(lang), other = view === 'concerts' ? 'tickets' : 'concerts';
  return `${head({ lang, title, desc: lede.slice(0, 155), url, alt, ld }).replace('</head>', `<link rel="alternate" type="application/rss+xml" title="Lilac" href="${SITE + feed.rss}"><style>${CSS2}</style></head>`)}${top(lang, j, alt[j ? 'ko' : 'ja'])}<main><h1>${t.h1[j]}</h1><p class="how">${T.at[j](stamp(new Date(checked).toISOString()))}</p><p class="lede">${esc(lede)}</p>
<p class="acts"><a class="btn s" href="${esc(SITE.replace(/^https:/, 'webcal:') + feed.ics)}">${T.ics[j]}</a><a class="btn l" href="${pathOf(lang, other)}">${T[other].h1[j]}</a></p><p class="how">${T.icsNote[j]}</p>
<section class="list">${body}</section>
<section><h2>${T.next[j]}</h2><p class="more">${LINKS[lang].map(([h, x]) => `<a href="${h}">${x}</a>`).join('')}</p></section>
<p class="dis">${T.dis[j]}</p></main><footer><a href="/">Lilac</a><a href="${esc(feed.rss)}">RSS</a></footer></div>${BEACON('schedule')}</body></html>`;
}
const line = (x, j) => `${nameOf(x, j)} · ${roundOf(x, j) || T.round[j]}`;
export function rss(lang, data, now) {
  const j = lang === 'ja' ? 1 : 0, link = SITE + pathOf(lang, 'tickets');
  const items = openTickets(data.items || [], now).slice(0, 40).map((x) => {
    const closes = stamp(x.closesAt), opens = Date.parse(x.ticketOpenAt || '') > now ? stamp(x.ticketOpenAt) : '';
    const text = [opens && `${T.open[j]} ${opens}`, closes && `${T.close[j]} ${closes}`, x.condition && `${T.cond[j]}: ${x.condition}`, x.venue && `${T.where[j]}: ${x.venue}`].filter(Boolean).join('\n');
    return `<item><title>${esc(line(x, j))}${closes ? ` (${T.close[j]} ${closes})` : ''}</title><link>${esc(link)}?utm_source=rss</link><guid isPermaLink="false">${esc(x.id)}|${esc(x.closesAt || x.ticketOpenAt)}</guid><description>${esc(text)}</description></item>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Lilac · ${T.tickets.h1[j]}</title><link>${link}</link><atom:link href="${SITE + FEEDS(lang).rss}" rel="self" type="application/rss+xml"/><description>${esc(T.dis[j])}</description><language>${lang}</language><lastBuildDate>${new Date(Date.parse(data.fetchedAt || '') || now).toUTCString()}</lastBuildDate>${items}</channel></rss>\n`;
}
const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
/* RFC 5545: 한 줄은 75옥텟까지. 글자 중간을 자르지 않는다 */
const fold = (s) => { const out = []; let cur = '', n = 0; for (const c of s) { const b = Buffer.byteLength(c); if (n + b > 73) { out.push(cur); cur = ' '; n = 1; } cur += c; n += b; } out.push(cur); return out.join('\r\n'); };
const utc = (t) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, '');
export function ics(lang, data, now) {
  const j = lang === 'ja' ? 1 : 0, made = utc(Date.parse(data.fetchedAt || '') || now), rows = [];
  const add = (x, at, kind) => {
    const t = Date.parse(at || '');
    if (!(t > now)) return;
    rows.push('BEGIN:VEVENT', `UID:${encodeURIComponent(x.id)}-${kind}@lilac`, `DTSTAMP:${made}`, `DTSTART:${utc(t)}`, `DTEND:${utc(t + 60e3)}`, `SUMMARY:${icsText(`[${T[kind][j]}] ${line(x, j)}`)}`, `DESCRIPTION:${icsText([x.condition && `${T.cond[j]}: ${x.condition}`, https(x.url), `${SITE + pathOf(lang, 'tickets')}?utm_source=calendar`].filter(Boolean).join('\n'))}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(line(x, j))}`, kind === 'close' ? 'TRIGGER:-P1D' : 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT');
  };
  for (const x of openTickets(data.items || [], now)) { add(x, x.ticketOpenAt, 'open'); add(x, x.closesAt, 'close'); }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lilac//schedule//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsText('Lilac ' + T.tickets.h1[j])}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H', ...rows, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
export function scheduleSitemap(now) {
  const today = kst(now).slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${VIEWS.flatMap((v) => LANGS.map((l) => `<url><loc>${SITE + pathOf(l, v)}</loc><lastmod>${today}</lastmod>${LANGS.map((x) => `<xhtml:link rel="alternate" hreflang="${x}" href="${SITE + pathOf(x, v)}"/>`).join('')}</url>`)).join('')}</urlset>\n`;
}

/** 요청 하나를 처리한다. 백엔드가 답하지 않거나 목록이 비정상으로 비면 빈 페이지를 저장하지 않고 503 을 준다 */
export function createScheduleHandler({ load, now = () => Date.now() }) {
  return async (req, res) => {
    const q = new URL(req.url, SITE).searchParams, lang = q.get('lang') === 'ja' ? 'ja' : 'ko', view = q.get('view') || '';
    const send = (code, type, body, age) => { res.statusCode = code; res.setHeader('Content-Type', type); res.setHeader('Cache-Control', age ? `public, max-age=0, s-maxage=${age}, stale-while-revalidate=86400` : 'no-store'); res.end(req.method === 'HEAD' ? '' : body); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain; charset=utf-8', 'method not allowed');
    if (view === 'sitemap') return send(200, 'application/xml; charset=utf-8', scheduleSitemap(now()), 3600);
    if (![...VIEWS, 'rss', 'ics'].includes(view)) return send(404, 'text/plain; charset=utf-8', 'not found');
    const kind = view === 'concerts' ? 'concerts' : 'tickets', edition = lang === 'ja' ? 'jp' : 'kr';
    let data;
    try { data = await load(kind, edition); if (!Array.isArray(data?.items) || (kind === 'concerts' && !data.items.length)) throw new Error('empty'); }
    catch { res.setHeader('Retry-After', '120'); return send(503, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>Lilac</title><p>${lang === 'ja' ? '日程を読み込めませんでした。少し待ってから開き直してください。' : '일정을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'} <a href="/">Lilac</a></p>`); }
    if (view === 'rss') return send(200, 'application/rss+xml; charset=utf-8', rss(lang, data, now()), 1800);
    if (view === 'ics') return send(200, 'text/calendar; charset=utf-8', ics(lang, data, now()), 1800);
    return send(200, 'text/html; charset=utf-8', schedulePage(view, lang, data, now()), 1800);
  };
}
