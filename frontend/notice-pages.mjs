import { readFileSync } from 'node:fs';
const data = (file) =>
  JSON.parse(readFileSync(new URL('./src/app/pilot/' + file + '.json', import.meta.url)));
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const stamp = (s) => s.slice(0, 16).replace('T', ' ');
export function noticePages() {
  return {
    name: 'notice-pages',
    generateBundle() {
      const sources = data('sources');
      for (const n of data('notices'))
        for (const [j, lang] of ['ko', 'ja'].entries()) {
          const name = n.name + ' · ' + n.city[j] + (j ? ' 申込条件' : ' 응모 조건');
          const lines = n.rounds
            .map((r) => `<h2>${esc(r.name)}</h2><p>${stamp(r.open)} ~ ${stamp(r.end)} (UTC+9)</p>`)
            .join('');
          this.emitFile({
            type: 'asset',
            fileName: `guides/${lang}/${n.slug}/index.html`,
            source: `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name)} | Lilac</title><meta name="description" content="${esc(n.fees[j])}"><style>body{font:16px/1.7 system-ui;color:#251f30;margin:6vh auto;max-width:720px;padding:20px}h1{line-height:1.2}h2{font-size:1.2rem}a{color:#553290;display:inline-block;padding:10px 0}main>a{font-weight:bold}</style><main><a href="/">Lilac</a><h1>${esc(name)}</h1><p>${esc(n.title)} · ${esc(n.place)}</p><p>${j ? '保存済みの案内・公式サイトで最新情報を確認' : '저장된 공지 · 최신 조건은 공식 사이트에서 확인'} · ${sources[n.proof[0]].checked.slice(0, 10)}</p><a href="/#/plan/${n.slug}">${j ? '日程と条件を確認' : '일정과 조건 확인'} →</a>${lines}<p>${esc(n.fees[j])}</p><nav><a href="/#/fanclub/${encodeURIComponent(n.artist)}">${j ? '入会方法・支払い' : '가입 방법·결제 수단'}</a> · <a href="${esc(n.join)}">${n.artist === '태연' ? (j ? 'Weverse公式告知' : '위버스 공식 공지') : (j ? '公式の入会案内' : '공식 입회 안내')}</a>${n.proof.includes('fees') ? ' · <a href="'+esc(sources.fees.url)+'">'+(j?'会費FAQ':'회비 FAQ')+'</a>' : ''}</nav>${n.notes.map((v) => `<p>${esc(v[j])}</p>`).join('')}<a href="${esc(sources[n.proof[0]].url)}">${j ? '公式サイト' : '공식 공지'}</a></main></html>`,
          });
        }
    },
  };
}
