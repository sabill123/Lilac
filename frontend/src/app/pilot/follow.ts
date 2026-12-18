import { state } from '../state';
import { onLive } from '../live';
import { api } from '../../api';
import { l } from './common';
import { toast } from '../ui';
import type { Concert } from '../cards';
const key = () => `lilac.follow-updates.${state.me?.id || 'guest'}`;
export function followChoice() {
  if (!state.me || !state.follows.length) return '';
  let enabled = false;
  try {
    enabled = localStorage.getItem(key()) === 'on';
  } catch {}
  return `<div class="pl-tools"><label><input type="checkbox" data-follow-alert ${enabled ? 'checked' : ''}>${l('팔로우한 팀의 새 공연·팬클럽 변경 알림 (이 브라우저)', 'フォロー中の新規公演・FC変更通知（このブラウザ）')}</label></div>`;
}
function tell(name: string, body: string) {
  toast(`${name} · ${body}`);
  try {
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      const n = new Notification(name, { body, tag: 'lilac:' + name });
      n.onclick = () => {
        window.focus();
        location.hash = '#/my';
      };
    }
  } catch {}
}
export function installFollowAlerts() {
  let pending = false;
  async function scan(seed = false) {
    const id = key();
    if (!state.me || !state.follows.length || pending || localStorage.getItem(id) !== 'on') return;
    pending = true;
    try {
      const response = await api('/api/live/concerts?edition=all&scope=all&origin=all');
      if (id !== key() || localStorage.getItem(id) !== 'on' || !response.items?.length) return;
      const items: Concert[] = response.items.filter(
        (c: Concert) =>
          !c.unconfirmed && !c.trade && c.artistId && state.follows.some((f) => f.artistId === c.artistId),
      );
      const seen: Record<string, string[]> = JSON.parse(localStorage.getItem(id + '.seen') || '{}');
      for (const f of state.follows) {
        const rows = items.filter((c) => c.artistId === f.artistId),
          k = 'artist:' + f.artistId;
        const prior = seen[k];
        const added = rows.filter((c) => !prior?.includes(c.id));
        if (!seed && prior && added.length)
          tell(f.name, l('새로 확인된 공연', '新しく確認した公演') + ' · ' + added[0].title);
        seen[k] = [...new Set([...rows.map((c) => c.id), ...(prior || [])])].slice(0, 150);
      }
      localStorage.setItem(
        id + '.seen',
        JSON.stringify(
          Object.fromEntries(
            Object.entries(seen).filter(([k]) => state.follows.some((f) => 'artist:' + f.artistId === k)),
          ),
        ),
      );
    } finally {
      pending = false;
    }
  }
  document.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.matches('[data-follow-alert]')) return;
    try {
      localStorage.setItem(key(), el.checked ? 'on' : 'off');
      if (el.checked) void scan(true).catch(() => {});
      else localStorage.removeItem(key() + '.seen');
    } catch {
      el.checked = false;
      toast(l('저장할 수 없습니다.', '保存できません。'));
    }
  });
  onLive((u) => {
    try {
      if (!state.me || localStorage.getItem(key()) !== 'on') return;
      if (u.topic === 'fanclubs')
        for (const f of state.follows) {
          if (u.keys.includes('fc-' + f.artistId))
            tell(f.name, l('팬클럽 정보 변경 · 원문 확인', 'FC情報変更・原文を確認'));
        }
      if (u.topic === 'concerts' || u.topic === 'fanclubs') void scan().catch(() => {});
    } catch {}
  });
  window.addEventListener('focus', () => void scan().catch(() => {}));
  void scan().catch(() => {});
}
