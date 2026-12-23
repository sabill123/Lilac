#!/usr/bin/env node
/** 로그아웃 요청이 실패하면 화면 상태를 로그인으로 남기고 오류를 올린다. 이미 끊긴 세션(401)은 성공. 네트워크 없음. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
const src = fs.readFileSync(new URL('../frontend/src/app/state.ts', import.meta.url), 'utf8');
const at = src.indexOf('export async function logout()'), end = src.indexOf('\n}', at) + 2; assert.ok(at > 0 && end > at);
const js = ts.transpileModule(src.slice(at, end), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
async function run(api) {
  const state = { me: { id: 1 } }, exports = {}, noop = () => {};
  const names = [...new Set(js.match(/\b[a-zA-Z_$][\w$]*(?=\()/g) || [])].filter((n) => !['api', 'logout', 'catch', 'function', 'if'].includes(n));
  new Function('exports', 'api', 'state', ...names, js)(exports, api, state, ...names.map(() => noop));
  try { await exports.logout(); return { state, threw: false }; } catch { return { state, threw: true }; }
}
const fail = (status) => async () => { throw Object.assign(new Error('x'), { status }); };
for (const s of [500, 429, undefined]) { const r = await run(fail(s)); assert.ok(r.threw && r.state.me, `상태 ${s}: 로그아웃된 척하면 안 된다`); }
assert.equal((await run(fail(401))).threw, false); assert.equal((await run(async () => ({}))).threw, false);
console.log('PASS logout honesty (5 cases)');
