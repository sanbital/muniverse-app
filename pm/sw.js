const CACHE = 'muniverse-pm-static-v12'
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const page = await fetch('./')
    if (!page.ok) throw new Error('App shell unavailable')
    const html = await page.clone().text()
    await cache.put('./', page)
    const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match =>
      new URL(match[1], self.registration.scope)).filter(url => url.origin === self.location.origin)
    await cache.addAll([...new Set(assets.map(url => url.href)),
      new URL('./icon.svg', self.registration.scope).href,
      new URL('./manifest.webmanifest', self.registration.scope).href])
  })())
  self.skipWaiting()
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    key.startsWith('muniverse-pm-static-') && key !== CACHE).map(key => caches.delete(key)))))
  self.clients.claim()
})
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.includes('/auth/') || url.pathname.includes('/rest/')) return
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request)
      if (response.ok) {
        const cache = await caches.open(CACHE)
        await cache.put(event.request, response.clone())
      }
      return response
    } catch {
      return await caches.match(event.request) ?? await caches.match('./') ??
        new Response('오프라인입니다', { status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    }
  })())
})

