/* Hole Story - sw.js: keeps the app on the device, so that it also works without internet. */
const NAME = 'hole-story-1';
const FILES = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'guide.js',
  'denim.js',
  'geometry.js',
  'vision.js',
  'motifs.js',
  'stitches.js',
  'thread.js',
  'letters.js',
  'content.js',
  'podkova.woff2',
  'manifest.webmanifest',
  'icon-512.png',
  'jeans.jpg',
  'tee.jpg',
  'shirt.jpg',
  'jumper.jpg',
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(NAME)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((k) => Promise.all(k.filter((n) => n.startsWith('hole-story-') && n !== NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);
/* Newest version first, the kept copy when there is no connection. */
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const c = r.clone();
          caches.open(NAME).then((s) => s.put(e.request, c));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./'))),
  );
});
