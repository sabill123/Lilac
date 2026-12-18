export type Kind = 'start' | 'end' | 'result' | 'pay' | 'show' | 'ticket' | 'renew' | 'sale' | 'release';
export interface Entry {
  id: string;
  title: string;
  at: string;
  kind: Kind;
  route: string;
  alert: boolean;
  done: boolean;
  version?: string;
}
export const labels: Record<Kind, string[]> = {
  start: ['접수 시작', '受付開始'],
  end: ['응모 마감', '受付締切'],
  result: ['당락 발표', '当落発表'],
  pay: ['결제', '決済'],
  show: ['공연', '公演'],
  ticket: ['전자티켓 표시 예정', '電子チケット表示予定'],
  renew: ['팬클럽 갱신', 'FC更新'],
  sale: ['예약 마감', '予約締切'],
  release: ['발매', '発売'],
};
const utc = (s: string) => new Date(s).toISOString().replace(/[-:]/g, '').replace('.000', '');
function folded(s: string) {
  let used = 0,
    out = '';
  for (const c of s) {
    const n = new TextEncoder().encode(c).length;
    if (used + n > 74) {
      out += '\r\n ';
      used = 1;
    }
    used += n;
    out += c;
  }
  return out;
}
const safe = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[\\;,]/g, '\\$&');
export function ics(items: Entry[], ja: boolean) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lilac//Fan Schedule//KO', 'CALSCALE:GREGORIAN'];
  for (const x of items) {
    const summary = safe(`${x.title} · ${labels[x.kind][+ja]}`);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${encodeURIComponent(x.id)}@lilac`,
      `DTSTAMP:${utc(new Date().toISOString()).replace(/\.\d+Z/, 'Z')}`,
      `DTSTART:${utc(x.at)}`,
      `SUMMARY:${summary}`,
      'TRANSP:TRANSPARENT',
    );
    if (x.alert)
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${summary}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  return lines.concat('END:VCALENDAR', '').map(folded).join('\r\n');
}
