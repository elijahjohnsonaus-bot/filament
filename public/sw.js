// Shows the price alerts that FilaOz sends (worker.js and push.js) and opens the app at the right list when one is
// tapped. It keeps no copy of the app, so there's nothing here that could hold back a new version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let n;
  try { n = e.data ? e.data.json().notification : e.notification; } catch { /* still has to show something */ }
  n = n || {};
  e.waitUntil(self.registration.showNotification(n.title || 'FilaOz', { body: n.body || 'A price dropped.', tag: n.tag || '', renotify: Boolean(n.tag), lang: 'en-AU', icon: 'apple-touch-icon.png', data: n.navigate || '/' }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    return open.navigate(url);
  })());
});
