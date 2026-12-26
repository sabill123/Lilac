/* 팬클럽 가입 가이드를 검색 엔진과 링크 미리보기가 읽을 수 있는 정적 페이지로 만든다.
   화면 앱은 # 주소를 쓰기 때문에 검색 엔진이 팀별 화면을 따로 읽지 못한다.
   내용은 앱과 같은 자료(src/app/membership/guides.ts + more.json)에서만 가져온다. */
import { build } from 'esbuild';
import { howtoUrls } from './guide-pages.mjs';
import { BEACON, SITE, esc, head, top } from './page-shell.mjs';
export { SITE };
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
  sources: ['확인한 공식 페이지', '確認した公式ページ'],
  official: ['공식 가입 페이지 열기', '公式入会ページを開く'],
  inApp: ['Lilac에서 입력 예시·질문 보기', 'Lilacで入力例・質問を見る'],
  direct: (d) => [`${dot(d)} 공식 가입 화면에서 직접 확인했습니다.`, `${dot(d)} 公式入会画面で直接確認しました。`],
  full: (d) => [`${dot(d)} 공식 입회 안내 페이지를 열어 확인했습니다.`, `${dot(d)} 公式入会案内ページを開いて確認しました。`],
  excerpt: (d) => [`${dot(d)} 공식 페이지의 검색 발췌로 확인했습니다. 원문 전체는 열어 보지 못한 항목이 있습니다.`, `${dot(d)} 公式ページの検索抜粋で確認しました。全文を確認できていない項目があります。`],
  disclaimer: ['라일락은 팬이 정보를 나누는 곳이며 가입·결제를 대신하지 않습니다. 가입과 결제는 공식 사이트에서 직접 합니다. 금액과 조건은 바뀔 수 있으니 결제 직전에 공식 화면을 다시 확인하세요.', 'Lilacはファン同士の情報共有サービスで、入会・決済の代行は行いません。入会と決済は公式サイトでご自身で行ってください。金額や条件は変更される場合があります。確定前に公式画面をご確認ください。'],
  other: ['다른 팀 가이드', 'ほかのガイド'], all: ['전체 보기', 'すべて見る'], home: ['Lilac 홈', 'Lilac ホーム'],
  indexTitle: ['J-POP·K-POP 공식 팬클럽 가입 방법 모음 · 회비·결제·갱신', 'J-POP・K-POP 公式ファンクラブ入会方法まとめ · 会費・支払い・更新'],
  indexLede: (n, d) => [`공식 페이지에서 확인한 ${n}팀의 팬클럽 가입 순서와 거주지별 회비, 결제·갱신 방법입니다. 팀마다 확인한 날과 근거 링크를 함께 적었습니다. (${dot(d)} 기준)`, `公式ページで確認した${n}組のファンクラブ入会手順、居住地別の会費、支払い・更新方法です。確認日と根拠リンクを併記しています。（${dot(d)}時点）`],
  from: ['부터', '〜'], lang: ['日本語', '한국어'],
};
function planHtml(p, j) {
  const tax = p.tax && T.tax[p.tax] ? `<span class="tag">${T.tax[p.tax][j]}</span>` : '';
  return `<div class="plan"><div class="ph"><b>${esc(p.title[j])}${p.monthly && !/월|月/.test(p.title[j]) ? `<span class="tag">${T.monthly[j]}</span>` : ''}</b><span class="price">${esc(p.price)}${tax}</span></div>${p.note?.[j] ? `<p>${esc(p.note[j])}</p>` : ''}${p.conflict ? `<p class="warn">${T.conflict[j]}</p>` : ''}<dl>${p.pay?.[j] ? `<dt>${T.pay[j]}</dt><dd>${esc(p.pay[j])}</dd>` : ''}${p.renew?.[j] ? `<dt>${T.renew[j]}</dt><dd>${esc(p.renew[j])}</dd>` : ''}</dl></div>`;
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
${g.unknown?.length ? `<section><h2>${T.unknown[j]}</h2><ul class="un">${g.unknown.map((u) => `<li>${esc(u[j])}</li>`).join('')}</ul></section>` : ''}
${links.length ? `<section><h2>${T.sources[j]}</h2><p class="src">${links.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(host(u))} ↗</a>`).join('')}</p></section>` : ''}
<section><h2>${T.other[j]}</h2><p class="more">${others.map((o) => `<a href="${esc(pathOf(lang, o.id))}">${esc(o.g.name)}</a>`).join('')}<a href="${esc(pathOf(lang))}">${T.all[j]}</a></p></section>
<p class="dis">${T.disclaimer[j]}</p></main><footer><a href="/">${T.home[j]}</a><a href="${esc(pathOf(lang))}">${T.kicker[j]}</a></footer></div>${BEACON('fanclub-guide')}</body></html>`;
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
<p class="dis">${T.disclaimer[j]}</p></main><footer><a href="/">${T.home[j]}</a><a href="/#/fanclub">${j ? 'Lilacのファンクラブ一覧' : 'Lilac 팬클럽 목록'}</a></footer></div>${BEACON('fanclub-guide')}</body></html>`;
}
export function sitemap(items) {
  const row = (ko, ja, mod) => [['ko', ko], ['ja', ja]].map(([, u]) => `<url><loc>${esc(SITE + u)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}<xhtml:link rel="alternate" hreflang="ko" href="${esc(SITE + ko)}"/><xhtml:link rel="alternate" hreflang="ja" href="${esc(SITE + ja)}"/></url>`).join('');
  const latest = items.map((x) => x.checked).sort().at(-1);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${SITE}/</loc></url>${row(pathOf('ko'), pathOf('ja'), latest)}${howtoUrls().map(([ko, ja]) => row(ko, ja, latest)).join('')}${items.map((x) => row(pathOf('ko', x.id), pathOf('ja', x.id), x.checked)).join('')}</urlset>\n`;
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
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/sitemap-live.xml\n` });
    },
  };
}
