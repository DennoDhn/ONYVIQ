/* Push notifications (live build). They never contain message text or names. */
self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    /* unreadable: show the neutral text */
  }
  const url = typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/#/private';
  event.waitUntil(self.registration.showNotification(d.title || 'Neues bei ONYVIQ', { tag: d.tag, data: { url }, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', lang: 'de' }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => 'focus' in c);
      return open ? open.focus().then((c) => c.navigate(url)) : self.clients.openWindow(url);
    }),
  );
});
