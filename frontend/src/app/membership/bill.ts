/* 첫 결제 내역 — 공식 문구에 「A + B」로 적힌 금액만 줄로 나눈다.
   사람이 팀마다 손으로 넣지 않고, 요금 문구(금액 칸·코스 이름·설명)에서 읽는다.
   읽은 줄의 합이 공식에 적힌 합계와 다르거나 통화가 섞이면 내역을 만들지 않는다(틀린 합계를 보여 주지 않기 위해). */
export type BillLine = { label: string; amount: string };
export type Bill = { lines: BillLine[]; total: string; stated: boolean };
const AMT = /US\$\s?[\d,]+(?:\.\d+)?|[¥￥]\s?[\d,]+|[\d,]+(?:\.\d+)?\s?(?:円|USD)/;
const value = (s: string) => Number(s.replace(/[^\d.]/g, ''));
const unit = (s: string) => (/US\$|USD/.test(s) ? 'USD' : 'JPY');
const show = (n: number, cur: string) => (cur === 'USD' ? `US$${Number.isInteger(n) ? n : n.toFixed(2)}` : `¥${n.toLocaleString('en-US')}`);
const clean = (s: string) => s.replace(/[（(][^）)]*[）)]/g, ' ').split(/[.。,、:：=＝]\s*/).pop()!.replace(/\s+/g, ' ').trim();

function read(text: string): { lines: BillLine[]; sum: number; cur: string; said: number | null } | null {
  if (!/[+＋]/.test(text)) return null;
  const [left, right] = text.split(/[=＝]/);
  const parts = left.split(/\s*[+＋]\s*/);
  if (parts.length < 2 || parts.length > 5) return null;
  const lines: BillLine[] = [];
  let cur = '', sum = 0;
  for (const piece of parts) {
    const m = piece.match(AMT);
    if (!m) return null;
    const label = clean(piece.slice(0, m.index));
    if (!label || label.length > 14) return null;
    const c = unit(m[0]);
    if (cur && c !== cur) return null;
    cur = c; sum += value(m[0]);
    lines.push({ label, amount: m[0].replace(/\s+/g, '') });
  }
  const tail = right ? right.match(AMT) : null;
  return { lines, sum: Math.round(sum * 100) / 100, cur, said: tail && unit(tail[0]) === cur ? value(tail[0]) : null };
}
/** texts: 화면 언어의 설명·코스 이름. price: 공식 금액 칸 */
export function bill(price: string, texts: string[]): Bill | null {
  for (const text of [price, ...texts]) {
    const r = read(text);
    if (!r) continue;
    const amounts = price.match(new RegExp(AMT.source, 'g')) || [];
    const single = text !== price && amounts.length === 1 && unit(amounts[0]) === r.cur ? value(amounts[0]) : null;
    const said = r.said ?? (single !== null && single === r.sum ? single : null);
    if (r.said !== null && r.said !== r.sum) return null;
    /* 금액 칸이 합계도, 내역의 한 줄도 아니면 서로 다른 금액을 말하는 것이다 */
    if (single !== null && single !== r.sum && !r.lines.some((x) => value(x.amount) === single)) return null;
    return { lines: r.lines, total: show(r.sum, r.cur), stated: said !== null };
  }
  return null;
}
