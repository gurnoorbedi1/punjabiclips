/* PunjabiClips offline cache + Android "Share to PunjabiClips".
   Keeps the app's own files on the phone so it opens with no internet.
   Your clips and table are NOT here – they live in the phone's private app storage (IndexedDB). */
const CACHE = 'punjabiclips-v3';
const SHARED = 'punjabiclips-shared';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== SHARED).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Files shared from another app (WhatsApp, My Files…): park them, then open the app to pick them up
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      let n = 0;
      try {
        const form = await req.formData();
        const files = form.getAll('files').filter(f => f && typeof f !== 'string');
        const cache = await caches.open(SHARED);
        for (const k of await cache.keys()) await cache.delete(k);
        for (const f of files) {
          await cache.put(new Request(`./shared/${Date.now()}-${n++}`), new Response(f, {
            headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || 'shared') },
          }));
        }
      } catch (err) { /* fall through – the app will say nothing arrived */ }
      return Response.redirect(new URL('./?shared=' + n, self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;

  // App files: serve from the cache straight away (works offline), refresh in the background when online
  e.respondWith(caches.open(CACHE).then(async cache => {
    const key = req.mode === 'navigate' ? './index.html' : req;
    const hit = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(req).then(res => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(fresh); return hit; }
    return (await fresh) || new Response('PunjabiClips is offline and this file is not cached yet.', { status: 503 });
  }));
});
