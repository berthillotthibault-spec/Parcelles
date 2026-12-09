// 10.57.1 : service worker de l'espace gérant (admin.html), portée ./admin seulement. Notifications des nouveaux
// messages au support (Worker, route /push/support) ; aucun cache : la page gérant reste hors de l'appli hors connexion.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  let d;
  try { d = event.data?.json() || {}; } catch { d = {title: 'Parcelles · Support', body: event.data?.text?.() || ''}; }
  event.waitUntil(self.registration.showNotification(String(d.title || 'Parcelles · Support').slice(0, 120),
    {body: String(d.body || '').slice(0, 200), tag: String(d.tag || 'support'), icon: './icon-192.png', badge: './icon-192.png', data: {url: d.url || './admin.html#support'}}));
});
self.addEventListener('notificationclick', event => {
  const target = new URL(event.notification?.data?.url || './admin.html#support', self.registration.scope).href;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const open = windows.find(c => c.url.includes('/admin.html'));
    if (open) { await open.focus(); if ('navigate' in open) await open.navigate(target).catch(() => {}); return; }
    await self.clients.openWindow(target);
  })());
});
