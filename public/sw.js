// Only the offline page is cached: API responses and pages hold data of the signed-in user.
// Change the version when offline.html changes, so that browsers fetch it again.
const CACHE = 'balise-offline-v1'
const OFFLINE_URL = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(OFFLINE_URL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()))
  }
})

self.addEventListener('push', (event) => {
  const { title = 'Balise', body, url = '/', tag } = event.data?.json() ?? {}
  event.waitUntil(self.registration.showNotification(title, { body, tag, icon: '/icon-192.png', data: { url } }))
})

async function open(url) {
  const target = new URL(url, self.location.origin)
  if (target.origin === self.location.origin) {
    const [client] = await self.clients.matchAll({ type: 'window' })
    if (client) {
      await client.focus()
      return client.navigate(target.href)
    }
  }
  return self.clients.openWindow(target.href)
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(open(event.notification.data.url))
})
