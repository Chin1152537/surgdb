// Surgical Database — offline cache for the app itself (no patient data ever passes through here)
const VERSION = 'surgdb-4.4.0'
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png']
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())) })
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  if (new URL(req.url).pathname.endsWith('/version.json')) return // always from network
  if (req.mode === 'navigate') {
    // network first → always get the newest version when online; cached copy when offline
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put('./index.html', cp)); return r }).catch(() => caches.match('./index.html')))
    return
  }
  e.respondWith(caches.match(req).then(r => r || fetch(req)))
})
