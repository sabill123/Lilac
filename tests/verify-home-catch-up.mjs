#!/usr/bin/env node
/** 묵은 홈을 먼저 받은 뒤 다시 읽는 간격(pages/home.ts homeCatchUpDelay). 네트워크 없음. */
import assert from 'node:assert/strict'; import fs from 'node:fs'; import ts from '../frontend/node_modules/typescript/lib/typescript.js';
const src = fs.readFileSync(new URL('../frontend/src/app/pages/home.ts', import.meta.url), 'utf8');
const from = src.indexOf('export const HOME_STALE_MS'), to = src.indexOf('function catchUp('); assert.ok(from > 0 && to > from);
const { homeCatchUpDelay: f } = await import('data:text/javascript,' + encodeURIComponent(ts.transpileModule(src.slice(from, to), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText));
const now = Date.parse('2026-12-23T09:00:00Z'), ago = (m) => new Date(now - m * 60_000).toISOString();
assert.equal(f(ago(0), now, 0), null); assert.equal(f(ago(5), now, 0), null); assert.equal(f(ago(-3), now, 0), null, '기기 시계가 느려도');
assert.deepEqual([0, 1, 2, 3].map((n) => f(ago(600), now, n)), [20_000, 40_000, 90_000, null], '세 번까지만');
for (const bad of [undefined, '', 'x']) assert.equal(f(bad, now, 0), null);
assert.match(src, /void hydrateCover\(root,d,ctrl,alive\);\s*catchUp\(root,alive,ctrl\.signal\)/); assert.match(src.slice(to, to + 700), /signal\.aborted/);
console.log('PASS home catch-up (4 checks)');
