#!/usr/bin/env node
/* 새로 바뀐 주소를 검색 엔진에 알린다(IndexNow: 네이버·빙·얀덱스 등). 매일 GitHub Actions 가 돌린다.
   사이트맵에서 최근 DAYS 일 안에 바뀐 주소만 고른다. ALL=1 이면 전부. DRY=1 이면 목록만 보여 준다. */
const SITE = (process.env.LILAC_SITE_URL || 'https://lilac-wheat.vercel.app').replace(/\/$/, '');
const KEY = 'd6389af57959e0c49b8093ef38882c32', DAYS = Number(process.env.DAYS) || 3;
const text = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(40000) }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.text(); };
const since = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10), urls = new Set();
if ((await text(`${SITE}/${KEY}.txt`)).trim() !== KEY) throw new Error('열쇠 파일이 맞지 않습니다');
for (const map of ['sitemap.xml', 'sitemap-live.xml']) for (const m of (await text(`${SITE}/${map}`)).matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)) {
  const u = m[1].replaceAll('&amp;', '&');
  if (u.startsWith(SITE + '/') && (process.env.ALL === '1' || (m[2] && m[2] >= since))) urls.add(u);
}
const list = [...urls].slice(0, 1000);
console.log(`${list.length}개 주소 (${since} 이후)`); if (process.env.DRY === '1') { console.log(list.join('\n')); process.exit(0); }
if (!list.length) process.exit(0);
let ok = 0;
for (const host of ['https://api.indexnow.org/indexnow', 'https://searchadvisor.naver.com/indexnow']) {
  const r = await fetch(host, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: list }), signal: AbortSignal.timeout(30000) }).catch((e) => ({ status: 0, statusText: e.message }));
  console.log(new URL(host).host, r.status, r.statusText || ''); if ([200, 202].includes(r.status)) ok++;
}
process.exit(ok ? 0 : 1);
