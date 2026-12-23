/* 같은 투어의 같은 접수가 공지와 특설 화면에 모두 실리면 하나로 보여 준다.
   합치는 조건: 같은 투어 · 같은 기간 · 같은 이름. 거주지·회원 등급·예매처·대상이 하나라도 다르게 적혀 있으면 다른 접수다.
   이름의 괄호는 한쪽에만 있을 때만 무시한다(「一次先行」 ↔ 「一次先行(抽選)」). 둘 다 괄호가 있는데 내용이 다르면(국내 ↔ 해외) 그대로 둔다. */
const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s.・·'’"“”!?&_\-≪≫<>《》「」『』【】〈〉]/g, '');
const paren = (s) => (norm(s).match(/\([^)]*\)/g) || []).join('');
const bare = (s) => norm(s).replace(/\([^)]*\)/g, '');
const differs = (a, b) => !!a && !!b && norm(a) !== norm(b);
/* 괄호 안이 대상을 가르는 말이면 한쪽에만 있어도 다른 접수로 본다 */
const SCOPE = /海外|国外|国内|日本|在住|居住|会員|プレミアム|premium|gold|silver|年額|月額|年会|月会|overseas|domestic/;

export function sameRound(a, b) {
  if ((a.tourId || a.url) !== (b.tourId || b.url)) return false;
  if (a.openSchedule?.[0]?.at !== b.openSchedule?.[0]?.at || a.closesAt !== b.closesAt) return false;
  if (bare(a.saleType) !== bare(b.saleType)) return false;
  const p = paren(a.saleType), q = paren(b.saleType);
  if (p !== q && ((p && q) || SCOPE.test(p + q))) return false;
  for (const k of ['isPublic', 'overseasOk', 'noJpPhone', 'fcOnly', 'fcFirst', 'companionMember']) if (!!a[k] !== !!b[k]) return false;
  return !differs(a.condition, b.condition) && !differs(a.ticketing, b.ticketing);
}

export function mergeRounds(windows) {
  const out = [];
  for (const w of windows) {
    const u = out.find((x) => sameRound(x, w));
    if (!u) { out.push(w); continue; }
    u.condition ||= w.condition;
    u.ticketing ||= w.ticketing;
    for (const k of ['joinDuringWindow', 'faceId', 'lottery']) u[k] ||= w[k];
    if ((w.showCount || 0) > (u.showCount || 0)) for (const k of ['shows', 'showCount', 'venue', 'venueCount', 'startDate', 'endDate', 'url']) u[k] = w[k];
  }
  return out;
}
