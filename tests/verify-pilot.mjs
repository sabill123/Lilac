import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
import { revisionReader, createBudget } from '../backend/lib/work-budget.mjs';
import { digest, monitor } from '../backend/lib/notice-check.mjs';
import { validEvent } from '../backend/lib/agenda.mjs';
import data from '../frontend/src/app/pilot/notices.json' with { type: 'json' };
import sources from '../frontend/src/app/pilot/sources.json' with { type: 'json' };
const load = async (file) => {
  const src = readFileSync(new URL('../frontend/src/app/pilot/' + file + '.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
};
const { assess, phase } = await load('rules');
const { ics } = await load('calendar');
const now = Date.parse('2026-12-18T12:00:00+09:00');
let calls = 0,
  revision = 1;
const catalog = revisionReader(
  async () => revision,
  async () => ({ artists: { n: ++calls } }),
  {},
);
const reads = await Promise.all(Array.from({ length: 20 }, catalog));
assert.equal(calls, 1);
assert.ok(reads.every((x) => x === reads[0]));
revision++;
assert.equal((await catalog()).artists.n, 2);
const budget = createBudget({ rss: () => 1, limit: 2, log: () => {} });
let release;
const long = budget(
  'warm',
  () =>
    new Promise((resolve) => {
      release = resolve;
    }),
  true,
);
assert.equal((await budget('charts', () => assert.fail(), true)).lastError, 'budget_deferred');
release();
await long;
assert.equal(await budget('charts', () => 42, true), 42);
assert.equal(
  (await createBudget({ rss: () => 2, limit: 2, log: () => {} })('pressure', () => assert.fail())).lastError,
  'budget_deferred',
);
console.log('PASS shared catalog read, revision, pressure and concurrent background guard');
let body = 'notice';
const probe = monitor(
  { test: { url: sources.tokyo.url, hash: digest(body), checked: sources.tokyo.checked } },
  async () => new Response(body, { status: body ? 200 : 503 }),
);
for (const [value, expected] of [
  ['notice', 'same'],
  ['changed deadline', 'changed'],
  ['', 'unavailable'],
]) {
  body = value;
  await probe.refresh();
  assert.equal(probe.status.test.state, expected);
}
console.log('PASS controlled notice change and fetch failure');
const seen = new Set();
for (const n of data) {
  assert.ok(n.proof.length);
  for (const id of n.proof) assert.ok(sources[id] && sources[id].hash.length === 64);
  for (const r of n.rounds) {
    const id = n.slug + ':' + r.key;
    assert.ok(!seen.has(id));
    seen.add(id);
    assert.ok(Date.parse(r.end) > Date.parse(r.open));
    assert.ok(r.apply.startsWith('https://'));
    if (r.archive) assert.equal(phase(r, now), 'closed');
  }
}
const [first, next] = data[0].rounds;
const good = { plan: 'year', count: '2', region: 'kr', phone: 'no', app: 'yes', card: 'yes', age: 'yes' };
const decide = (patch, r = first, t = now, fresh = true) => assess(r, { ...good, ...patch }, t, fresh).status;
assert.equal(decide({}), 'eligible');
assert.equal(decide({ region: 'jp' }), 'blocked');
assert.equal(decide({ age: 'no' }), 'blocked');
assert.equal(decide({ count: '5' }), 'blocked');
assert.equal(decide({ card: 'no' }), 'conditional');
assert.equal(decide({ plan: 'month' }), 'conditional');
assert.equal(decide({ plan: 'month' }, next), 'upcoming');
assert.equal(decide({ plan: 'month' }, next, Date.parse(next.open)), 'eligible');
assert.equal(decide({}, first, Date.parse(first.end)), 'closed');
assert.equal(decide({}, first, null), 'unknown');
assert.equal(decide({}, first, now, false), 'unknown');
assert.equal(decide({}, { ...first, card: undefined }), 'unknown');
assert.equal(decide({ guest: 'no' }, { ...first, companion: true }), 'conditional');
let cases = 0,
  allowed = 0;
for (const region of ['kr', 'jp', 'other', ''])
  for (const plan of ['none', 'month', 'year', ''])
    for (const count of ['1', '2', '3', '4', '5', ''])
      for (const app of ['yes', 'no', ''])
        for (const card of ['yes', 'no', ''])
          for (const age of ['yes', 'no', ''])
            for (const fresh of [true, false]) {
              const ok = decide({ region, plan, count, card, app, age }, first, now, fresh) === 'eligible';
              cases++;
              if (ok) allowed++;
              assert.equal(
                ok,
                !!(
                  fresh &&
                  ['kr', 'other'].includes(region) &&
                  plan === 'year' &&
                  count &&
                  Number(count) <= 4 &&
                  age === 'yes' &&
                  app === 'yes' &&
                  card === 'yes'
                ),
              );
            }
console.log('PASS', cases, 'eligibility combinations, eligible:', allowed, ', false positives: 0');
const e = {
  id: 'test',
  at: first.end,
  kind: 'end',
  title: '테스트, 캘린더; 日本語'.repeat(4),
  route: '#/plan/vaundy-tokyo',
  alert: true,
  done: false,
};
assert.ok(validEvent(e));
for (const bad of [
  { route: 'javascript:alert(1)' },
  { id: 'bad\r\n' },
  { kind: 'fake' },
  { at: 'tomorrow' },
  { title: 'bad\nATTENDEE:x' },
  { token: 'x' },
])
  assert.equal(validEvent({ ...e, ...bad }), false);
const payload = ics([e], false);
assert.ok(payload.split('\r\n').every((x) => Buffer.byteLength(x) <= 75));
assert.match(payload, /DTSTART:20261220T145900Z/);
assert.match(payload, /TRIGGER:-P1D/);
assert.doesNotMatch(ics([{ ...e, alert: false }], true), /VALARM/);
console.log('PASS calendar UTC, alarm, 75-octet folding and injection rejection');
