// Nur für Benachrichtigungen der SiP-App. Speichert absichtlich nichts zwischen,
// damit immer die aktuelle Version der App geladen wird.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Ein Tipp auf die Benachrichtigung holt die offene App nach vorne oder öffnet sie
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.registration.scope));
      return open ? open.focus() : self.clients.openWindow(self.registration.scope);
    }),
  );
});
