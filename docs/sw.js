/* Bütçem service worker: uygulama dosyalarını önbelleğe alır, çevrimdışı açılmayı sağlar.
   Kullanıcı verileri burada tutulmaz; veriler tarayıcının yerel deposundadır. */
const SURUM = 'kf-v1.3.0';
const KABUK = ['./', './index.html', './core.js', './app.js', './moduller.js', './premium.js', './merkez.js', './ekstre.js', './belgeler.js', './yatirim2.js', './pwa.js', './uygulama-bilgisi.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-48.png', './icons/favicon-32.png', './icons/icon-maskable-192.png', './icons/icon-maskable-512.png'];
const DIS = ['https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SURUM).then(async c => { await c.addAll(KABUK); await Promise.all(DIS.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {}))); }));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SURUM).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const ayni = u.origin === location.origin, cdn = /cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host);
  if (!ayni && !cdn) return;
  if (r.mode === 'navigate') { // sayfa: önce ağ, yoksa önbellek
    e.respondWith(fetch(r).then(res => { const k = res.clone(); caches.open(SURUM).then(c => c.put('./index.html', k)); return res; }).catch(() => caches.match('./index.html')));
    return;
  }
  // diğer dosyalar: önbellekten hızlı aç, arkada güncelle
  e.respondWith(caches.match(r).then(hit => {
    const net = fetch(r).then(res => { if (res && (res.ok || res.type === 'opaque')) { const k = res.clone(); caches.open(SURUM).then(c => c.put(r, k)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
