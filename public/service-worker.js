// Car Experience — Lightweight Static-Asset Cache Service Worker
// Caches HTML, JS, CSS, icons, 3D models & WASM after first load for faster repeat startup
// (keeps network-first for HTML navigations so updates ship immediately; skips Vite dev internals).

const CACHE_NAME = 'car-experience-static-v1'
const STATIC_EXT_RE = /\.(?:html|js|mjs|css|png|jpg|jpeg|webp|svg|ico|woff2?|json|glb|wasm|mp3|ogg|wav)$/i
const DEV_BYPASS_PREFIXES = ['/@vite', '/@fs', '/@id', '/src/', '/node_modules/', '/__vite']

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (DEV_BYPASS_PREFIXES.some(prefix => url.pathname.startsWith(prefix))) return

  // 1. HTML document navigations: Network-First, caching the fresh copy for quick fallback/repeat load
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone()
            void caches.open(CACHE_NAME).then(cache => cache.put(request, copy))
          }
          return response
        })
        .catch(() => caches.match(request)),
    )
    return
  }

  // 2. Static assets (JS/CSS/icons/GLB/WASM/audio): Cache-First after first download, with background refresh for non-hashed files
  if (STATIC_EXT_RE.test(url.pathname)) {
    const isImmutable = url.pathname.startsWith('/assets/') || url.pathname.endsWith('.glb') || url.pathname.endsWith('.wasm')
    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const cached = await cache.match(request)
        const networkFetch = fetch(request).then(response => {
          if (response.ok) {
            void cache.put(request, response.clone())
          }
          return response
        })
        if (cached) {
          if (!isImmutable) {
            event.waitUntil(networkFetch.catch(() => undefined))
          }
          return cached
        }
        return networkFetch
      }),
    )
  }
})
