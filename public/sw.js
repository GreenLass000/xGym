// Online-first: intentionally no fetch handler or offline cache.
// The browser always requests the current app and assets from the network.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
