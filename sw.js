// Service worker: face aplicația instalabilă pe telefon și o deschide și fără internet.
// Regula: întâi rețeaua (ca fondatorii și elevii să vadă mereu versiunea nouă),
// iar dacă nu e internet, copia salvată. Datele din Supabase NU se salvează aici.
const CACHE = 'ausf-v1';
const ESENTIALE = [
  './', './index.html', './login.html', './reset.html',
  './logo.png', './manifest.webmanifest',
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
  // Doar fișierele aplicației (nu Supabase sau alte site-uri), doar citiri.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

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
