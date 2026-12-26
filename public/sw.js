// The folder the site is served from: /MindSpace/ on GitHub Pages, / on its own domain.
const root = new URL('./', self.location.href).pathname
const prefix = 'mindspace-static-'
const version = prefix + 'v1'

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== version).map(k => caches.delete(k)))
    // Claim the initial visit for caching. Updates wait for old clients to
    // close, and never navigate or ask an open page to reload.
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.pathname.startsWith(root) || request.headers.has('range')) return
  const path = url.pathname.slice(root.length)
  const html = request.mode === 'navigate' || /\.html$/i.test(path)
  if (!html && !/^(assets|reef|paper|life|audio|textures)\//.test(path) &&
      !/\.(webp|png|jpe?g|avif|bin|woff2|ktx2|m4a|mp3)$/i.test(path)) return

  // Keep storage writes off the response path, including on quota failure.
  const work = (async () => {
    const cache = await caches.open(version).catch(() => null)
    const read = () => cache?.match(request).catch(() => undefined)
    if (!html) {
      const hit = await read()
      // Hashed build files never change. Other files keep their names when
      // they are updated, so they are refreshed quietly for the next visit.
      if (hit) return {
        response: hit,
        write: path.startsWith('assets/') ? undefined : fetch(request).then(fresh =>
          fresh.status === 200 && !fresh.redirected ? cache?.put(request, fresh) : undefined).catch(() => {}),
      }
    }
    try {
      const response = await fetch(request)
      const write = response.status === 200 && !response.redirected &&
        (html || !response.headers.get('content-type')?.includes('text/html'))
        ? cache?.put(request, response.clone()).catch(() => {}) : undefined
      return { response, write }
    } catch (error) {
      const hit = html && await read()
      if (hit) return { response: hit }
      throw error
    }
  })()
  event.respondWith(work.then(result => result.response))
  event.waitUntil(work.then(result => result.write, () => {}))
})
