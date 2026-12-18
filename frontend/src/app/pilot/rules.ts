import type notices from './notices.json';
export type Notice = (typeof notices)[number];
export type Round = Notice['rounds'][number] & {
  archive?: boolean;
  annual?: boolean;
  minAge?: number;
  card?: boolean;
  app?: boolean;
  jpPhone?: boolean;
  foreign?: boolean;
  companion?: boolean;
  result?: string;
  payEnd?: string;
};
export type Answers = Record<string, string>;
export function phase(r: Round, now: number | null) {
  if (r.archive) return 'closed';
  const start = Date.parse(r.open),
    end = Date.parse(r.end);
  if (now === null || !Number.isFinite(now) || !(start < end)) return 'unknown';
  return now >= end ? 'closed' : now < start ? 'upcoming' : 'open';
}
// Only an explicitly scoped, complete set of reviewed rules can yield eligible.
export function assess(r: Round, a: Answers, now: number | null, fresh: boolean) {
  const when = phase(r, now);
  if (when === 'closed') return { status: 'closed', reasons: ['closed'] };
  if (
    !fresh ||
    when === 'unknown' ||
    !r.max ||
    !r.minAge ||
    [r.annual, r.foreign, r.jpPhone, r.companion, r.card, r.app].some((x) => typeof x !== 'boolean')
  )
    return { status: 'unknown', reasons: ['unknown'] };
  const blocks: string[] = [],
    needs: string[] = [],
    missing: string[] = [];
  const count = Number(a.count);
  if (!Number.isInteger(count) || count < 1) missing.push('count');
  else if (count > r.max) blocks.push('count');
  if (!['kr', 'jp', 'other'].includes(a.region)) missing.push('region');
  else if (r.foreign && a.region === 'jp') blocks.push('region');
  if (!['none', 'month', 'year'].includes(a.plan)) missing.push('plan');
  else if (a.plan === 'none' || (r.annual && a.plan !== 'year')) needs.push(r.annual ? 'premium' : 'plan');
  for (const [key, required] of Object.entries({
    phone: r.jpPhone,
    guest: r.companion && count > 1,
    card: r.card,
    app: r.app,
    age: true,
  })) {
    if (!required) continue;
    if (a[key] === 'no') (key === 'age' ? blocks : needs).push(key);
    else if (a[key] !== 'yes') missing.push(key);
  }
  const status = blocks.length
    ? 'blocked'
    : missing.length
      ? 'unknown'
      : needs.length
        ? 'conditional'
        : when === 'upcoming'
          ? 'upcoming'
          : 'eligible';
  return { status, reasons: [...blocks, ...missing, ...needs] };
}
