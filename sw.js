const CACHE = 'ausf-v5';
const ESENTIALE = [
  './', './index.html', './login.html', './reset.html',
  './logo.jpg', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ESENTIALE)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Fișierele cu ?v= nu se schimbă niciodată sub același nume: le dăm din cache.
  if (url.searchParams.has('v')) {
    event.respondWith(
      caches.match(req).then((salvat) => salvat || fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copie = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copie));
        }
        return res;
      }))
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copie = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copie));
        }
        return res;
      })
      .catch(async () => {
        const salvat = await caches.match(req);
        if (salvat) return salvat;
        if (req.mode === 'navigate') {
          return (await caches.match('./index.html')) || Response.error();
        }
        return Response.error();
      })
  );
});

// ---------- Notificări pe telefon (le trimite funcția „trimite-notificare”) ----------
self.addEventListener('push', (event) => {
  let date = {};
  try { date = event.data ? event.data.json() : {}; } catch (_) { date = { text: event.data ? event.data.text() : '' }; }
  const titlu = date.titlu || 'AUSF';
  event.waitUntil(Promise.all([
    self.registration.showNotification(titlu, {
      body: date.text || '',
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: date.id ? `ausf-${date.id}` : undefined,
      data: { tab: date.tab || '' },
      lang: 'ro'
    }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((ferestre) => ferestre.forEach((f) => f.postMessage({ tip: 'notificare-noua' })))
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const tab = (event.notification.data && event.notification.data.tab) || '';
  event.waitUntil((async () => {
    const ferestre = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aplicatia = ferestre.find((f) => new URL(f.url).origin === self.location.origin);
    if (aplicatia) {
      await aplicatia.focus();
      aplicatia.postMessage({ tip: 'deschide', tab });
      return;
    }
    const url = new URL('./index.html', self.registration.scope);
    if (tab) url.searchParams.set('notif', tab);
    await self.clients.openWindow(url.href);
  })());
});
