// Service worker de alineate: recibe los avisos push y abre el partido al tocarlos.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: e.data ? e.data.text() : 'alineate' };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'alineate', {
      body: d.body || '',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      tag: d.tag,
      renotify: !!d.tag,
      data: { url: d.url || '/', actionUrl: d.actionUrl || null },
      // botones (Android/computadora; iOS todavía no los muestra)
      actions: Array.isArray(d.actions) ? d.actions.slice(0, 2) : [],
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  // botón "Voy" / "No voy": abre el partido con la respuesta ya marcada
  const target = e.action && data.actionUrl ? data.actionUrl.replace('{action}', e.action) : data.url || '/';
  const url = new URL(target, self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.location.origin) && 'focus' in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
