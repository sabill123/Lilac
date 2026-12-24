/* 팬클럽 가입 가이드를 검색 엔진과 링크 미리보기가 읽을 수 있는 정적 페이지로 만든다.
   화면 앱은 # 주소를 쓰기 때문에 검색 엔진이 팀별 화면을 따로 읽지 못한다.
   내용은 앱과 같은 자료(src/app/membership/guides.ts + more.json)에서만 가져온다. */
import { build } from 'esbuild';
export const SITE = (process.env.LILAC_SITE_URL || 'https://lilac-wheat.vercel.app').replace(/\/$/, '');
const esc = (s) => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const https = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const dot = (d) => String(d || '').replaceAll('-', '.');
export const slugOf = (id) => String(id).normalize('NFC');
export const pathOf = (lang, id) => `/fanclub-guide/${lang}/${id === undefined ? '' : encodeURIComponent(slugOf(id)) + '/'}`;
export async function loadGuides() {
  const r = await build({ entryPoints: [new URL('./src/app/membership/guides.ts', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' });
  const m = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
  const all = { ...m.surveyed, ...m.reviewed };
  return Object.entries(all).map(([id, g]) => ({ id, g, checked: g.checked || m.reviewDate, direct: Object.hasOwn(m.reviewed, id) })).sort((a, b) => a.g.name.localeCompare(b.g.name, 'ko'));
}
const T = {
  kicker: ['팬클럽 가입 가이드', 'ファンクラブ入会ガイド'],
  title: (g) => [`${g.name} 팬클럽 가입 방법 · ${g.club} 회비·결제·갱신`, `${g.name} ファンクラブ入会方法 · ${g.club} 会費・支払い・更新`],
  ovs: ['일본 밖에 사는 경우 (한국 등)', '日本国外にお住まいの場合'],
  jp: ['일본에 사는 경우', '日本にお住まいの場合'],
  both: ['공식 표기 회비', '公式記載の会費'],
  noOvs: ['일본 밖 거주자용 코스는 따로 확인된 것이 없습니다. 가입 전에 공식 입회 안내에서 「日本以外にお住まいの方」「海外」 표기를 확인하세요.', '日本国外在住者向けのコースは確認できていません。入会前に公式案内の「日本以外にお住まいの方」「海外」の記載をご確認ください。'],
  pay: ['결제', '支払い'], renew: ['갱신·해지', '更新・解約'],
  tax: { in: ['세금 포함', '税込'], ex: ['세금 별도', '税別'], unknown: ['세금 표기 미확인', '税表記は未確認'] },
  conflict: ['공식 페이지끼리 금액이 다릅니다. 결제 직전 청구액을 확인하세요.', '公式ページ間で金額が異なります。確定前に請求額をご確認ください。'],
  monthly: ['월간', '月額'],
  steps: ['가입 순서', '入会の手順'],
  unknown: ['확인하지 못한 항목', '確認できなかった項目'],
  tickets: ['해외 거주자 티켓 신청', '海外在住者のチケット申込'],
  ticketsAt: (d) => [`${dot(d)} 공식 페이지에서 확인했습니다.`, `${dot(d)} 公式ページで確認しました。`],
  reports: ['이용자 제보', '利用者からの情報'],
  reportFrom: ['디시인사이드 댓글', 'DCInsideのコメント'],
  state: { match: ['공식 안내와 일치', '公式案内と一致'], part: ['일부만 공식 확인', '一部のみ公式で確認'], open: ['공식 확인 안 됨', '公式未確認'] },
  sources: ['확인한 공식 페이지', '確認した公式ページ'],
  official: ['공식 가입 페이지 열기', '公式入会ページを開く'],
  inApp: ['Lilac에서 입력 예시·후기 보기', 'Lilacで入力例・体験談を見る'],
  direct: (d) => [`${dot(d)} 공식 가입 화면에서 직접 확인했습니다.`, `${dot(d)} 公式入会画面で直接確認しました。`],
  full: (d) => [`${dot(d)} 공식 입회 안내 페이지를 열어 확인했습니다.`, `${dot(d)} 公式入会案内ページを開いて確認しました。`],
  excerpt: (d) => [`${dot(d)} 공식 페이지의 검색 발췌로 확인했습니다. 원문 전체는 열어 보지 못한 항목이 있습니다.`, `${dot(d)} 公式ページの検索抜粋で確認しました。全文を確認できていない項目があります。`],
  disclaimer: ['라일락은 팬이 정보를 나누는 곳이며 가입·결제를 대신하지 않습니다. 가입과 결제는 공식 사이트에서 직접 합니다. 금액과 조건은 바뀔 수 있으니 결제 직전에 공식 화면을 다시 확인하세요.', 'Lilacはファン同士の情報共有サービスで、入会・決済の代行は行いません。入会と決済は公式サイトでご自身で行ってください。金額や条件は変更される場合があります。確定前に公式画面をご確認ください。'],
  other: ['다른 팀 가이드', 'ほかのガイド'], all: ['전체 보기', 'すべて見る'], home: ['Lilac 홈', 'Lilac ホーム'],
  indexTitle: ['J-POP·K-POP 공식 팬클럽 가입 방법 모음 · 회비·결제·갱신', 'J-POP・K-POP 公式ファンクラブ入会方法まとめ · 会費・支払い・更新'],
  indexLede: (n, d) => [`공식 페이지에서 확인한 ${n}팀의 팬클럽 가입 순서와 거주지별 회비, 결제·갱신 방법입니다. 팀마다 확인한 날과 근거 링크를 함께 적었습니다. (${dot(d)} 기준)`, `公式ページで確認した${n}組のファンクラブ入会手順、居住地別の会費、支払い・更新方法です。確認日と根拠リンクを併記しています。（${dot(d)}時点）`],
  from: ['부터', '〜'], lang: ['日本語', '한국어'],
};
const CSS = `:root{--bg:#fbfaf8;--ink:#17141c;--ink2:#5d5666;--rule:#e6e1ec;--ac:#6d45b3;--soft:#efe8fb;--warn:#f6efdc}*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font:16.5px/1.8 Pretendard,"Pretendard Variable","Noto Sans KR","Hiragino Sans","Yu Gothic",system-ui,sans-serif;-webkit-font-smoothing:antialiased;word-break:keep-all;overflow-wrap:anywhere}a{color:inherit}.w{max-width:760px;margin:0 auto;padding:0 24px}header.top{display:flex;align-items:center;justify-content:space-between;height:64px}.logo{display:inline-flex;align-items:center;min-height:44px;font-weight:800;font-size:20px;letter-spacing:-.02em;text-decoration:none}.logo i{color:var(--ac);font-style:normal}.lang{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:99px;background:var(--soft);font-size:14px;font-weight:600;text-decoration:none}.k{margin:40px 0 0;font-size:14px;font-weight:600;color:var(--ac)}h1{margin:8px 0 6px;font-size:clamp(34px,8vw,56px);line-height:1.08;letter-spacing:-.04em}.club{margin:0;font-size:19px;font-weight:600}.how{margin:14px 0 0;font-size:13.5px;color:var(--ink2)}.lede{margin:22px 0 0;font-size:18px;color:#3a3540}.acts{display:flex;flex-wrap:wrap;gap:10px;margin:28px 0 0}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:0 24px;border-radius:99px;font-weight:700;font-size:15.5px;text-decoration:none;transition:transform .15s}.btn:active{transform:scale(.985)}.btn.s{background:var(--ink);color:#fff}.btn.l{background:var(--soft)}h2{margin:64px 0 6px;font-size:26px;letter-spacing:-.03em;line-height:1.25}.plan{padding:22px 0;border-top:1px solid var(--rule)}.plan:last-of-type{border-bottom:1px solid var(--rule)}.ph{display:flex;justify-content:space-between;align-items:baseline;gap:16px;flex-wrap:wrap}.ph b{font-size:18px}.price{font-size:24px;font-weight:800;letter-spacing:-.02em}.tag{display:inline-block;margin-left:8px;padding:2px 9px;border-radius:99px;background:var(--soft);font-size:12.5px;font-weight:600;vertical-align:3px}.plan p{margin:8px 0 0;color:#3a3540}.plan dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:12px 0 0;font-size:15px}.plan dt{color:var(--ink2);white-space:nowrap}.plan dd{margin:0}.warn{margin:12px 0 0;padding:12px 16px;border-radius:14px;background:var(--warn);font-size:14.5px}.note{margin:14px 0 0;padding:16px 18px;border-radius:16px;background:var(--soft);font-size:15px}ol.steps{list-style:none;margin:14px 0 0;padding:0;counter-reset:s}ol.steps li{counter-increment:s;display:grid;grid-template-columns:44px 1fr;padding:18px 0;border-top:1px solid var(--rule)}ol.steps li:before{content:counter(s,decimal-leading-zero);font-size:14px;font-weight:700;color:var(--ac);padding-top:3px}ul.plan>.tag{margin-left:0}.from{display:flex;flex-wrap:wrap;align-items:center;gap:0 6px;margin:4px 0 0;color:var(--ink2);font-size:14px}.from a{display:inline-flex;align-items:center;min-height:44px}.un{margin:12px 0 0;padding-left:20px;color:#3a3540;font-size:15.5px}.src{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0}.src a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border-radius:12px;background:#efece5;font-size:13.5px;text-decoration:none}.dis{margin:56px 0 0;padding-top:20px;border-top:1px solid var(--rule);font-size:13.5px;color:var(--ink2)}.more{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0}.more a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border-radius:99px;box-shadow:inset 0 0 0 1px var(--rule);font-size:14px;text-decoration:none}footer{margin:48px 0 64px;font-size:13.5px;color:var(--ink2)}footer a{display:inline-flex;align-items:center;min-height:44px;margin-right:16px}.list{margin:28px 0 0;border-top:1px solid var(--rule)}.list a{display:grid;grid-template-columns:1fr auto;gap:4px 16px;padding:18px 0;border-bottom:1px solid var(--rule);text-decoration:none}.list b{font-size:19px;letter-spacing:-.02em}.list span{font-size:14px;color:var(--ink2)}.list em{font-style:normal;font-weight:700;white-space:nowrap;align-self:center;grid-row:span 2}@media(prefers-reduced-motion:no-preference){main>*{animation:up .6s both cubic-bezier(.2,.7,.2,1)}main>*:nth-child(2){animation-delay:.06s}main>*:nth-child(3){animation-delay:.12s}main>*:nth-child(4){animation-delay:.18s}main>*:nth-child(n+5){animation-delay:.24s}@keyframes up{from{opacity:0;transform:translateY(12px)}}}@media(max-width:520px){.w{padding:0 20px}.btn{flex:1 1 100%}h2{margin-top:48px;font-size:23px}}`;
const BEACON = `<script>try{var b={r:'fanclub-guide'},h=document.referrer?new URL(document.referrer).hostname:'';if(h&&h!==location.hostname)b.ref=h;var u=new URLSearchParams(location.search).get('utm_source');if(u)b.u=u.slice(0,40);fetch('/api/hit',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).catch(function(){})}catch(e){}</script>`;
const head = ({ lang, title, desc, url, alt, ld }) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${esc(title)} | Lilac</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(SITE + url)}"><link rel="alternate" hreflang="ko" href="${esc(SITE + alt.ko)}"><link rel="alternate" hreflang="ja" href="${esc(SITE + alt.ja)}"><link rel="alternate" hreflang="x-default" href="${esc(SITE + alt.ko)}"><meta property="og:type" content="article"><meta property="og:site_name" content="Lilac"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(SITE + url)}"><meta property="og:image" content="${SITE}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="${lang === 'ja' ? 'ja_JP' : 'ko_KR'}"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" crossorigin="anonymous"><style>${CSS}</style>${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replaceAll('<', '\\u003c')}</script>` : ''}</head><body>`;
const top = (lang, j, altUrl) => `<div class="w"><header class="top"><a class="logo" href="/">LILAC<i>.</i></a><a class="lang" hreflang="${j ? 'ko' : 'ja'}" lang="${j ? 'ko' : 'ja'}" href="${esc(altUrl)}">${T.lang[j]}</a></header>`;
function planHtml(p, j) {
  const tax = p.tax && T.tax[p.tax] ? `<span class="tag">${T.tax[p.tax][j]}</span>` : '';
  return `<div class="plan"><div class="ph"><b>${esc(p.title[j])}${p.monthly ? `<span class="tag">${T.monthly[j]}</span>` : ''}</b><span class="price">${esc(p.price)}${tax}</span></div>${p.note?.[j] ? `<p>${esc(p.note[j])}</p>` : ''}${p.conflict ? `<p class="warn">${T.conflict[j]}</p>` : ''}<dl>${p.pay?.[j] ? `<dt>${T.pay[j]}</dt><dd>${esc(p.pay[j])}</dd>` : ''}${p.renew?.[j] ? `<dt>${T.renew[j]}</dt><dd>${esc(p.renew[j])}</dd>` : ''}</dl></div>`;
}
export function guidePage({ id, g, checked, direct }, j, others) {
  const lang = j ? 'ja' : 'ko', url = pathOf(lang, id), alt = { ko: pathOf('ko', id), ja: pathOf('ja', id) };
  const title = T.title(g)[j];
  const how = (direct ? T.direct : g.level === 'excerpt' ? T.excerpt : T.full)(checked)[j];
  const desc = `${g.intro?.[j] || ''} ${how}`.trim().slice(0, 155);
  const entry = https(g.entry);
  const links = [...new Set([g.entry, g.source, ...(g.sources || []), ...(g.tickets?.sources || [])].map(https).filter(Boolean))];
  const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: title, inLanguage: lang, dateModified: checked, mainEntityOfPage: SITE + url, publisher: { '@type': 'Organization', name: 'Lilac', url: SITE + '/' }, about: { '@type': 'MusicGroup', name: g.name } };
  const ovs = g.ovs?.length ? g.ovs.map((p) => planHtml(p, j)).join('') + (g.ovsNote?.[j] ? `<p class="note">${esc(g.ovsNote[j])}</p>` : '') : `<p class="note">${esc(g.ovsNote?.[j] || T.noOvs[j])}</p>`;
  return `${head({ lang, title, desc, url, alt, ld })}${top(lang, j, alt[j ? 'ko' : 'ja'])}<main>
<p class="k">${T.kicker[j]}</p><h1>${esc(g.name)}</h1><p class="club" data-content-original>${esc(g.club)}</p><p class="how">${esc(how)}</p>
${g.intro?.[j] ? `<p class="lede">${esc(g.intro[j])}</p>` : ''}
${g.caution?.[j] ? `<p class="warn">${esc(g.caution[j])}</p>` : ''}
<p class="acts">${entry ? `<a class="btn s" href="${esc(entry)}" target="_blank" rel="noopener nofollow">${T.official[j]} ↗</a>` : ''}<a class="btn l" href="/#/fanclub/${encodeURIComponent(id)}">${T.inApp[j]}</a></p>
<section><h2>${T.ovs[j]}</h2>${ovs}</section>
${g.jp?.length ? `<section><h2>${(!g.ovs && g.overseas === 'yes' ? T.both : T.jp)[j]}</h2>${g.jp.map((p) => planHtml(p, j)).join('')}</section>` : ''}
${g.steps?.length ? `<section><h2>${T.steps[j]}</h2><ol class="steps">${g.steps.map((s) => `<li><div>${esc(s[j])}</div></li>`).join('')}</ol></section>` : ''}
${g.tickets ? `<section><h2>${T.tickets[j]}</h2><ul class="un">${g.tickets.items.map((x) => `<li>${esc(x[j])}</li>`).join('')}</ul><p class="note">${T.ticketsAt(g.tickets.checked)[j]}</p></section>` : ''}
${g.reports?.length ? `<section><h2>${T.reports[j]}</h2>${g.reports.map((x) => `<div class="plan"><span class="tag">${T.state[x.state][j]}</span><p>${esc(x.text[j])}</p><p class="from">${dot(x.at)} · <a href="${esc(https(x.url))}" target="_blank" rel="noopener nofollow">${T.reportFrom[j]} ↗</a></p></div>`).join('')}</section>` : ''}
${g.unknown?.length ? `<section><h2>${T.unknown[j]}</h2><ul class="un">${g.unknown.map((u) => `<li>${esc(u[j])}</li>`).join('')}</ul></section>` : ''}
${links.length ? `<section><h2>${T.sources[j]}</h2><p class="src">${links.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(host(u))} ↗</a>`).join('')}</p></section>` : ''}
<section><h2>${T.other[j]}</h2><p class="more">${others.map((o) => `<a href="${esc(pathOf(lang, o.id))}">${esc(o.g.name)}</a>`).join('')}<a href="${esc(pathOf(lang))}">${T.all[j]}</a></p></section>
<p class="dis">${T.disclaimer[j]}</p></main><footer><a href="/">${T.home[j]}</a><a href="${esc(pathOf(lang))}">${T.kicker[j]}</a></footer></div>${BEACON}</body></html>`;
}
/* 입회금만 따로 적힌 줄은 대표 금액으로 쓰지 않는다 */
const notJoinFee = (p) => !/^(입회금|入会金)/.test(p.title[0]) && !/^入会金/.test(p.title[1]);
const firstPrice = (g) => { const plans = g.ovs?.length ? g.ovs : g.jp || []; return (plans.find(notJoinFee) || plans[0])?.price || ''; };
export function indexPage(items, j) {
  const lang = j ? 'ja' : 'ko', url = pathOf(lang), alt = { ko: pathOf('ko'), ja: pathOf('ja') };
  const latest = items.map((x) => x.checked).sort().at(-1);
  const title = T.indexTitle[j], desc = T.indexLede(items.length, latest)[j];
  return `${head({ lang, title, desc, url, alt, ld: null })}${top(lang, j, alt[j ? 'ko' : 'ja'])}<main><p class="k">${T.kicker[j]}</p><h1>${j ? 'ファンクラブ入会ガイド' : '팬클럽 가입 가이드'}</h1><p class="lede">${esc(desc)}</p>
<div class="list">${items.map((x) => `<a href="${esc(pathOf(lang, x.id))}"><b>${esc(x.g.name)}</b><em>${esc(firstPrice(x.g).length > 22 ? '' : firstPrice(x.g))}</em><span data-content-original>${esc(x.g.club)} · ${dot(x.checked)}</span></a>`).join('')}</div>
<p class="dis">${T.disclaimer[j]}</p></main><footer><a href="/">${T.home[j]}</a><a href="/#/fanclub">${j ? 'Lilacのファンクラブ一覧' : 'Lilac 팬클럽 목록'}</a></footer></div>${BEACON}</body></html>`;
}
export function sitemap(items) {
  const row = (ko, ja, mod) => [['ko', ko], ['ja', ja]].map(([, u]) => `<url><loc>${esc(SITE + u)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}<xhtml:link rel="alternate" hreflang="ko" href="${esc(SITE + ko)}"/><xhtml:link rel="alternate" hreflang="ja" href="${esc(SITE + ja)}"/></url>`).join('');
  const latest = items.map((x) => x.checked).sort().at(-1);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${SITE}/</loc></url>${row(pathOf('ko'), pathOf('ja'), latest)}${items.map((x) => row(pathOf('ko', x.id), pathOf('ja', x.id), x.checked)).join('')}</urlset>\n`;
}
export function fanclubPages() {
  return {
    name: 'fanclub-pages',
    async generateBundle() {
      const items = await loadGuides();
      for (const [j, lang] of ['ko', 'ja'].entries()) {
        this.emitFile({ type: 'asset', fileName: `fanclub-guide/${lang}/index.html`, source: indexPage(items, j) });
        items.forEach((x, i) => {
          const others = [1, 2, 3, 4, 5, 6].map((k) => items[(i + k) % items.length]).filter((o) => o.id !== x.id);
          this.emitFile({ type: 'asset', fileName: `fanclub-guide/${lang}/${slugOf(x.id)}/index.html`, source: guidePage(x, j, others) });
        });
      }
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap(items) });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n` });
    },
  };
}
