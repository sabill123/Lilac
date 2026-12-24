import { followChoice } from './follow';
import { sharedServerClock } from '../server-clock';
import { api } from '../../api';
import { state, sessionReady } from '../state';
import { esc, ticketNow, toast } from '../ui';
import { fmt, ja, l, tr, version, notices, route, check, verified } from './common';
import { ics, labels } from './calendar';
import type { Entry, Kind } from './calendar';
const key = 'lilac.guest.agenda.v1';
type Book = { rev: number; items: Entry[] };
const read = async (): Promise<Book> => {
  await sessionReady;
  return state.me
    ? await api('/api/agenda')
    : JSON.parse(localStorage.getItem(key) || '{"rev":0,"items":[]}');
};
const owner = () => state.me?.id || 'guest';
async function change(edit: (items: Entry[]) => Entry[], expected?: number) {
  await sessionReady;
  const user = owner();
  const b = await read();
  if (owner() !== user || (expected !== undefined && expected !== b.rev)) throw Error();
  const items = edit(b.items);
  if (items.length > 120) throw Error();
  if (state.me) await api('/api/agenda', { method: 'PUT', body: JSON.stringify({ rev: b.rev, items }) });
  else localStorage.setItem(key, JSON.stringify({ rev: b.rev + 1, items }));
}
export const failed = () =>
  l(
    '저장하지 못했습니다. MY에서 새로고침 후 다시 시도하세요.',
    '保存できません。マイページを更新して再試行してください。',
  );
export async function addEvents(rows: Entry[]) {
  if (!rows.length) throw Error();
  await change((items) => {
    const merged = new Map(items.map((x) => [x.id, x]));
    for (const row of rows) {
      const prev = merged.get(row.id);
      merged.set(row.id, { ...row, done: prev?.done ?? false, alert: prev?.alert ?? row.alert });
    }
    return [...merged.values()];
  });
}
export function entry(
  title: string,
  kind: Kind,
  at: string,
  route: string,
  id = route + ':' + kind + ':' + at,
): Entry {
  return {
    title: title.slice(0, 175),
    kind,
    at: new Date(at).toISOString(),
    route,
    id: id.slice(0, 295),
    alert: false,
    done: false,
  };
}
export function addButton(title: string, kind: Kind, at: string | undefined | null, route: string) {
  const dayOnly = !!at && /^\d{4}-\d{2}-\d{2}$/.test(at);
  if (dayOnly) at += 'T09:00:00+09:00';
  if (
    !at ||
    !/(?:Z|[+]09:00)$/.test(at) ||
    !Number.isFinite(Date.parse(at)) ||
    Date.parse(at) < (ticketNow() ?? 0)
  )
    return '';
  /* 시각이 없는 일정은 날짜만 보여 준다. 09:00은 알림을 울릴 시각일 뿐 예매·공연 시각이 아니다 */
  return `<button type="button" class="pl-link" data-pl-add="${esc(JSON.stringify(entry(dayOnly ? title + l(' (날짜 알림)', '（日付通知）') : title, kind, at, route)))}">${tr(labels[kind])} · ${dayOnly ? fmt(at).slice(0, 10) + l(' (시각 미확인)', '（時刻未確認）') : fmt(at)} ${l('저장', '保存')}</button>`;
}
const safeRoute = (r: string) =>
  /^#\/(?:plan|concert|fanclub|artist|release)\/[\p{L}\p{N}._%~-]+$/u.test(r) ? r : '#/my';
export function renewal(title: string, id: string) {
  return `<form class="pl-renew" data-title="${esc(title)}" data-id="${esc(id)}"><label>${l('내 갱신일 (직접 입력)', '更新日（手入力）')}<input type="date" required name="date"></label><button class="btn btn-line">${l('갱신일 저장', '更新日を保存')}</button></form>`;
}
export function journal() {
  return `<section class="pl-agenda" id="agenda"><h2>${l('내 팬 활동 일정', 'ファン活動の予定')}</h2><div data-schedule aria-live="polite"></div></section>`;
}
const last = (x: Entry) => notices.find((n) => route(n) === x.route);
const applied = (x: Entry) => ['start', 'end', 'result', 'pay'].includes(x.kind);
export async function drawAgenda(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-schedule]');
  if (!box) return;
  try {
    await sessionReady;
    const user = owner();
    const [b, proof] = await Promise.all([
      read(),
      check(),
      ticketNow() === null ? sharedServerClock().sync() : null,
    ]);
    if (!box.isConnected || user !== owner()) return;
    const now = ticketNow();
    const stale = (x: Entry) => {
      const n = last(x);
      return n && (x.version !== version(n) || !verified(n, proof, now));
    };
    const items = [...b.items].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    box.innerHTML =
      `<p>${state.me ? l('계정에 동기화됩니다.', 'アカウントに同期されます。') : l('이 브라우저에만 저장됩니다. 계정 일정과 분리됩니다.', 'このブラウザにのみ保存。アカウントの予定とは別です。')} · KST / JST</p>${followChoice()}` +
      (items.length
        ? `<div class="pl-tools"><button class="btn btn-line" data-export>${l('캘린더로 내보내기', 'カレンダーに書き出す')} (.ics)</button><button class="btn btn-line" data-enable>${l('기기 알림 허용', '端末通知を許可')}</button></div><p>${l('선택한 일정은 하루 전에 알립니다. 브라우저 알림은 사이트를 열어 둔 동안만 작동합니다. 닫은 뒤에는 캘린더에 가져오세요. 변경 시 다시 내보내야 합니다.', '選択した予定は前日に通知。ブラウザ通知はサイトを開いている間のみ。閉じる前にカレンダーに取り込んでください。変更後は再出力が必要です。')}</p>` +
          items
            .map(
              (x, i) =>
                `<article data-index="${i}"><div><time>${/ \(날짜 알림\)$|（日付通知）$/.test(x.title) ? fmt(x.at).slice(0, 10) : fmt(x.at)}</time> · ${tr(labels[x.kind])}${now !== null && Date.parse(x.at) < now ? ' · ' + l('지남', '終了') : ''}<a href="${esc(safeRoute(x.route))}">${esc(x.title)}</a>${stale(x) ? `<strong>${l('원문 재확인 필요 · 알림/내보내기 보류', '要再確認・通知と出力を保留')}</strong>` : ''}</div><div class="pl-tools"><label><input type="checkbox" data-field="done" ${x.done ? 'checked' : ''}>${x.kind === 'end' ? l('응모 완료 (직접 표시)', '申込済み（自己申告）') : l('확인 완료', '確認済み')}</label><label><input type="checkbox" data-field="alert" ${x.alert ? 'checked' : ''} ${stale(x) ? 'disabled' : ''}>${l('알림', '通知')}</label><button class="btn btn-ghost" data-remove>${l('삭제', '削除')}</button></div></article>`,
            )
            .join('')
        : `<a class="pl-link" href="#/concerts">${l('관심 공연 일정 찾기', '公演を探す')} →</a>`);
    const edit = async (id: string, field?: string, v?: boolean) => {
      try {
        if (user !== owner()) throw Error();
        await change(
          (rows) =>
            field
              ? rows.map((x) => (x.id === id ? { ...x, [field]: v } : x))
              : rows.filter((x) => x.id !== id),
          b.rev,
        );
      } catch {
        toast(failed());
      }
      if (box.isConnected) void drawAgenda(root);
    };
    box.querySelectorAll<HTMLElement>('article').forEach((row, i) => {
      row
        .querySelectorAll<HTMLInputElement>('[data-field]')
        .forEach((el) => (el.onchange = () => void edit(items[i].id, el.dataset.field, el.checked)));
      row.querySelector('button')!.onclick = () => void edit(items[i].id);
    });
    box.querySelector('[data-export]')?.addEventListener('click', async () => {
      const proof = await check();
      if (!box.isConnected || user !== owner()) return;
      const valid = items.filter((x) => {
        const n = last(x);
        return !n || (x.version === version(n) && verified(n, proof, ticketNow()));
      });
      if (!valid.length) return toast(l('재확인 후 내보내세요.', '再確認後に出力してください。'));
      const url = URL.createObjectURL(new Blob([ics(valid, ja())], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Lilac.ics';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
    box.querySelector('[data-enable]')?.addEventListener('click', async () => {
      try {
        if ('Notification' in window && (await Notification.requestPermission()) === 'granted') {
          toast(
            l(
              '알림을 허용했습니다. 일정별 알림을 선택하세요.',
              '通知を許可しました。予定別に選択してください。',
            ),
          );
          void notify();
          return;
        }
      } catch {}
      toast(
        l(
          '기기 설정을 확인하거나 캘린더로 내보내세요.',
          '端末設定を確認するか、カレンダーに出力してください。',
        ),
      );
    });
  } catch {
    box.textContent = failed();
  }
}
async function notify() {
  const now = ticketNow();
  if (now === null || !('Notification' in window) || Notification.permission !== 'granted') return;
  const user = owner();
  const { items } = await read();
  const pending = items.filter(
    (x) => x.alert && !x.done && Date.parse(x.at) > now && Date.parse(x.at) - now <= 86400000,
  );
  if (!pending.length) return;
  const proof = await check();
  if (owner() !== user) return;
  for (const x of pending) {
    const n = last(x);
    if (n && (!verified(n, proof, now) || x.version !== version(n))) {
      const warning = 'lilac.change.' + user + '.' + n.slug;
      if (proof && n.proof.some((k) => proof[k]?.state === 'changed') && !localStorage.getItem(warning)) {
        new Notification(n.name, {
          body: l(
            '공식 공지가 변경되었습니다. MY에서 다시 확인하세요.',
            '公式案内が変更されました。再確認してください。',
          ),
          tag: warning,
        });
        localStorage.setItem(warning, '1');
      }
      continue;
    }
    if (
      applied(x) &&
      x.kind === 'start' &&
      items.some((y) => y.route === x.route && y.done && y.kind === 'end' && y.title === x.title)
    )
      continue;
    const mark = `lilac.notified.${user}.${x.id}`;
    if (localStorage.getItem(mark) === x.at) continue;
    const note = new Notification(tr(labels[x.kind]) + ' · ' + fmt(x.at), { body: x.title, tag: mark });
    note.onclick = () => {
      window.focus();
      location.hash = '#/my';
    };
    localStorage.setItem(mark, x.at);
  }
}
export function installAgenda() {
  document.addEventListener('click', async (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-pl-add]');
    if (!btn) return;
    try {
      await addEvents([JSON.parse(btn.dataset.plAdd!)]);
      btn.textContent = l('MY에 저장됨', '保存済み');
    } catch {
      toast(failed());
    }
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target as HTMLFormElement;
    if (!f.matches('.pl-renew')) return;
    e.preventDefault();
    try {
      const day = String(new FormData(f).get('date'));
      const dt = day + 'T09:00:00+09:00';
      if (ticketNow() === null || Date.parse(dt) <= ticketNow()!)
        return toast(l('미래 날짜를 선택하세요.', '将来の日付を選択してください。'));
      await addEvents([
        entry(
          f.dataset.title!,
          'renew',
          dt,
          '#/fanclub/' + encodeURIComponent(f.dataset.id!),
          'renew:' + f.dataset.id,
        ),
      ]);
      toast(l('MY에 갱신일 저장 · 오전 9시 기준', '更新日を保存 · 午前9時基準'));
    } catch {
      toast(failed());
    }
  });
  const tick = () => void notify().catch(() => {});
  setInterval(tick, 60000);
  window.addEventListener('focus', tick);
  void sessionReady.then(tick);
}
