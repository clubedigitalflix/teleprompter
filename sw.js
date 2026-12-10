// Cache simples para o app abrir mesmo sem internet.
// Troque o número da versão sempre que publicar mudanças.
const CACHE = 'teleprompter-v39';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'mp4fix.js', 'logo.png'];

self.addEventListener('install', e => {
  // cache: 'reload' = baixa do GitHub, nunca da cópia antiga guardada no celular
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Rede primeiro (pega a versão nova), cache se estiver offline.
// Os arquivos do próprio app são sempre conferidos no GitHub (cache: 'no-cache'), assim o app Android
// e o site atualizam juntos, sem esperar a cópia guardada pelo navegador vencer.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const same = new URL(req.url).origin === location.origin;
  // (mesma requisição, só sem usar a cópia guardada — mantém o resto igual, inclusive redirecionamentos)
  const net = same ? fetch(new Request(req, { cache: 'no-cache' })) : fetch(req);
  e.respondWith(
    net.then(r => {
      if (r.ok && same) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
