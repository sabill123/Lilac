/* 새 댓글 알림만 담당한다. 화면 파일을 저장하거나 요청을 가로채지 않는다(옛 화면이 남는 문제를 만들지 않기 위해). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* 내용을 못 읽으면 기본 문구로 알린다 */ }
  e.waitUntil(self.registration.showNotification(d.t || 'Lilac', { body: d.b || '', tag: d.k || 'lilac', icon: '/icon-192.png', data: { u: typeof d.u === 'string' && d.u.startsWith('/#/') ? d.u : '/#/my?at=talk' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.u || '/#/my?at=talk', self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = all.find((x) => new URL(x.url).origin === self.location.origin);
    if (c) { await c.focus(); try { await c.navigate(url); return; } catch { /* 옮길 수 없으면 새로 연다 */ } }
    await self.clients.openWindow(url);
  })());
});
