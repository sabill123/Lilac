/* 공연 비교 사이트를 「공식 사이트」로 표시하지 않는다. 출연자 자리의 날짜 줄은 출연자가 아니다 */
import assert from 'node:assert/strict';import { officialSiteOk, officialHosts, isPerformerName } from '../backend/lib/live/festivals.mjs';
for (const u of ['https://www.bushikaku.net/expedition/concert/show/detail/462079-0001/', 'https://example-guide.jp/events/123456', 'https://prtimes.jp/main/html/rd/p/1.html', 'https://eplus.jp/sf/detail/1', 'nope']) assert.ok(!officialSiteOk(u), u);
for (const u of ['https://eightballfestival.jp/', 'https://www.irocks.jp/IROCKS2027/', 'https://8dabe.com/2026/11/23/hachidori/', 'https://su-xing-cyu.com/contents/1130964', 'https://mayforth.jp/news/fbd7ff2c-6140-4095-a560-3a6e5271a3a8']) assert.ok(officialSiteOk(u), u);
const two = officialHosts([{ title: 'ALPHA FEST 2027', url: 'https://list.example/a' }, { title: 'BRAVO FEST 2027', url: 'https://list.example/b' }, { title: 'IROCKS 2027 DAY1', url: 'https://www.irocks.jp/1' }, { title: 'IROCKS 2027 DAY2', url: 'https://www.irocks.jp/2' }]);
assert.ok(!officialSiteOk('https://list.example/a', two), '서로 다른 행사 둘이 가리키는 호스트는 목록 사이트'); assert.ok(officialSiteOk('https://www.irocks.jp/1', two), '같은 행사의 이틀은 하나로 센다');
for (const n of ['<1月9日(土)>', '1/9', '【DAY1】']) assert.ok(!isPerformerName(n), n); for (const n of ['10-FEET', '9mm Parabellum Bullet', '2am', '14KT', 'ヨルシカ', '=LOVE']) assert.ok(isPerformerName(n), n);
console.log('PASS festival official');
