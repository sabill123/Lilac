/* 도시가 적힌 접수에 투어 첫 공연장·첫날을 붙이지 않는다 */
import assert from 'node:assert/strict';import { roundCities, scopeRound } from '../backend/lib/live/round-scope.mjs';
assert.deepEqual(roundCities('VAWS先行<東京公演>'), ['東京']); assert.deepEqual(roundCities('大阪・福岡公演 先行'), ['大阪', '福岡']); assert.deepEqual(roundCities('全公演先行'), []); assert.deepEqual(roundCities('<2/4公演>プレオーダー受付'), []); assert.deepEqual(roundCities('一般発売'), []);
const tour = { venue: 'GLION ARENA KOBE', venueCount: 3, startDate: '2027-08-14', endDate: '2028-02-12', showCount: 4, shows: [{ date: '2027-08-14', venue: 'GLION ARENA KOBE' }, { date: '2027-10-02', venue: '大阪城ホール' }, { date: '2027-10-03', venue: '大阪城ホール' }, { date: '2028-02-12', venue: '国立代々木競技場 第一体育館' }] };
const osaka = scopeRound(tour, '先行<大阪公演>'); assert.equal(osaka.venue, '大阪城ホール'); assert.equal(osaka.showCount, 2); assert.equal(osaka.startDate, '2027-10-02'); assert.equal(osaka.endDate, '2027-10-03');
const tokyo = scopeRound(tour, '先行<東京公演>'); assert.deepEqual(tokyo.saleScope, ['東京']); assert.equal(tokyo.venueCount, 3, '어느 공연장인지 추정하지 않는다');
assert.equal(scopeRound(tour, '一般発売'), tour); assert.equal(scopeRound({ ...tour, venueCount: 1 }, '東京公演').saleScope, undefined);
console.log('PASS round scope');
