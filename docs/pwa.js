/* Kişisel Finans · mobil uygulama (PWA) katmanı
   Ana ekrana ekleme, paylaşma, Hakkında bölümü ve claude.ai dışında çalışma ayarları. */
const INFO = Object.assign({ ad: 'Bütçem', yapimci: '', gelistirici: '', sahip: '', yil: new Date().getFullYear(), surum: '', adres: '' }, window.APP_INFO || {});
const IN_CLAUDE = !!(window.claude && window.claude.use);          // claude.ai içinde mi?
const IN_APK = !!window.AndroidApp;                                  // Android uygulaması (APK) içinde mi?
const STANDALONE = () => IN_APK || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;
const UA = navigator.userAgent || '';
const IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IOS_SAFARI = IOS && /Safari/.test(UA) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|Instagram|FBAN|FBAV|Line|WhatsApp/.test(UA);
const ANDROID = /Android/.test(UA);
const isSet = v => v && !/^\[.*\]$/.test(String(v).trim());   // [AD SOYAD] gibi yer tutucular gösterilmez
const copyright = () => `© ${INFO.yil}${isSet(INFO.sahip) ? ' ' + INFO.sahip : isSet(INFO.yapimci) ? ' ' + INFO.yapimci : ' ' + INFO.ad}. Tüm hakları saklıdır.`;
const shareUrl = () => INFO.adres || (IN_CLAUDE || IN_APK ? '' : location.origin + location.pathname.replace(/index\.html$/, ''));
let installEvt = null;

/* ---------- Üst bilgiler ---------- */
(function meta() {
  const set = (n, c) => { let m = document.querySelector(`meta[name="${n}"]`); if (!m) { m = document.createElement('meta'); m.name = n; document.head.appendChild(m); } m.content = c; };
  if (isSet(INFO.yapimci)) set('author', INFO.yapimci);
  set('copyright', copyright());
  set('application-name', INFO.ad);
  set('apple-mobile-web-app-title', INFO.ad);
})();

/* ---------- Service worker ---------- */
if (!IN_CLAUDE && !IN_APK && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
}

/* ---------- Yükleme (Android / masaüstü Chrome, Edge) ---------- */
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; render(); });
addEventListener('appinstalled', () => { installEvt = null; toast('Uygulama ana ekrana eklendi.'); render(); });
const canOfferInstall = () => !IN_CLAUDE && !STANDALONE();

async function installApp() {
  if (installEvt) {
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => null);
    installEvt = null;
    if (r && r.outcome === 'accepted') toast('Uygulama yükleniyor.');
    render(); return;
  }
  installGuide();
}
const step = (n, html) => `<li class="ist"><span class="isn">${n}</span><div>${html}</div></li>`;
const icoShare = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8"/></svg>';
const icoPlus = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const icoDots = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
function installGuide() {
  let body;
  if (IOS && !IOS_SAFARI) body = `<p class="full" style="margin:0">iPhone ve iPad’de ana ekrana ekleme yalnızca <b>Safari</b> ile yapılabilir.</p><ol class="full isl">${step(1, 'Bu bağlantıyı kopyalayın: <button class="btn sm" data-pw="copy">Bağlantıyı kopyala</button>')}${step(2, '<b>Safari</b>’yi açın ve bağlantıyı adres çubuğuna yapıştırın.')}${step(3, 'Aşağıdaki Safari adımlarını izleyin.')}</ol>`;
  else body = '';
  if (IOS) body += `<ol class="full isl">${step(IOS_SAFARI ? 1 : 4, `Ekranın altındaki (iPad’de üstteki) <b>Paylaş</b> düğmesine dokunun <span class="ico">${icoShare}</span>`)}${step(IOS_SAFARI ? 2 : 5, `Listeyi aşağı kaydırıp <b>Ana Ekrana Ekle</b>’ye dokunun <span class="ico">${icoPlus}</span>`)}${step(IOS_SAFARI ? 3 : 6, `Sağ üstteki <b>Ekle</b>’ye dokunun. “${esc(INFO.ad)}” simgesi ana ekranınızda görünür.`)}</ol>`;
  else if (ANDROID) body = `<ol class="full isl">${step(1, `Chrome’da sağ üstteki <b>menü</b> düğmesine dokunun <span class="ico">${icoDots}</span>`)}${step(2, '<b>Ana ekrana ekle</b> veya <b>Uygulamayı yükle</b>’yi seçin.')}${step(3, '<b>Yükle</b>’ye dokunun. Uygulama ana ekranda ve uygulama listesinde görünür.')}</ol><p class="full note" style="margin:0">Samsung Internet’te: menü › <b>Sayfayı ekle</b> › <b>Ana ekran</b>.</p>`;
  else body = `<ol class="full isl">${step(1, 'Chrome veya Edge’de adres çubuğunun sağındaki <b>Yükle</b> simgesine tıklayın.')}${step(2, 'Görünmüyorsa tarayıcı menüsünden <b>Uygulamayı yükle</b>’yi seçin.')}</ol><p class="full note" style="margin:0">Telefonunuzda kullanmak için bağlantıyı telefona gönderip orada açın.</p>`;
  dlg.innerHTML = `<div class="mh"><h3>Ana ekrana ekle</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div>
    <div class="mb"><div class="full row" style="gap:14px"><img src="icons/icon-192.png" alt="" width="56" height="56" style="border-radius:14px"><div class="fill"><b>${esc(INFO.ad)}</b><div class="s mut">Ana ekrandan tek dokunuşla, tarayıcı çubukları olmadan açılır; internet yokken de çalışır.</div></div></div>${body}
    <p class="full note" style="margin:0">Kayıtlarınız bu cihazda saklanır. Ana ekrandaki uygulama ile tarayıcıda açtığınız sayfa aynı kayıtları kullanır.</p></div>
    <div class="mf"><button class="btn pri" data-x>Tamam</button></div>`;
  dlg.onclick = e => { if (e.target.closest('[data-x]')) dlg.close(); else if (e.target.closest('[data-pw=copy]')) copyText(shareUrl(), 'Bağlantı'); };
  dlg.showModal();
}

/* ---------- Paylaş ---------- */
async function shareApp() {
  const url = shareUrl(), text = INFO.ad + ': gelir, gider, bütçe ve ödeme takibi için ücretsiz uygulama.';
  if (!url) return toast('Paylaşım bağlantısı henüz tanımlı değil (uygulama-bilgisi.js › adres).');
  if (IN_APK) { window.AndroidApp.share(INFO.ad, text + ' ' + url); return; }
  if (navigator.share) {
    try { await navigator.share({ title: INFO.ad, text, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const u = encodeURIComponent(url), t = encodeURIComponent(text);
  dlg.innerHTML = `<div class="mh"><h3>Uygulamayı paylaş</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div>
    <div class="mb"><div class="fl full"><label for="shu">Bağlantı</label><div class="row"><input id="shu" readonly value="${esc(url)}" class="fill"><button class="btn pri" data-pw="copy">Kopyala</button></div></div>
    <div class="full shg"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${t}%20${u}">WhatsApp</a><a class="btn" target="_blank" rel="noopener" href="https://t.me/share/url?url=${u}&text=${t}">Telegram</a><a class="btn" href="mailto:?subject=${encodeURIComponent(INFO.ad)}&body=${t}%20${u}">E-posta</a><a class="btn" href="sms:?&body=${t}%20${u}">SMS</a></div>
    <p class="full note" style="margin:0">Instagram’da paylaşmak için bağlantıyı kopyalayıp hikâyenize (bağlantı çıkartması) veya mesajınıza yapıştırın. Paylaşılan yalnızca uygulamanın adresidir; kayıtlarınız paylaşılmaz.</p></div>`;
  dlg.onclick = e => { if (e.target.closest('[data-x]')) dlg.close(); else if (e.target.closest('[data-pw=copy]')) { const i = $('#shu'); i.select(); copyText(url, 'Bağlantı'); } };
  dlg.showModal();
}

/* ---------- Hakkında ---------- */
function aboutHtml() {
  return `<div class="row" style="gap:14px;margin-bottom:8px"><img src="icons/icon-192.png" alt="" width="52" height="52" style="border-radius:13px"><div class="fill"><b>${esc(INFO.ad)}</b>${INFO.surum ? `<div class="s mut">Sürüm ${esc(INFO.surum)}</div>` : ''}</div></div>
    ${isSet(INFO.yapimci) ? kv('Yapımcı', esc(INFO.yapimci)) : ''}${isSet(INFO.gelistirici) ? kv('Geliştirici', esc(INFO.gelistirici)) : ''}${isSet(INFO.sahip) ? kv('Uygulama sahibi', esc(INFO.sahip)) : ''}
    <p class="note">${esc(copyright())}</p>
    <div class="row">${shareUrl() ? '<button class="btn sm" data-act="share">Paylaş</button>' : ''}${canOfferInstall() ? '<button class="btn sm" data-act="install">Ana ekrana ekle</button>' : ''}</div>`;
}

/* ---------- Gezinmeye ekler ---------- */
const _navP = nav;
nav = function () {
  _navP();
  const side = $('#side');
  if (side) side.insertAdjacentHTML('beforeend', `<div class="sfoot">${!IN_CLAUDE && !STANDALONE() ? '<button class="btn sm" data-act="install">Ana ekrana ekle</button>' : ''}${shareUrl() ? '<button class="btn sm" data-act="share">Paylaş</button>' : ''}<a href="#hakkinda">Hakkında</a><span>${esc(copyright())}</span></div>`);
};
MORE.push(['hakkinda', 'Hakkında']);
const _menu = ACT.menu;
ACT.menu = () => {
  _menu();
  const extra = `<div class="menu-grid" style="padding-top:0">${shareUrl() ? '<a href="#" data-act="share">Paylaş</a>' : ''}${!IN_CLAUDE && !STANDALONE() ? '<a href="#" data-act="install">Ana ekrana ekle</a>' : ''}</div><p class="note" style="padding:0 18px 14px;margin:0">${esc(copyright())}</p>`;
  dlg.insertAdjacentHTML('beforeend', extra);
};
P.hakkinda = {
  t: 'Hakkında',
  html: () => `<div class="grid">${card('Uygulama', aboutHtml(), 'c6')}${card('Veriler ve gizlilik', `<p style="margin-top:0">${IN_CLAUDE ? 'Bu sürüm claude.ai içinde çalışır; kayıtlar claude.ai hesabınıza bağlı özel alanda saklanır.' : 'Kayıtlarınız yalnızca bu cihazdaki tarayıcı deposunda saklanır; hiçbir sunucuya gönderilmez ve cihazlar arasında eşitlenmez.'}</p><p class="note">Banka şifresi, kart numarası, kart PIN’i ve internet bankacılığı bilgileri hiçbir alanda istenmez ve saklanmaz. Başka bir cihaza geçmek için Ayarlar › Yedek indir ile aldığınız JSON dosyasını yeni cihazda Ayarlar › Yedekten geri yükle ile açın.</p>`, 'c6')}</div>`,
};
Object.assign(ACT, { share: () => { if (dlg.open) dlg.close(); shareApp(); }, install: () => { if (dlg.open) dlg.close(); installApp(); } });

/* ---------- Genel Bakış: yükleme önerisi ---------- */
const _genel = P.genel.html;
P.genel.html = () => {
  const h = _genel();
  if (IN_CLAUDE || STANDALONE() || lsGet('kf_pwa_gizle')) return h;
  return `<div class="pwab"><img src="icons/icon-192.png" alt="" width="40" height="40"><span class="fill"><b>Telefonunuza uygulama olarak ekleyin.</b> Ana ekrandan tek dokunuşla açılır, internet olmadan da çalışır.</span><button class="btn sm pri" data-act="install">Ana ekrana ekle</button><button class="btn sm ghost" data-act="pwaHide" aria-label="Gizle">✕</button></div>` + h;
};
ACT.pwaHide = () => { lsSet('kf_pwa_gizle', 1); render(); };

/* ---------- claude.ai dışında: Claude’a bağlı özellikler ---------- */
if (!IN_CLAUDE) {
  document.documentElement.classList.add('noai');
  for (let i = MORE.length - 1; i >= 0; i--) if (MORE[i][0] === 'asistan') MORE.splice(i, 1);
  const off = () => toast('Bu özellik yalnızca claude.ai sürümünde çalışır. Bilgileri elle girebilirsiniz.');
  for (const k of ['slipRead', 'pricesAI', 'ratesAI', 'taxAI', 'ask']) if (ACT[k]) ACT[k] = off;
  P.asistan && (P.asistan.html = () => card('Asistan', '<p>Asistan, Claude ile çalıştığı için yalnızca claude.ai sürümünde kullanılabilir. Raporlar bölümündeki tablo ve grafikler aynı sorulara yanıt verir.</p><a class="btn" href="#raporlar">Raporlara git</a>', 'c12'));
  // Belge ekleri: claude.ai dışında bu cihazın IndexedDB deposunda saklanır
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('kf_belgeler', 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const idbDo = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('b', mode), q = fn(tx.objectStore('b')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); };
  uploadDoc = async file => {
    if (file.size > 10 * 1024 * 1024) { toast('Belge en fazla 10 MB olabilir.'); return null; }
    try { const id = 'yerel_' + F.uid('b'); await idbDo('readwrite', st => st.put(file, id)); return { id, name: file.name.slice(0, 120), type: file.type }; }
    catch { toast('Belge bu cihaza kaydedilemedi.'); return null; }
  };
  document.addEventListener('click', async e => {
    const a = e.target.closest('a[href^="/_blob/yerel_"]'); if (!a) return; e.preventDefault();
    const id = decodeURIComponent(a.getAttribute('href').slice(7));
    const f = await idbDo('readonly', st => st.get(id)).catch(() => null);
    if (!f) return toast('Belge bu cihazda bulunamadı (başka bir cihazda eklenmiş olabilir).');
    const u = URL.createObjectURL(f);
    if (IN_APK || /^image\//.test(f.type)) {
      if (/^image\//.test(f.type)) { const d = document.createElement('dialog'); d.className = 'imgv'; d.innerHTML = `<div class="mh"><h3>${esc(a.textContent)}</h3><button class="btn ghost sm" aria-label="Kapat">✕</button></div><img src="${u}" alt="">`; document.body.appendChild(d); d.querySelector('button').onclick = () => d.close(); d.onclose = () => { d.remove(); URL.revokeObjectURL(u); }; d.showModal(); return; }
      download(a.textContent || 'belge', f, f.type); return;
    }
    window.open(u, '_blank') || (location.href = u); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }, true);
  // Yerel depolama bilgisini açık ve sakin bir dille ver
  paintBanner = function () { const b = $('#banner'); if (!b) return; const msg = Store.err || ''; b.hidden = !msg; b.textContent = msg; };
}

/* ---------- Android uygulaması ---------- */
if (IN_APK) {
  document.documentElement.classList.add('apk');
  copyText = async (text, what) => { if (window.AndroidApp.copy(text)) toast(what + ' panoya kopyalandı.'); else toast('Kopyalanamadı.'); };
  // Geri tuşu: önce açık pencereyi kapat
  window.appBack = () => { for (const d of document.querySelectorAll('dialog[open]')) { d.close(); return true; } return false; };
}

/* ---------- Kısayollar (#yeni-gider) ve başlangıç ---------- */
function shortcut() { if (location.hash === '#yeni-gider') { history.replaceState(null, '', '#islemler'); render(); setTimeout(() => accs().length && txForm('gider'), 50); } }
addEventListener('hashchange', shortcut);
shortcut();
render();
(function splash() { const sp = document.getElementById('splash'); if (!sp) return; const t0 = performance.now(), go = () => { sp.classList.add('out'); setTimeout(() => sp.remove(), 400); }; setTimeout(go, Math.max(0, 700 - t0)); })();
