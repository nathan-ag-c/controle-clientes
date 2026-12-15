/* Service worker: deixa o app abrir rápido/offline (só a "casca"; os dados vêm sempre do Google). */
const V = 'mc-v9';
const SHELL = ['./', 'index.html', 'styles.css', 'config.js', 'core.js', 'seed.js', 'store-demo.js', 'auth.js', 'acessos.js', 'planilhas.js', 'store-sheets.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // rede primeiro (pega versão nova), cache como reserva offline
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
