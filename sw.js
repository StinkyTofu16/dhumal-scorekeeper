// Each version is saved whole and used whole, so files from two versions never mix.
// release.sh sets VERSION here and in index.html. Always run it before publishing a change.
const VERSION = '7', CACHE = 'dhumal-' + VERSION, V = '?v=' + VERSION;
const FILES = ['./', 'game.js' + V, 'boom.js' + V, 'net.js' + V, 'online.js' + V, 'online.css' + V,
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'fonts/khand-latin-700-normal.woff2', 'fonts/mukta-latin-400-normal.woff2',
  'fonts/mukta-latin-600-normal.woff2', 'fonts/mukta-latin-700-normal.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('dhumal-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c =>
    (await c.match(e.request.mode === 'navigate' ? './' : e.request)) || fetch(e.request)));
});
