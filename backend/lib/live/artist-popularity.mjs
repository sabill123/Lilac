/* 메인 아티스트 순서 = "지금" 유명한 순서.
 *
 * 예전 기준(artists API): 로스터에 저장된 chartHits 내림차순.
 *   chartHits 는 collect-artists 가 마지막으로 돈 시점의 스냅숏이다. 그 나라 차트 5개(apple·appleRss·youtube·현지 2종,
 *   combined 제외)에서 대표 이름이 나온 "곡 줄 수"를 그냥 더했다. Apple 최다 재생 차트와 Apple RSS 는 같은 피드라 한 곡이 두 번,
 *   YouTube 목록은 그 곡들을 누적 조회수로 다시 줄 세운 것이라 세 번째로 또 센다. 차트에서 빠진 팀은 0(retained),
 *   같은 Apple ID 행 합치기는 합산, 서버 roster() 병합은 큰 값. 그래서 "언제의, 무엇의 합계인지"가 응답에 남지 않았다.
 *
 * 지금 기준: 저장된 최신 차트(db/charts.json 원본, getCharts)에서 아티스트의 출신국 차트만 읽어 매번 계산한다.
 *   - 독립 출처 단위(family)로 센다. apple 과 appleRss 는 같은 Apple 피드라 한 family(곡마다 더 좋은 순위 하나).
 *   - combined(다른 출처의 가중합)와 youtube(같은 곡 풀을 누적 MV 조회수로 재정렬 — 현재 인기도 독립 출처도 아니다)는 점수에 넣지 않는다.
 *   - 원천별 수집 시각이 허용 나이 안일 때만 "현재" 점수에 쓴다. 묵었거나 시각을 모르면 metadata 에 이유만 남긴다.
 *   - CD 판매(오리콘)는 가중치가 낮고, 스트리밍·종합 차트 합의(consensus)가 없으면 크게 깎는다 — 피지컬 한 차트 1위만으로 메인 상위를 못 채운다.
 *   - 이름은 로스터의 확인된 이름(names = 이름·원어·일본어·별칭·검증된 한국어)과 정규화 후 "완전히 같을" 때만 잇는다.
 *     부분 문자열은 쓰지 않고, 한 이름이 여러 id 를 가리키면 아무에게도 주지 않는다. "A & B" 전체 문자열은 로스터 이름에도 &가 있을 때만 한 팀으로 본다.
 *   - 이름 하드코딩·수동 유명인 목록 없음.
 * 입력(로스터·차트)은 바꾸지 않는다. 결과는 새 배열·새 객체로만 돌려준다. */

export const POPULARITY_RULE = 1;
const HOUR = 3600e3;
export const MAX_AGE_MS = { daily: 36 * HOUR, weekly: 8 * 24 * HOUR };
/* 수집기(collect-charts)의 출처 키 → 독립 출처(family)·종류·가중치. 같은 family 는 곡마다 한 번만 센다 */
export const COUNTRY_POLICY = {
  jp: {
    apple: { family: 'apple', kind: 'streaming', weight: 0.4, cadence: 'daily' },
    appleRss: { family: 'apple', kind: 'streaming', weight: 0.4, cadence: 'daily' },
    billboard: { family: 'billboard', kind: 'composite', weight: 0.4, cadence: 'weekly' },
    oricon: { family: 'oricon', kind: 'physical', weight: 0.1, cadence: 'weekly' },
  },
  kr: {
    melon: { family: 'melon', kind: 'streaming', weight: 0.35, cadence: 'daily' },
    genie: { family: 'genie', kind: 'streaming', weight: 0.25, cadence: 'daily' },
    apple: { family: 'apple', kind: 'streaming', weight: 0.3, cadence: 'daily' },
    appleRss: { family: 'apple', kind: 'streaming', weight: 0.3, cadence: 'daily' },
  },
};
export const EXCLUDED_SOURCES = { combined: 'aggregate-of-other-sources', youtube: 'cumulative-mv-views-of-derived-pool' };
export const COVER_CANDIDATE_LIMIT = 16;
export const COVER_MAX_ARTISTS = 8;
export const FORMULA = 'score = Σ family weight × (best entry + 0.25 × next 4 entries) × consensus; entry = credit × max(0.01, 1 − (rank−1)/100); credit lead 1 · co/feat 0.5; consensus = 0.25 (no streaming/composite) · 0.4→1 by share of fresh streaming/composite families present';
const DEPTH = 100;
const EXTRA_WEIGHT = 0.25;
const EXTRA_MAX = 4;

const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s.・·'’"“”!?&＆_-]/g, '');
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
/* & 는 띄어쓰기와 상관없이 본다("Sun&Moon"·"Sun & Moon" 모두). 로스터 이름에도 &가 있을 때만 전체를 한 팀으로 인정 */
const AMP = /[&＆]/;

function namesOf(a) {
  const base = Array.isArray(a?.names) && a.names.length ? a.names : [a?.name, a?.nameOriginal, a?.nameJa, a?.nameKo, ...(a?.aliases || [])];
  return [...new Set(base.filter((n) => typeof n === 'string' && n.trim()))];
}

/* 정규화 이름 → 로스터 id 집합 (여러 id 면 모호 — 아무에게도 주지 않는다) */
export function buildNameIndex(roster) {
  const index = new Map();
  for (const a of roster || []) {
    if (!a?.id) continue;
    for (const n of namesOf(a)) {
      const k = norm(n);
      if (k.length < 2) continue;
      const cur = index.get(k) || { ids: new Set(), amp: false };
      cur.ids.add(a.id);
      if (/[&＆]/.test(n)) cur.amp = true;
      index.set(k, cur);
    }
  }
  return index;
}

/* 이름 한 덩어리를 로스터 id 로. "X (Y)"는 X·Y 가 같은 id 이거나 한쪽만 맞을 때만 */
function lookup(index, raw, { allowAmp = false } = {}) {
  const s = decode(raw);
  if (!s) return { id: null };
  const tries = [s];
  const paren = s.match(/^(.+?)\s*[（(]\s*([^()（）]+?)\s*[)）]\s*$/);
  if (paren) tries.push(paren[1], paren[2]);
  const ids = new Set();
  let ambiguous = false;
  for (const t of tries) {
    const hit = index.get(norm(t));
    if (!hit) continue;
    if (AMP.test(t) && !(allowAmp && hit.amp)) continue;
    if (hit.ids.size > 1) { ambiguous = true; continue; }
    ids.add([...hit.ids][0]);
  }
  if (ids.size > 1) return { id: null, ambiguous: true };
  if (ids.size === 1) return { id: [...ids][0] };
  return { id: null, ambiguous };
}

/* 차트 표기 → [{id, credit}] . 전체 문자열 우선(King & Prince 같은 팀), 아니면 feat./쉼표/×로 나누고 필요할 때만 &로 */
export function creditsFor(artist, index) {
  const s = decode(artist);
  if (!s) return { credits: [], ambiguous: 0 };
  const whole = lookup(index, s, { allowAmp: true });
  if (whole.id) return { credits: [{ id: whole.id, credit: 1 }], ambiguous: 0 };
  const [leadPart, ...featParts] = s.split(/\s+(?:feat\.?|ft\.?|featuring|with)\s+/i);
  const groups = [];
  const lead = leadPart.split(/\s*(?:,|、|，|×)\s*/);
  lead.forEach((p, i) => groups.push({ text: p, credit: i === 0 ? 1 : 0.5 }));
  for (const f of featParts) for (const p of f.split(/\s*(?:,|、|，|×|[&＆])\s*/)) groups.push({ text: p, credit: 0.5 });
  const out = new Map();
  let ambiguous = whole.ambiguous ? 1 : 0;
  for (const g of groups) {
    const r = lookup(index, g.text, { allowAmp: true });
    if (r.id) { out.set(r.id, Math.max(out.get(r.id) || 0, g.credit)); continue; }
    if (r.ambiguous) ambiguous++;
    if (!AMP.test(g.text)) continue;
    g.text.split(/\s*[&＆]\s*/).forEach((p, i) => {
      const q = lookup(index, p);
      if (q.id) out.set(q.id, Math.max(out.get(q.id) || 0, g.credit * (i === 0 ? 1 : 0.5)));
      else if (q.ambiguous) ambiguous++;
    });
  }
  return { credits: [...out].map(([id, credit]) => ({ id, credit })), ambiguous };
}

/* 원천별 수집 시각·상태. 순서: ① 원천 자신의 sourceMeta.collectedAt(이어 쓴 주간 목록은 원래 받은 시각 = carriedFrom 그대로)
   ② 원천 메타가 아예 없을 때만 나라 collectedAt(수집기가 그 나라 수집을 끝까지 성공했을 때만 쓴다) ③ 그 외 unknown.
   ⚠️ charts.updated 는 절대 쓰지 않는다 — 실행 시작 시각이라, 나라 수집이 실패해 이전 목록이 남아도(또는 다른 나라만 부분 저장돼도) 새 값이 된다 */
export function sourceFreshness(charts, country, now = Date.now()) {
  const c = charts?.countries?.[country] || null;
  const policy = COUNTRY_POLICY[country] || {};
  const out = [];
  for (const [key, p] of Object.entries(policy)) {
    const list = Array.isArray(c?.[key]) ? c[key] : [];
    const meta = c?.sourceMeta?.[key] || null;
    const timeBasis = meta ? 'source' : c?.collectedAt ? 'country' : null;
    const at = meta ? meta.collectedAt || meta.carriedFrom || null : c?.collectedAt || null;
    const t = at ? Date.parse(at) : NaN;
    let status;
    if (!list.length) status = 'empty';
    else if (!Number.isFinite(t) || t > now + 10 * 60e3) status = 'unknown';
    else if (now - t > MAX_AGE_MS[p.cadence]) status = 'stale';
    else status = meta?.carriedFrom ? 'carried' : 'fresh';
    out.push({ key, family: p.family, kind: p.kind, weight: p.weight, cadence: p.cadence, count: list.length, collectedAt: Number.isFinite(t) ? new Date(t).toISOString() : null, timeBasis, status, used: status === 'fresh' || status === 'carried', ...(meta?.error ? { error: String(meta.error).slice(0, 160) } : {}) });
  }
  for (const [key, reason] of Object.entries(EXCLUDED_SOURCES)) if (Array.isArray(c?.[key])) out.push({ key, count: c[key].length, used: false, status: 'excluded', reason });
  return out;
}

const entryValue = (rank, credit) => credit * Math.max(0.01, 1 - (Math.max(1, Number(rank) || DEPTH) - 1) / DEPTH);

/* 한 나라(=그 나라 출신 아티스트)의 현재 인기도. roster 는 전체(모호성 판정용), 점수는 origin 이 같은 행만 */
export function scoreCountry({ charts, roster, country, now = Date.now(), index = buildNameIndex(roster) }) {
  const sources = sourceFreshness(charts, country, now);
  const used = sources.filter((s) => s.used);
  const c = charts?.countries?.[country] || {};
  const families = new Map(); // family → {kind, weight, keys}
  for (const s of used) {
    const f = families.get(s.family) || { kind: s.kind, weight: s.weight, keys: [] };
    f.keys.push(s.key);
    families.set(s.family, f);
  }
  const mainFamilies = [...families].filter(([, f]) => f.kind !== 'physical').map(([k]) => k);
  const origins = new Map((roster || []).map((a) => [a.id, a.origin]));
  const per = new Map(); // id → family → song → {rank, value, source}
  let ambiguous = 0, unmatched = 0, entries = 0;
  for (const [family, f] of families) {
    for (const key of f.keys) {
      for (const e of c[key] || []) {
        entries++;
        const { credits, ambiguous: amb } = creditsFor(e?.artist, index);
        ambiguous += amb;
        if (!credits.length) { unmatched++; continue; }
        const song = norm(decode(e?.title)).slice(0, 40) + '|' + norm(decode(e?.artist)).slice(0, 24);
        for (const { id, credit } of credits) {
          if (origins.get(id) !== country) continue;
          const byFam = per.get(id) || new Map();
          const songs = byFam.get(family) || new Map();
          const value = entryValue(e?.rank, credit);
          const prev = songs.get(song);
          if (!prev || value > prev.value) songs.set(song, { rank: Number(e?.rank) || null, value, source: key });
          byFam.set(family, songs);
          per.set(id, byFam);
        }
      }
    }
  }
  const byId = new Map();
  for (const [id, byFam] of per) {
    let raw = 0;
    const fam = {};
    for (const [family, songs] of byFam) {
      const vals = [...songs.values()].sort((a, b) => b.value - a.value);
      const s = vals[0].value + EXTRA_WEIGHT * vals.slice(1, 1 + EXTRA_MAX).reduce((t, v) => t + v.value, 0);
      raw += families.get(family).weight * s;
      const best = vals.reduce((m, v) => (v.rank != null && (m == null || v.rank < m) ? v.rank : m), null);
      fam[family] = { bestRank: best, entries: vals.length, kind: families.get(family).kind };
    }
    const present = mainFamilies.filter((f) => byFam.has(f)).length;
    const consensus = present === 0 ? 0.25 : mainFamilies.length <= 1 ? 1 : 0.4 + 0.6 * (present - 1) / (mainFamilies.length - 1);
    byId.set(id, { score: Number((raw * consensus).toFixed(4)), consensus: Number(consensus.toFixed(2)), streamingFamilies: present, physicalOnly: present === 0, families: fam });
  }
  return { country, current: mainFamilies.length > 0, sources, byId, stats: { entries, unmatched, ambiguous } };
}

/* 에디션의 아티스트 행을 현재 인기순으로. 입력 배열·객체는 그대로 두고 새 배열을 돌려준다.
   현재 점수를 낼 수 있는 출처가 하나도 없으면(묵음·미수집) 예전 저장 chartHits 순서로 두고 basis 로 밝힌다 */
export function rankArtists({ rows, roster = rows, charts, now = Date.now() }) {
  const list = [...(rows || [])];
  const countries = [...new Set(list.map((a) => a.origin).filter((o) => COUNTRY_POLICY[o]))];
  const index = buildNameIndex(roster);
  const scored = countries.map((country) => scoreCountry({ charts, roster, country, now, index }));
  const current = scored.some((s) => s.current);
  const evidence = new Map();
  for (const s of scored) if (s.current) for (const [id, ev] of s.byId) evidence.set(id, ev);
  const pos = new Map(list.map((a, i) => [a, i]));
  const hits = (a) => Number(a?.chartHits) || 0;
  const ordered = current
    ? list.sort((a, b) => {
      const x = evidence.get(a.id), y = evidence.get(b.id);
      if (x && !y) return -1;
      if (y && !x) return 1;
      if (x && y) {
        if (y.score !== x.score) return y.score - x.score;
        if (y.streamingFamilies !== x.streamingFamilies) return y.streamingFamilies - x.streamingFamilies;
        const bx = Math.min(...Object.values(x.families).map((f) => f.bestRank ?? 999)), by = Math.min(...Object.values(y.families).map((f) => f.bestRank ?? 999));
        if (bx !== by) return bx - by;
      }
      return hits(b) - hits(a) || pos.get(a) - pos.get(b);
    })
    : list.sort((a, b) => hits(b) - hits(a) || pos.get(a) - pos.get(b));
  const rankOf = new Map();
  let r = 0;
  for (const a of ordered) if (current && evidence.has(a.id)) rankOf.set(a.id, ++r);
  const popularity = (id) => {
    const ev = current ? evidence.get(id) : null;
    return ev ? { rank: rankOf.get(id), basis: 'current-charts', rule: POPULARITY_RULE, ...ev } : null;
  };
  const meta = {
    rule: POPULARITY_RULE,
    basis: current ? 'current-charts' : 'stored-chart-hits',
    current,
    computedAt: new Date(now).toISOString(),
    chartsRunStartedAt: charts?.updated || null, // 참고용(실행 시작 시각) — 나이 계산에 쓰지 않는다
    formula: FORMULA,
    countries: scored.map((s) => ({ country: s.country, current: s.current, countryCollectedAt: charts?.countries?.[s.country]?.collectedAt || null, sources: s.sources, ranked: s.current ? [...s.byId.keys()].filter((id) => list.some((a) => a.id === id)).length : 0, stats: s.stats })),
  };
  return { ordered, popularity, meta };
}

/* 홈 응답용 짧은 순위 요약 + 표지 후보 정책(상위 16팀 안에서 최대 8팀 — 사진 없는 팀 대신 아래 순위를 끝없이 끌어오지 않게) */
export function homeRankingSummary({ meta, ordered, popularity, limit = COVER_CANDIDATE_LIMIT }) {
  return {
    rule: meta.rule, basis: meta.basis, current: meta.current, computedAt: meta.computedAt, chartsRunStartedAt: meta.chartsRunStartedAt,
    sources: meta.countries.map((c) => ({ country: c.country, current: c.current, countryCollectedAt: c.countryCollectedAt, sources: c.sources.map(({ key, family, kind, status, collectedAt, timeBasis, used, reason }) => ({ key, family: family || null, kind: kind || null, status, collectedAt: collectedAt || null, timeBasis: timeBasis || null, used, ...(reason ? { reason } : {}) })) })),
    coverCandidateLimit: COVER_CANDIDATE_LIMIT, coverMaxArtists: COVER_MAX_ARTISTS,
    top: ordered.slice(0, limit).map((a) => { const p = popularity(a.id); return { id: a.id, rank: p?.rank ?? null, score: p?.score ?? null, streamingFamilies: p?.streamingFamilies ?? null }; }),
  };
}
