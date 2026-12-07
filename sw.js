// Офлайн-кэш: сначала отдаём из кэша, параллельно обновляем с сервера.
// При изменении файлов увеличьте VERSION — старый кэш удалится.
const VERSION = 'bobic-v19';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/ui.js',
  './js/store.js',
  './js/dates.js',
  './js/views/today.js',
  './js/views/plan.js',
  './js/views/health.js',
  './js/views/ref.js',
  './js/views/schedule.js',
  './js/views/vet.js',
  './js/views/care.js',
  './js/views/family.js',
  './js/views/camera.js',
  './js/views/daily.js',
  './js/views/rituals.js',
  './js/views/visit.js',
  './js/views/shop.js',
  './js/views/weekly.js',
  './js/views/alone.js',
  './js/views/food.js',
  './js/sync.js',
  './js/contacts.js',
  './js/cam.js',
  './js/sound.js',
  './js/data/care.js',
  './js/data/daily.js',
  './js/data/rituals.js',
  './js/data/weekly.js',
  './js/data/schedule.js',
  './js/data/dog.js',
  './js/data/feeding.js',
  './js/data/health.js',
  './js/data/plan.js',
  './js/data/skills.js',
  './js/data/social.js',
  './js/data/reference.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' — мимо HTTP-кэша браузера, чтобы новая версия была действительно новой
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const fresh = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => cached);
      return cached || fresh;
    }),
  );
});
