// Makes the site installable and shows a friendly page when it is opened without a connection.
// Only offline.html is ever cached: the app, map and orbit data always come from the network,
// so a new release is live on the next visit. Bump the cache name when offline.html changes.
const CACHE = 'sat-orbit-offline-v1'
const OFFLINE_PAGE = new URL('offline.html', self.registration.scope).href

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE_PAGE, { cache: 'reload' }))))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Other sites on the same github.io address share this storage, so only our own old caches go.
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith('sat-orbit-offline-') && name !== CACHE).map((name) => caches.delete(name)))
    // Lets the page request start without waiting for this worker to wake up.
    await self.registration.navigationPreload?.enable()
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith((async () => {
    try {
      return (await event.preloadResponse) || (await fetch(event.request))
    } catch {
      return (await caches.match(OFFLINE_PAGE)) || Response.error()
    }
  })())
})

// Pass reminders are shown through this worker (src/observation/passAlerts.ts). Tapping one brings the site back.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window' })
    const page = pages.find((client) => client.url.startsWith(self.registration.scope))
    return page ? page.focus() : self.clients.openWindow(self.registration.scope)
  })())
})
