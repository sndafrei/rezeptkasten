// Hält die App offline verfügbar und nimmt Inhalte aus dem Android-Menü „Teilen“ an.
const CACHE = 'rezeptkasten-10';
const SHELL = ['./', 'app.js?v=10', 'manifest.webmanifest', 'icons/icon-192.png', 'fonts/figtree.woff2', 'fonts/gabarito-700.woff2', 'fonts/gabarito-800.woff2'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(x => new Request(x, { cache: 'reload' })))).then(() => self.skipWaiting())));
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
  // Programm zuerst frisch aus dem Netz, damit Korrekturen sofort ankommen. Ohne Netz oder nach 2,5 s aus dem Speicher.
  e.respondWith((async () => {
    const seite = e.request.mode === 'navigate', frisch = seite || /\/app\.js$/.test(u.pathname);
    const c = await caches.open(CACHE), key = seite ? './' : e.request, hit = await c.match(key);
    const net = fetch(...(frisch ? [u.href, { cache: 'no-cache' }] : [e.request])).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    if (!hit) return net;
    e.waitUntil(net.catch(() => {}));
    if (!frisch) return hit;
    const r = await Promise.race([net.catch(() => null), new Promise(ok => setTimeout(ok, 2500))]);
    return r?.ok ? r : hit;
  })());
});
