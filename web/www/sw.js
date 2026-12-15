// Lưu sẵn các tệp của app để mở được cả khi không có mạng
const CACHE = 'xoay-rubik-ech-com-1.0.2';
const FILES = [
  './',
  'css/app.css',
  'img/apple-touch-icon.png',
  'img/frog.svg',
  'img/icon-192.png',
  'img/icon-512.png',
  'img/icon-maskable-512.png',
  'img/logo-fg.svg',
  'img/logo.svg',
  'index.html',
  'js/app.js',
  'js/solver-worker.js',
  'manifest.webmanifest',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
