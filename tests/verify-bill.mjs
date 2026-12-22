/* 첫 결제 내역 — 공식 문구에서 읽은 줄과 합계가 맞을 때만 만든다 */
import { bill } from '../frontend/src/app/membership/bill.ts';
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) pass++; else { fail++; console.log('  FAIL', name, got === undefined ? '' : JSON.stringify(got)); } };
let b = bill('US$95', ['연회비 US$80 + 해외 배송 US$15. 배송 여부는 선행 등급과 무관합니다.']);
check('설명의 A + B 와 금액 칸이 같으면 공식 합계', b && b.lines.length === 2 && b.lines[0].label === '연회비' && b.lines[1].amount === 'US$15' && b.total === 'US$95' && b.stated, b);
b = bill('US$95', ['年会費 US$80＋海外送料 US$15。発送の有無で先行の区分は変わりません。']);
check('일본어 문구(전각 ＋)', b && b.lines[1].label === '海外送料' && b.total === 'US$95' && b.stated, b);
b = bill('入会金500円＋年会費 4,000円＝初年度4,500円', ['첫해 합계이며 WEB 가입 시 입금수수료 262円(税込)이 별도.']);
check('금액 칸 안의 A＋B＝합계', b && b.lines[0].label === '入会金' && b.lines[0].amount === '500円' && b.total === '¥4,500' && b.stated, b);
b = bill('合計 5,200円（税込）', ['연회비 5,000円(税込)+수수료 200円(税込). 첫해와 2년차 이후 모두 같은 금액으로 표시됨.']);
check('괄호 표기는 이름에서 뺀다', b && b.lines.map((x) => x.label).join('|') === '연회비|수수료' && b.total === '¥5,200' && b.stated, b);
b = bill('入会金 ¥ 1,000 (税込) ＋ 入会費 ¥ 4,900 (税込)', ['입회금+연액 회비이며 별도 수수료 300円(税込)이 붙습니다.']);
check('합계가 적혀 있지 않으면 계산값임을 표시', b && b.total === '¥5,900' && b.stated === false, b);
b = bill('¥5,500', ['입회비 ¥1,100 + 연회비 ¥5,500 + 사무 수수료 ¥250. 금융기관 수수료 별도.']);
check('금액 칸이 내역의 한 줄이면 합계는 계산값', b && b.lines.length === 3 && b.total === '¥6,850' && b.stated === false, b);
check('합계가 내역과 다르면 만들지 않는다', bill('¥9,999', ['입회비 ¥1,100 + 연회비 ¥5,500']) === null);
check('적힌 합계가 틀리면 만들지 않는다', bill('入会金500円＋年会費 4,000円＝初年度5,000円', []) === null);
check('통화가 섞이면 만들지 않는다', bill('US$95', ['연회비 US$80 + 배송 ¥1,100']) === null);
check('더하기가 없으면 만들지 않는다', bill('¥8,800', ['premium 선행 대상.']) === null);
check('이름이 문장처럼 길면 만들지 않는다', bill('¥5,000', ['가입할 때 한 번만 내는 돈이라고 안내하는 금액 ¥1,000 + 회비 ¥4,000']) === null);
check('나눔표(／)는 합산으로 보지 않는다', bill('入会金 1000円／年会費 一年 4800円', ['입회금과 1년 회비이며 이체 수수료는 본인 부담.']) === null);
/* 실제 자료 전체: 만들어진 내역은 모두 합이 맞아야 한다 */
const more = JSON.parse(readFileSync(new URL('../frontend/src/app/membership/more.json', import.meta.url), 'utf8'));
let made = 0, bad = [];
for (const [id, g] of Object.entries(more.guides)) for (const side of ['jp', 'ovs']) for (const p of g[side] || []) for (const li of [0, 1]) {
  const r = bill(p.price, [p.note[li], p.title[li]]); if (!r) continue; made++;
  const sum = r.lines.reduce((n, x) => n + Number(x.amount.replace(/[^\d.]/g, '')), 0);
  if (Math.abs(sum - Number(r.total.replace(/[^\d.]/g, ''))) > 0.001 || r.lines.some((x) => !x.label)) bad.push(id);
}
check(`조사 자료에서 만든 내역 ${made}건의 합이 모두 맞다`, made >= 6 && !bad.length, bad);
console.log(`${pass}/${pass + fail} 통과 (자료 내역 ${made}건)`);
process.exit(fail ? 1 : 0);
