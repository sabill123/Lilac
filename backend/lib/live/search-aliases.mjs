/* 검색용 다른 이름 — 백넘버·즛토마요·スキズ처럼 팬이 실제로 치는 표기로도 팀을 찾게 한다.
 *
 *  - 손으로 적은 별칭 표를 두지 않는다. 명단에 있는 팀마다 Wikidata 항목의 이름·별칭과 한국어·일본어 위키백과의
 *    넘겨주기 제목을 미리 모아 둔다. 새 팀이 명단에 들어오면 같은 작업이 알아서 채운다.
 *  - 사용자가 친 검색어는 밖으로 보내지 않는다. 밖에 묻는 것은 우리 명단의 팀뿐이다.
 *  - 같은 사람인지는 Wikidata 번호로 본다(MusicBrainz가 준 번호 → 없으면 원어 이름의 위키백과 문서).
 *    번호로 찾은 항목도 (1) 음악가·음악 그룹으로 설명되고 (2) 그 항목의 이름 가운데 하나가 우리 팀 이름과 같을 때만 쓴다.
 *    명단에 남의 번호가 붙은 행이 있다(D.O. 행에 EXO, 青木遥 행에 BTS). 그러면 이름으로 다시 찾는다.
 *  - 별칭은 찾는 데만 쓴다. 화면 이름·공연 제목 판정에는 쓰지 않는다(넘겨주기에는 멤버 이름도 들어 있다).
 */
export const ALIAS_RULE = 1;
const UA = { 'User-Agent': 'LilacFanGuide/1.0 (https://lilac-wheat.vercel.app)' };
/* 사람·팀을 가리키는 말만. 「콘서트 — 음악이 연주되는 공연」 같은 일반 낱말은 걸러진다 */
const MUSIC = /가수|밴드|그룹|아이돌|음악가|듀오|래퍼|프로듀서|작곡가|歌手|バンド|グループ|アイドル|音楽ユニット|音楽家|デュオ|ユニット|ミュージシャン|ラッパー|シンガー|作曲家|singer|\bband\b|group|musician|rapper|\bduo\b|idol|songwriter|vocalist|composer|record producer/i;
/* 가타카나·히라가나, ヴ·ブ, 장음(ー) 차이는 같은 표기로 본다 */
export const aliasNorm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ')
  .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s.・·'’"“”!?&＆_\-~〜～。、,☆★♡♥*ー]/g, '');
/* 문서 정리용 제목(…의 수상 목록), 구분 괄호가 붙은 제목, 앨범 제목은 부르는 이름이 아니다 */
export function usableAlias(x) {
  /* 「디오 (1993년)」처럼 문서 구분용으로만 붙은 괄호는 떼고 쓴다 */
  const s = String(x || '').normalize('NFKC').trim().replace(/\s*\((?:\d{4}년(?:생)?|가수|음악가|래퍼|밴드|음악 그룹|歌手|バンド|音楽グループ|アイドルグループ|韓国の音楽グループ)\)$/, '');
  if (s.length < 2 || s.length > 40 || /[()[\]:/|]|목록|수상|디스코그래피|の作品|一覧|ディスコグラフィ|disambiguation/i.test(s)) return null;
  return aliasNorm(s).length >= 2 ? s : null;
}
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
export const wikidataIdOf = (a) => (String(a?.links?.wikidata?.url || '').match(/wikidata\.org\/(?:wiki|entity)\/(Q\d+)/) || [])[1] || null;

const rowNames = (a) => [a.name, a.nameOriginal, a.nameJa, a.nameKo].filter(Boolean).map((n) => aliasNorm(String(n).replace(/\s*[(（][^)）]*[)）]\s*$/, ''))).filter(Boolean);
/* rows: 명단 행. 돌려주는 값: Map(id → { qid, names }) — 확인한 팀만 넣는다(실패한 팀은 다음에 다시) */
export async function collectAliases(rows, { fetchJson, pauseMs = 300, limit = 600 } = {}) {
  const get = async (host, q) => { const j = await fetchJson(`https://${host}/w/api.php?format=json&${q}`, { timeout: 9000, headers: UA }); if (j?.error) throw new Error(j.error.code || 'wiki error'); await new Promise((r) => setTimeout(r, pauseMs)); return j; };
  const out = new Map();
  const qids = new Map(rows.map((a) => [a.id, wikidataIdOf(a)]));
  const ALL = 'props=labels%7Caliases%7Cdescriptions%7Csitelinks&languages=ko%7Cja%7Cen&sitefilter=kowiki%7Cjawiki';
  const entityOf = new Map();
  const loadEntities = async (ids) => { for (const part of chunk([...new Set(ids)].filter((q) => q && !entityOf.has(q)), 40)) try { for (const [q, e] of Object.entries((await get('www.wikidata.org', `action=wbgetentities&${ALL}&ids=${part.join('%7C')}`)).entities || {})) entityOf.set(q, e); } catch { /* 다음에 다시 */ } };
  const namesOf = (e) => [...Object.values(e?.labels || {}).map((x) => x.value), ...Object.values(e?.aliases || {}).flat().map((x) => x.value), ...Object.values(e?.sitelinks || {}).map((x) => x.title.replace(/\s*\([^)]*\)$/, ''))];
  const same = (a, e) => { const mine = new Set(rowNames(a)); return !!e && !('missing' in e) && MUSIC.test(Object.values(e.descriptions || {}).map((x) => x.value).join(' ')) && namesOf(e).some((n) => mine.has(aliasNorm(n))); };
  /* 명단의 번호가 정말 그 팀인지 먼저 본다 */
  await loadEntities([...qids.values()]);
  for (const a of rows) { const q = qids.get(a.id); if (q && entityOf.has(q) && !same(a, entityOf.get(q))) qids.set(a.id, null); }
  /* 번호가 없는 팀: 원어 이름과 제목이 같은 위키백과 문서에서 번호를 얻는다. 동음이의 문서는 버린다 */
  for (const lang of ['ja', 'ko']) {
    const titleOf = (a) => [a.nameJa, a.nameOriginal, a.name, a.nameKo].find((x) => x && (lang === 'ko' ? /[가-힣]/.test(x) : !/[가-힣]/.test(x)));
    for (const part of chunk(rows.filter((a) => !qids.get(a.id) && titleOf(a)), 40)) {
      let j; try { j = await get(`${lang}.wikipedia.org`, `action=query&redirects=1&prop=pageprops&titles=${encodeURIComponent(part.map(titleOf).join('|'))}`); } catch { for (const a of part) qids.set(a.id, undefined); continue; }
      const to = new Map([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map((x) => [x.from, x.to]));
      const byTitle = new Map(Object.values(j.query?.pages || {}).map((p) => [p.title, p]));
      for (const a of part) { let t = titleOf(a); for (let i = 0; i < 3 && to.has(t); i++) t = to.get(t); const pp = byTitle.get(t)?.pageprops; if (pp?.wikibase_item && !('disambiguation' in pp)) qids.set(a.id, pp.wikibase_item); }
    }
  }
  await loadEntities([...qids.values()]);
  for (const a of rows) { const q = qids.get(a.id); if (q && entityOf.has(q) && !same(a, entityOf.get(q))) qids.set(a.id, null); }
  /* 제목이 동음이의 문서인 이름(SEVENTEEN·Crush): Wikidata 이름 찾기에서 음악가로 설명되는 첫 항목. 한국·일본 음악가를 먼저 본다 */
  for (const a of rows) {
    if (qids.get(a.id) !== null) continue;
    const name = [a.nameOriginal, a.name].find(Boolean)?.replace(/\s*[(（][^)）]*[)）]\s*$/, '');
    if (!name || aliasNorm(name).length < 2) continue;
    const lang = /[가-힣]/.test(name) ? 'ko' : /[぀-ヿ一-龯]/.test(name) ? 'ja' : 'en';
    let hits; try { hits = (await get('www.wikidata.org', `action=wbsearchentities&type=item&limit=10&language=${lang}&uselang=en&search=${encodeURIComponent(name)}`)).search || []; } catch { qids.set(a.id, undefined); continue; }
    const fit = hits.filter((h) => aliasNorm(h.match?.text) === aliasNorm(name) && MUSIC.test(h.description || '') && !/album|song|single|film|series|tour|label|magazine/i.test(h.description || ''));
    const pick = fit.find((h) => /korea|japan/i.test(h.description)) || (a.id.startsWith('name:') ? null : fit[0]);
    if (pick) qids.set(a.id, pick.id);
  }
  await loadEntities([...qids.values()]);
  /* undefined = 확인하지 못함(다음에 다시), null = 문서 없음 */
  for (const a of rows) if (qids.get(a.id) === null) out.set(a.id, { qid: null, names: [] });
  const wanted = rows.filter((a) => qids.get(a.id));
  for (const part of chunk(wanted, 40)) {
    const found = new Map();
    for (const a of part) {
      const e = entityOf.get(qids.get(a.id));
      if (!e) continue;
      if (!same(a, e)) { out.set(a.id, { qid: null, names: [] }); continue; }
      found.set(a.id, { qid: qids.get(a.id), ko: e.sitelinks?.kowiki?.title, ja: e.sitelinks?.jawiki?.title, names: namesOf(e) });
    }
    const broken = new Set();
    for (const lang of ['ko', 'ja']) {
      const ids = [...found].filter(([, v]) => v[lang]);
      for (const pack of chunk(ids, 20)) {
        try {
          let cont = '';
          for (let page = 0; page < 6; page++) {
            const j = await get(`${lang}.wikipedia.org`, `action=query&prop=redirects&rdnamespace=0&rdlimit=max&titles=${encodeURIComponent(pack.map(([, v]) => v[lang]).join('|'))}${cont}`);
            for (const p of Object.values(j.query?.pages || {})) for (const [, v] of pack) if (v[lang] === p.title) v.names.push(p.title.replace(/\s*\([^)]*\)$/, ''), ...(p.redirects || []).map((x) => x.title));
            if (!j.continue?.rdcontinue) break;
            cont = `&rdcontinue=${encodeURIComponent(j.continue.rdcontinue)}`;
          }
        } catch { for (const [id] of pack) broken.add(id); }
      }
    }
    for (const [id, v] of found) {
      if (broken.has(id)) continue;
      const seen = new Set(), names = [];
      for (const n of v.names) { const s = usableAlias(n), k = s && aliasNorm(s); if (!k || seen.has(k)) continue; seen.add(k); names.push(s); }
      out.set(id, { qid: v.qid, names: names.join('\n').slice(0, limit * 2).split('\n').slice(0, 60) });
    }
  }
  return out;
}

const LATIN = /^[a-z0-9]+$/;
/* 0 = 안 맞음. 클수록 확실하다: 이름 그대로 > 다른 이름 그대로 > 앞부분 > 문장 속 이름 > 일부 */
export function nameScore(query, names = [], aliases = []) {
  const k = aliasNorm(query);
  if (!k) return 0;
  const short = k.length < 3 && LATIN.test(k);
  let best = 0;
  for (const raw of names) {
    const n = aliasNorm(raw);
    if (!n) continue;
    if (n === k) return 6;
    /* 두 글자 이하 로마자는 이름 가운데 우연히 들어 있는 일이 많다(iu → …) 낱말 앞에서만 */
    if (short ? String(raw).normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(k)) : n.startsWith(k)) best = Math.max(best, 4);
    else if (!short && k.length >= 2 && n.includes(k)) best = Math.max(best, 2);
    else if (n.length >= 3 && (LATIN.test(n) ? wordIn(query, raw) : k.includes(n))) best = Math.max(best, 3);
  }
  for (const raw of aliases) {
    const n = aliasNorm(raw);
    if (n === k) best = Math.max(best, 5);
    else if (k.length >= 3 && !LATIN.test(n) && n.startsWith(k)) best = Math.max(best, 3);
    else if (k.length >= 3 && !LATIN.test(n) && n.includes(k)) best = Math.max(best, 1);
    else if (n.length >= 3 && (LATIN.test(n) ? wordIn(query, raw) : k.startsWith(n))) best = Math.max(best, 3);
  }
  return best;
}
/* 「aespa 콘서트」처럼 검색어 안에 이름이 낱말로 들어 있는지 */
function wordIn(query, name) {
  const pat = String(name).normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join('[^\\p{L}\\p{N}]*');
  return !!pat && new RegExp(`(^|[^a-z0-9])${pat}([^a-z0-9]|$)`, 'u').test(String(query).normalize('NFKC').toLowerCase());
}
