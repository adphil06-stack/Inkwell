// Offline support. The app's own files live in a cache per version and are only ever replaced all together, so
// old and new code can't mix. Big libraries, fonts and icons rarely change, so they're kept between versions
// (bump LIBS if one of them is replaced).
const VERSION = 'inkwell-v45';
const LIBS = 'inkwell-libs-1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/fonts.css',
  'js/app.js', 'js/db.js', 'js/ink.js', 'js/editor.js', 'js/library.js', 'js/export.js', 'js/audio.js', 'js/ui.js', 'js/slides.js', 'js/theme.js', 'js/refine.js', 'js/trace.js',
  'vendor/perfect-freehand.mjs', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/jspdf.umd.min.js', 'vendor/pptx-preview.umd.js', 'vendor/html2canvas-pro.min.js',
  'vendor/fonts/nunito.woff2', 'vendor/fonts/quicksand.woff2', 'vendor/fonts/inter.woff2', 'vendor/fonts/lora.woff2', 'vendor/fonts/fraunces.woff2', 'vendor/fonts/patrick-hand.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png',
  ...['paper', 'classic', 'forest', 'lavender', 'graphite', 'midnight', 'ocean'].flatMap(t =>
    [`manifest-${t}.webmanifest`, `icons/themes/${t}-192.png`, `icons/themes/${t}-apple.png`, `icons/themes/${t}-fav.png`]),
];
const isLib = f => f.startsWith('vendor/') || f.startsWith('icons/');

async function install() {
  const code = await caches.open(VERSION), libs = await caches.open(LIBS);
  // one at a time: gentler on memory than fetching everything at once while the app is opening
  for (const f of FILES) {
    if (!isLib(f)) { await code.add(new Request(f, { cache: 'reload' })); continue; }
    if (await libs.match(f)) continue;
    const had = await caches.match(f);           // already downloaded by an earlier version
    if (had) await libs.put(f, had); else await libs.add(f);
  }
  await self.skipWaiting();
}
self.addEventListener('install', e => e.waitUntil(install()));

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('inkwell-') && k !== VERSION && k !== LIBS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    for (const name of [VERSION, LIBS]) {
      const hit = await (await caches.open(name)).match(e.request, { ignoreSearch: true });
      if (hit) return hit;
    }
    return fetch(e.request);
  })());
});
