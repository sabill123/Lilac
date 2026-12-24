/* 접수 이름에 「<東京公演>」「大阪公演」처럼 대상 도시가 적힌 접수. 투어 전체의 첫 공연장·첫날을 붙이면 고베 공연 접수로 읽힌다.
 *  - 그 도시 이름이 든 공연장이 투어 목록에 있으면 그 회차만 남긴다.
 *  - 없으면 어느 공연장인지 추정하지 않고 도시만 돌려준다(화면은 「도쿄 공연 · 공연장은 공고에서 확인」). */
const CITY = '東京|大阪|名古屋|愛知|福岡|札幌|北海道|横浜|神奈川|神戸|兵庫|京都|広島|仙台|宮城|埼玉|千葉|新潟|静岡|香川|熊本|福井|盛岡|岩手|沖縄|石川|金沢|長野|岡山|愛媛|鹿児島|ソウル|釜山|仁川';
const ROUND = new RegExp(`(?:^|[<＜〈《(（【\\[\\s・])((?:${CITY})(?:[・/／、](?:${CITY}))*)\\s*公演`);
export function roundCities(label) {
  const m = String(label || '').match(ROUND);
  return m ? m[1].split(/[・/／、]/) : [];
}
export function scopeRound(item, label) {
  const cities = roundCities(label);
  if (!cities.length || (item.venueCount || 0) < 2) return item;
  const shows = (item.shows || []).filter((s) => cities.some((c) => String(s.venue || '').includes(c)));
  const venues = [...new Set(shows.map((s) => s.venue))];
  if (cities.length === 1 && shows.length) return { ...item, saleScope: cities, shows, showCount: shows.length, venue: venues[0], venueCount: venues.length, startDate: shows[0].date, endDate: shows[shows.length - 1].date };
  return { ...item, saleScope: cities };
}
