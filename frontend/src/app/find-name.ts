/* 이름 검색 공통 규칙(서버 search-aliases.mjs의 aliasNorm과 같다): 띄어쓰기·문장부호·가타카나/히라가나·장음 차이는 같은 표기로 본다 */
export const foldName = (s: string) => s.normalize('NFKC').toLowerCase()
  .replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ')
  .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s.・·'’"“”!?&＆_\-~〜～。、,\u2605\u2606\u2661\u2665*ー]/g, '');
/* aliases: 서버가 모아 둔 다른 이름(즛토마요·スキズ). 멤버 이름도 들어 있어 통째로 또는 앞부분이 맞을 때만 */
export function nameHit(query: string, names: (string | null | undefined)[], aliases: string[] = []) {
  const q = foldName(query);
  if (!q) return true;
  const own = names.filter((x): x is string => !!x);
  if (own.some((n) => foldName(n).includes(q)) || aliases.some((n) => { const a = foldName(n); return a === q || (q.length >= 2 && !/^[a-z0-9]+$/.test(q) && a.startsWith(q)); })) return true;
  /* 여러 낱말: 모든 낱말이 이름 어딘가에 있으면 */
  const words = query.trim().split(/\s+/).map(foldName).filter(Boolean), all = own.map(foldName).join(' ');
  return words.length > 1 && words.every((w) => all.includes(w));
}
