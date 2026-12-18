// Opt-in moderated sessions only. No identity, input fields, links or cookies.
// Input: JSON array, one row per participant; null means not measured yet.
import { readFileSync } from 'node:fs';
const rows = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const keys = [
  'seconds',
  'eligibleCorrect',
  'companionCorrect',
  'officialCorrect',
  'falsePositive',
  'saved',
  'returned7d',
  'applied',
];
if (
  !Array.isArray(rows) ||
  rows.some(
    (row) =>
      !row ||
      typeof row !== 'object' ||
      Object.keys(row).some((k) => !keys.includes(k)) ||
      keys.some(
        (k) =>
          row[k] != null &&
          (k === 'seconds' ? !(Number.isFinite(row[k]) && row[k] >= 0) : typeof row[k] !== 'boolean'),
      ),
  )
)
  throw Error('Only anonymous QA observations are accepted');
function metric(rows, fn) {
  const data = rows.map(fn).filter((x) => x != null);
  const count = data.filter(Boolean).length;
  return {
    count,
    observed: data.length,
    missing: rows.length - data.length,
    rate: data.length ? count / data.length : null,
  };
}
const output = {
  participants: rows.length,
  within120s: metric(rows, (r) =>
    r.seconds == null || r.eligibleCorrect == null ? null : r.seconds <= 120 && r.eligibleCorrect,
  ),
  companion: metric(rows, (r) => r.companionCorrect),
  official: metric(rows, (r) => r.officialCorrect),
  falsePositive: metric(rows, (r) => r.falsePositive),
  saved: metric(rows, (r) => r.saved),
  returned7d: metric(
    rows.filter((r) => r.saved === true),
    (r) => r.returned7d,
  ),
  appliedSelfReported: metric(rows, (r) => r.applied),
};
const required = [output.within120s, output.companion, output.official, output.falsePositive];
output.taskGate = output.falsePositive.count
  ? 'hold'
  : rows.length < 10 || required.some((x) => x.missing)
    ? 'incomplete'
    : output.within120s.rate >= 0.8 && output.companion.rate >= 0.9 && output.official.rate >= 0.9
      ? 'pass'
      : 'hold';
console.log(JSON.stringify(output, null, 2));
