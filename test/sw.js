// Service worker: bewaart de app zelf op de tablet, zodat hij ook zonder internet opstart.
// Werkwijze: altijd eerst de nieuwste versie van internet halen (zo komen updates meteen binnen);
// lukt dat niet binnen een paar seconden, dan de bewaarde kopie gebruiken.
// Firebase-verkeer (database en inloggen) gaat hier niet doorheen; dat regelt de app zelf.
const CACHE = 'kt-v10';
const CORE = [
  './', './index.html', './app.js', './common.js', './config.js', './style.css',
  './tv.html', './tv.js', './logo.png', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './manifest.webmanifest',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
];
const CACHEABLE = url => url.origin === self.location.origin || url.href.startsWith('https://www.gstatic.com/firebasejs/') || url.href.startsWith('https://cdnjs.cloudflare.com/');

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(CORE.map(u => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('kt-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const timeout = (ms, p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!CACHEABLE(url)) return; // Firebase database/inloggen: niet aankomen
  const same = url.origin === self.location.origin;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // eigen bestanden altijd vers controleren (anders houdt GitHub ze 10 minuten vast)
      const fresh = same ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : req;
      const res = await timeout(5000, fetch(fresh));
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => { });
      return res;
    } catch (err) {
      const hit = await cache.match(req) || await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const page = url.pathname.endsWith('tv.html') ? './tv.html' : './index.html';
        const p = await cache.match(page); if (p) return p;
      }
      throw err;
    }
  })());
});
