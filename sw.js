// Hält die App offline verfügbar und nimmt Inhalte aus dem Android-Menü „Teilen“ an.
const CACHE = 'rezeptkasten-1';
const SHELL = ['./', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'fonts/figtree.woff2', 'fonts/gabarito-700.woff2', 'fonts/gabarito-800.woff2'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));

function store(value) {
  return new Promise((ok, no) => {
    const q = indexedDB.open('rezeptkasten', 1);
    q.onupgradeneeded = () => { for (const s of ['rezepte', 'bilder', 'post']) q.result.createObjectStore(s, { keyPath: 'id' }); };
    q.onerror = () => no(q.error);
    q.onsuccess = () => { const t = q.result.transaction('post', 'readwrite'); t.objectStore('post').put(value); t.oncomplete = () => { q.result.close(); ok(); }; t.onerror = () => no(t.error); };
  });
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  if (e.request.method === 'POST' && u.pathname.endsWith('/teilen')) {
    e.respondWith((async () => {
      const f = await e.request.formData();
      const text = ['titel', 'text', 'url'].map(k => String(f.get(k) || '')).filter((x, i, a) => x && a.indexOf(x) === i).join('\n');
      await store({ id: 'neu', text, files: f.getAll('dateien').filter(x => x && x.size) });
      return Response.redirect('./#geteilt', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  // Aus dem Zwischenspeicher antworten, im Hintergrund erneuern
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = e.request.mode === 'navigate' ? './' : e.request, hit = await c.match(key);
    const net = fetch(e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  })());
});
