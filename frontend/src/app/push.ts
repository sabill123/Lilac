/* 새 댓글 알림 켜기·끄기. 사용자가 버튼을 눌렀을 때만 권한을 묻는다. */
import { api } from '../api';
import { getLocale } from './i18n';

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/* 아이폰은 홈 화면에 추가한 뒤에만 웹 알림을 준다 */
export const needsHomeScreen = () => !pushSupported() && /iphone|ipad/i.test(navigator.userAgent);
const current = async () => (pushSupported() ? (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null : null);

export async function pushState(): Promise<'on' | 'off' | 'denied' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && (await current()) ? 'on' : 'off';
}
export async function pushOn(): Promise<'on' | 'denied'> {
  if ((await Notification.requestPermission()) !== 'granted') return 'denied';
  const { key } = await api('/api/push') as { key: string };
  await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const reg = await navigator.serviceWorker.ready;
  /* 다른 계정이나 옛 키로 만든 구독은 버리고 새로 만든다 */
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  try { await api('/api/push', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON(), lang: getLocale() }) }); }
  catch (e) { await sub.unsubscribe().catch(() => {}); throw e; }
  return 'on';
}
/** 끄기. 로그아웃할 때도 부른다: 공용 기기에 앞사람의 알림이 남지 않게 한다 */
export async function pushOff() {
  const sub = await current().catch(() => null);
  if (!sub) return;
  await api('/api/push', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
