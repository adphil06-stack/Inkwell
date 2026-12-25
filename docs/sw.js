// Offline support: cache the app shell, serve it cache-first, update in the background.
const VERSION = 'inkwell-v37';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/fonts.css',
  'js/app.js', 'js/db.js', 'js/ink.js', 'js/editor.js', 'js/library.js', 'js/export.js', 'js/audio.js', 'js/ui.js', 'js/slides.js', 'js/theme.js', 'js/refine.js',
  'vendor/perfect-freehand.mjs', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/jspdf.umd.min.js', 'vendor/pptx-preview.umd.js', 'vendor/html2canvas-pro.min.js',
  'vendor/fonts/nunito.woff2', 'vendor/fonts/quicksand.woff2', 'vendor/fonts/inter.woff2', 'vendor/fonts/lora.woff2', 'vendor/fonts/fraunces.woff2', 'vendor/fonts/patrick-hand.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png',
  ...['paper', 'classic', 'forest', 'lavender', 'graphite', 'midnight', 'ocean'].flatMap(t =>
    [`manifest-${t}.webmanifest`, `icons/themes/${t}-192.png`, `icons/themes/${t}-apple.png`, `icons/themes/${t}-fav.png`]),
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async cache => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const network = fetch(e.request).then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => cached);
      return cached || network;
    })
  );
});
