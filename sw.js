importScripts('js/versao.js');
const CACHE = 'marcenaria-' + VERSAO_APP;
// Ao criar um arquivo novo nas próximas etapas, inclua-o nesta lista.
const ARQUIVOS = [
  './', 'index.html', 'ajuda.html', 'manifest.json', 'css/temas.css', 'css/app.css',
  'js/versao.js', 'js/db.js', 'js/app.js', 'js/config.js', 'js/cadastros.js', 'js/orcamentos.js', 'js/servicos.js', 'js/agenda.js', 'js/despesas.js', 'js/compras.js', 'js/financeiro.js',
  'fonts/figtree.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('marcenaria-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r ||
    fetch(req).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
