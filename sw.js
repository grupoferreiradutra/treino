// Service worker: deixa o app instalável e abre a tela mesmo com internet fraca.
// Os registros SEMPRE vão direto para a planilha (nunca ficam guardados só no celular).
// Teste e app dividem o endereço: cada um só mexe nas próprias cópias.
const PREFIXO = self.location.pathname.includes('/teste/') ? 'treino-teste-v' : 'treino-v';
const VERSAO = PREFIXO + '2';
const ARQUIVOS = ['./', './index.html', './config.js', './treino.webmanifest', './treino-192.png', './treino-512.png', './treino-apple.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIXO) && k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Telas: tenta a internet primeiro (pega sempre a versão nova); sem internet, usa a cópia guardada.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API do Google: não mexe
  e.respondWith(
    fetch(e.request)
      .then(r => { if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
