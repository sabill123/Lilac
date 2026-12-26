/* 예매 가이드와 자주 묻는 질문을 검색 엔진이 읽는 정적 페이지로 만든다. 본문은 화면과 같은 자료(guide-data.ts·faq-data.ts)다. */
import { build } from 'esbuild';
import { BEACON, SITE, esc, head, top } from './page-shell.mjs';

export const PAGES = { 'japan-tickets': 'jp', 'korea-tickets': 'kr', fanclub: 'fc', faq: 'faq' };
export const pathOf = (lang, slug) => `/how-to/${lang}/${slug}/`;
const TITLE = {
  'japan-tickets': ['일본 콘서트 티켓 예매 방법 · e+ 가입, 티켓피아 인증, 추첨과 선착', '日本公演チケットの取り方 · e+・チケットぴあの登録と抽選・先着'],
  'korea-tickets': ['한국 공연 예매 방법 · NOL 티켓·멜론티켓 외국인 예매와 현장수령', '韓国コンサートチケットの取り方 · NOL・メロンチケットの海外予約と本人認証'],
  fanclub: ['일본 팬클럽 가입 방법 · 한국에서 가입하고 선행 신청하기', 'ファンクラブ入会方法と先行申込の流れ'],
  faq: ['일본 팬클럽·티켓 자주 묻는 질문 · 한국 카드 결제, 회비, 가입', 'K-POPファンクラブ・チケットのよくある質問'],
};
const L = { src: ['출처', '出典'], next: ['다음으로 볼 것', '次に見る'], app: ['Lilac에서 이어 보기', 'Lilacで続きを見る'], dis: ['Lilac은 가입과 예매를 대신하지 않습니다. 금액과 조건은 바뀔 수 있으니 신청 전에 공식 페이지를 다시 확인하세요.', 'Lilacは入会や予約の代行を行いません。金額や条件は変更される場合があります。申込前に公式ページをご確認ください。'] };
const NAV = [['/schedule/ko/concerts/', '내한 공연 일정', '/schedule/ja/concerts/', 'K-POP 来日公演スケジュール'], ['/schedule/ko/tickets/', '일본 공연 티켓 접수 일정', '/schedule/ja/tickets/', 'K-POP チケット受付スケジュール'], ['/fanclub-guide/ko/', '팀별 팬클럽 회비', '/fanclub-guide/ja/', 'アーティスト別の会費']];

async function load(file) {
  const r = await build({ entryPoints: [new URL(`./src/app/${file}`, import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}
export const loadDocs = async () => ({ guideDocs: (await load('guide-data.ts')).guideDocs, faqDocs: (await load('faq-data.ts')).faqDocs });

export function howtoPage(slug, j, { guideDocs, faqDocs }) {
  const lang = j ? 'ja' : 'ko', url = pathOf(lang, slug), alt = { ko: pathOf('ko', slug), ja: pathOf('ja', slug) }, title = TITLE[slug][j];
  let h1, desc, body, ld;
  if (slug === 'faq') {
    const qa = faqDocs(!!j);
    h1 = j ? 'よくある質問' : '자주 묻는 질문'; desc = qa.slice(0, 4).map((x) => x[0]).join(' ');
    body = qa.map(([q, a]) => `<section><h2>${esc(q)}</h2><p>${esc(a)}</p></section>`).join('');
    ld = { '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang, mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  } else {
    const d = guideDocs(!!j)[PAGES[slug]];
    h1 = d.title; desc = d.lead;
    body = d.blocks.map((b) => `<section><h2>${esc(b.h)}</h2><ul class="un">${b.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${b.src.length ? `<p class="how">${L.src[j]}: ${b.src.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(n)}</a>`).join(', ')}</p>` : ''}</section>`).join('');
    ld = { '@context': 'https://schema.org', '@type': 'Article', headline: title, inLanguage: lang, mainEntityOfPage: SITE + url, publisher: { '@type': 'Organization', name: 'Lilac', url: SITE + '/' } };
  }
  const app = slug === 'faq' ? '/#/faq' : `/#/guide/${PAGES[slug]}`, rest = Object.keys(PAGES).filter((x) => x !== slug);
  return `${head({ lang, title, desc: desc.slice(0, 155), url, alt, ld })}${top(lang, j, alt[j ? 'ko' : 'ja'])}<main><h1>${esc(h1)}</h1>${slug === 'faq' ? '' : `<p class="lede">${esc(desc)}</p>`}${body}
<section><h2>${L.next[j]}</h2><p class="more">${NAV.map((n) => `<a href="${n[j * 2]}">${n[j * 2 + 1]}</a>`).join('')}${rest.map((x) => `<a href="${pathOf(lang, x)}">${esc(x === 'faq' ? (j ? 'よくある質問' : '자주 묻는 질문') : guideDocs(!!j)[PAGES[x]].title)}</a>`).join('')}</p></section>
<p class="acts"><a class="btn s" href="${app}">${L.app[j]}</a></p><p class="dis">${L.dis[j]}</p></main><footer><a href="/">Lilac</a></footer></div>${BEACON('how-to')}</body></html>`;
}
export const howtoUrls = () => Object.keys(PAGES).map((s) => [pathOf('ko', s), pathOf('ja', s)]);
export function guidePages() {
  return { name: 'guide-pages', async generateBundle() {
    const docs = await loadDocs();
    for (const slug of Object.keys(PAGES)) for (const j of [0, 1]) this.emitFile({ type: 'asset', fileName: pathOf(j ? 'ja' : 'ko', slug).slice(1) + 'index.html', source: howtoPage(slug, j, docs) });
  } };
}
