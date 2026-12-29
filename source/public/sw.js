// Surgical Database — offline cache for the app itself (no patient data ever passes through here)
const VERSION = 'surgdb-4.10.0'
const fam = k => k.replace(/-[\d.]+$/, '') // only clean up this app's own old caches (real and test builds share the origin)
const ASSETS = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png']
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())) })
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => fam(k) === fam(VERSION) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())) })
// Safari refuses a navigation answered with a redirected response → rebuild it as a plain response
const clean = r => (r.redirected ? r.blob().then(b => new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers })) : r)
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  if (url.pathname.endsWith('/version.json')) return // always from network
  if (req.mode === 'navigate') {
    // network first (newest version when online) → cached app shell when offline
    e.respondWith(fetch(req).then(clean).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put('./', cp)) } return r })
      .catch(() => caches.match('./').then(r => r || caches.match(req))))
    return
  }
  if (url.pathname.includes('/ocr/')) { // OCR engine: cache on first use for offline scanning
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(n => { if (n.ok) { const cp = n.clone(); caches.open(VERSION).then(c => c.put(req, cp)) } return n })))
    return
  }
  e.respondWith(caches.match(req).then(r => r || fetch(req)))
})
