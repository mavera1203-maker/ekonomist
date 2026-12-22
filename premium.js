/* Kişisel Finans · Premium geliştirme (Aralık 2026)
   Yeni gezinme, Genel Bakış, İşlemler, CSV içe/dışa aktarma, Bütçeler, Takvim, Alacaklar,
   güvenlik (PIN kilidi, hassas veri uyarısı, tam sıfırlama) ve ek raporlar. */
const PX = { pageSize: 50 };

/* ===================== Ortak ===================== */
const _fmtDate = F.fmtDate;
F.fmtDate = d => { const s = _fmtDate(d); return S.set && S.set.dateFmt === 'slash' ? s.replace(/\./g, '/') : s; };
const _catName = F.catName, _cats = F.cats;
F.catName = (state, id) => { const r = (state.set || {}).catRename || {}; return r[id] || _catName(state, id); };
F.cats = (state, type) => { const r = (state.set || {}).catRename || {}; return _cats(state, type).map(c => r[c.id] ? { ...c, name: r[c.id] } : c); };
const appName = () => (S.set.appName || '').trim() || (window.APP_INFO && window.APP_INFO.ad) || 'Bütçem';
const hasSample = () => S.acc.some(a => a.sample && !a.del) || S.tx.some(t => t.sample && !t.del);
const pctOrDash = (cur, prev, inverse) => prev ? delta(cur, prev, inverse) : '<span class="mut">karşılaştırma için önceki dönem verisi yok</span>';
const trLow = s => String(s || '').toLocaleLowerCase('tr-TR');

/* Hassas veri uyarısı: her oturumda ilk dışa aktarmada sorulur */
const _download = download;
download = async (name, text, mime) => {
  if (!PX.warned) {
    const ok = await confirmBox('Dosya hassas bilgiler içerir', 'Bu dosyada gelir, gider, hesap ve borç bilgileriniz yer alır. Güvenli bir yerde saklayın; e-posta veya mesajla paylaşmadan önce düşünün. Uygulama banka şifresi, kart numarası veya PIN saklamaz.', 'Anladım, indir');
    if (!ok) return true;
    PX.warned = 1;
  }
  return _download(name, text, mime);
};

/* Son senkronizasyon zamanı */
const _flush = flush;
flush = async path => { await _flush(path); if (Store.mode === 'bulut' && !Store.pending.has(path)) { Store.lastSync = Date.now(); lsSet('kf_sync', Store.lastSync); } };
const syncText = () => {
  if (Store.mode !== 'bulut') return Store.mode === 'yerel' ? 'Bulut eşitleme yok: veriler yalnızca bu tarayıcıda.' : 'Bağlanıyor…';
  const t = Store.lastSync || lsGet('kf_sync');
  return (Store.pending.size ? Store.pending.size + ' değişiklik gönderilmeyi bekliyor. ' : 'Bütün değişiklikler kaydedildi. ') + (t ? 'Son eşitleme: ' + new Date(t).toLocaleString('tr-TR') + '.' : '');
};

/* ===================== Tema ve gezinme ===================== */
applyTheme = function () {
  const th = S.set.theme || 'acik';
  document.documentElement.style.colorScheme = th === 'koyu' ? 'dark' : th === 'sistem' ? '' : 'light';
};
NAV.length = 0;
NAV.push(['genel', 'Genel Bakış'], ['islemler', 'İşlemler'], ['butce', 'Bütçeler'], ['takvim', 'Takvim'], ['hesaplar', 'Hesaplar'], ['raporlar', 'Raporlar'], ['yatirimlar', 'Yatırım'], ['ayarlar', 'Ayarlar']);
const MORE = [['borclar', 'Borçlar ve Alacaklar'], ['hedefler', 'Birikim Hedefleri'], ['odemeler', 'Ödemeler ve Nakit Akışı'], ['maas', 'Maaş ve Bordro'], ['gelirler', 'Gelir Analizi'], ['giderler', 'Gider Analizi'], ['asistan', 'Asistan']];
const NICON = {
  genel: 'M3 12l9-8 9 8M5 10v10h14V10', islemler: 'M4 6h16M4 12h16M4 18h10', butce: 'M12 3v9l7 4M21 12a9 9 0 1 1-9-9',
  takvim: 'M7 3v4M17 3v4M4 8h16v12H4z', hesaplar: 'M3 7h18v12H3zM3 11h18', raporlar: 'M5 20V10M12 20V4M19 20v-7',
  yatirimlar: 'M3 17l6-6 4 4 8-8M15 7h6v6', ayarlar: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 12h2M18 12h2M12 4v2M12 18v2', more: 'M5 12h.01M12 12h.01M19 12h.01',
};
nav = function () {
  const n = reminders().filter(r => r.level !== 'yaklasan').length, r = UI.route;
  const link = ([k, l]) => `<a href="#${k}" class="${r === k ? 'on' : ''}"${r === k ? ' aria-current="page"' : ''}>${svg(NICON[k] || NICON.more)}<span>${l}</span>${k === 'takvim' && n ? `<b>${n}</b>` : ''}</a>`;
  const moreOpen = MORE.some(([k]) => k === r);
  $('#side').innerHTML = `<div class="brand"><img src="icons/icon-192.png" alt="" width="28" height="28">${esc(appName())}</div>` + NAV.map(link).join('') +
    `<details class="more"${moreOpen ? ' open' : ''}><summary>${svg(NICON.more)}<span>Daha fazla</span></summary>${MORE.map(([k, l]) => `<a href="#${k}" class="${r === k ? 'on' : ''}">${l}</a>`).join('')}</details>`;
  const b = (k, l) => `<a href="#${k}" class="${r === k ? 'on' : ''}">${svg(NICON[k])}${l}</a>`;
  $('#bot').innerHTML = b('genel', 'Genel') + b('islemler', 'İşlemler') + `<button class="plus" data-act="quick" aria-label="Hızlı işlem ekle"><span>+</span></button>` + b('takvim', 'Takvim' + (n ? ` (${n})` : '')) + `<button data-act="menu" class="${NAV.concat(MORE).slice(3).some(([k]) => k === r) && r !== 'takvim' ? 'on' : ''}">${svg(NICON.more)}Daha fazla</button>`;
};
ACT.menu = () => {
  const g = (t, a) => `<h4 class="mgh">${t}</h4><div class="menu-grid">${a.map(([k, l]) => `<a href="#${k}" class="${UI.route === k ? 'on' : ''}">${l}</a>`).join('')}</div>`;
  dlg.innerHTML = `<div class="mh"><h3>Menü</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div>${g('Ana bölümler', NAV)}${g('Daha fazla', MORE)}`;
  dlg.onclick = e => { if (e.target.closest('[data-x]') || e.target.closest('a')) dlg.close(); };
  dlg.showModal();
};
quickMenu = function () {
  dlg.innerHTML = `<div class="mh"><h3>Hızlı işlem</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="menu-grid">${[['gelir', 'Gelir ekle'], ['gider', 'Gider ekle'], ['transfer', 'Transfer yap'], ['odeme', 'Ödeme planla'], ['yatirim', 'Yatırım işlemi'], ['borc', 'Borç ekle'], ['alacak', 'Alacak ekle']].map(([k, l]) => `<a href="#" data-act="q" data-k="${k}" class="q-${k}">${l}</a>`).join('')}</div>`;
  dlg.onclick = e => { if (e.target.closest('[data-x]')) dlg.close(); };
  dlg.showModal();
};
ACT.quick = () => quickMenu();
dlg.addEventListener('close', () => { dlg.dataset.kind = ''; dlg.onchange = null; });
const _quick = quick;
quick = k => { if (k === 'alacak') { if (dlg.open) dlg.close(); return recvForm(); } _quick(k); };

/* ===================== Kilit (PIN) ===================== */
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
const locked = () => !!S.set.pinHash && !PX.unlocked;
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (S.set.pinHash && hiddenAt && Date.now() - hiddenAt > 5 * 60000) { PX.unlocked = false; render(); }
});
function lockScreen() {
  return `<div class="lock"><div class="card"><h2>${esc(appName())} kilitli</h2><p class="mut">Devam etmek için uygulama PIN’inizi girin.</p><form id="lockf"><input id="lockp" type="password" inputmode="numeric" autocomplete="off" maxlength="8" aria-label="PIN" placeholder="••••"><button class="btn pri">Aç</button></form><p class="err" id="locke"></p><p class="note">Bu bir ekran kilididir; verileri şifrelemez. PIN’i unutursanız kilidi kaldırmak için yedekten başka bir hesapta geri yükleme gerekir.</p></div></div>`;
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'lockf') return; e.preventDefault();
  const v = $('#lockp').value.trim();
  if (await sha((S.set.pinSalt || '') + v) === S.set.pinHash) { PX.unlocked = true; PX.fails = 0; render(); }
  else { PX.fails = (PX.fails || 0) + 1; $('#locke').textContent = 'PIN hatalı.' + (PX.fails >= 5 ? ' Lütfen biraz bekleyip tekrar deneyin.' : ''); $('#lockp').value = ''; if (PX.fails >= 5) { e.target.querySelector('button').disabled = true; setTimeout(() => { const b = $('#lockf button'); if (b) b.disabled = false; }, 30000); } }
});
function pinForm(change) {
  openForm({
    title: change ? 'PIN’i değiştir veya kaldır' : 'Uygulama kilidi (PIN)', data: {},
    fields: [
      change ? { id: 'old', l: 'Mevcut PIN', t: 'text', req: 1 } : { t: 'info', key: 'i', html: 'Uygulama açılışta ve 5 dakikadan uzun arka planda kaldıktan sonra PIN ister. Bu bir ekran kilididir, verileri şifrelemez. Banka veya kart PIN’inizi kullanmayın.' },
      { id: 'pin', l: change ? 'Yeni PIN (kaldırmak için boş bırakın)' : 'Yeni PIN (4-8 rakam)', t: 'text', req: !change },
      { id: 'pin2', l: 'Yeni PIN tekrar', t: 'text' },
    ],
    check: v => v.pin && !/^\d{4,8}$/.test(v.pin) ? 'PIN 4-8 rakamdan oluşmalı.' : v.pin !== (v.pin2 || '') ? 'PIN’ler aynı değil.' : '',
    onSave: async v => {
      if (change && await sha((S.set.pinSalt || '') + v.old) !== S.set.pinHash) return 'Mevcut PIN hatalı.';
      if (!v.pin) { setS({ pinHash: '', pinSalt: '' }); toast('Uygulama kilidi kaldırıldı.'); return; }
      const salt = F.uid('s'); setS({ pinSalt: salt, pinHash: await sha(salt + v.pin) }); PX.unlocked = true; toast('PIN kaydedildi.');
    },
  });
}

/* ===================== render ===================== */
const _render = render;
render = function () {
  if (locked()) {
    applyTheme();
    $('#side').innerHTML = `<div class="brand"><i></i>${esc(appName())}</div>`; $('#bot').innerHTML = '';
    $('#main').innerHTML = lockScreen(); $('#fab') && ($('#fab').hidden = true);
    setTimeout(() => { const i = $('#lockp'); if (i) i.focus(); }, 30); return;
  }
  $('#fab') && ($('#fab').hidden = false);
  if (location.hash.slice(1) === 'butce' || location.hash.slice(1) === 'odemeler') { /* eski adresler çalışmaya devam eder */ }
  _render();
  document.title = (P[UI.route] || P.genel).t + ' · ' + appName();
  if (hasSample() && !PX.hideSample) {
    const b = document.createElement('div'); b.className = 'sampleb';
    b.innerHTML = `<span><b>Örnek veriler gösteriliyor.</b> Bu kayıtlar uygulamayı denemek içindir, gerçek bilgileriniz değildir.</span><button class="btn sm" data-act="unsample">Örnek verileri sil</button><button class="btn sm ghost" data-act="hideSample" aria-label="Uyarıyı gizle">✕</button>`;
    $('#main').prepend(b);
  }
};
ACT.hideSample = () => { PX.hideSample = 1; render(); };

/* ===================== Genel Bakış ===================== */
UI.dp = UI.dp || 'buay'; UI.dm = UI.dm || 6;
const DPER = { buay: 'Bu ay', gecenay: 'Geçen ay', ay3: 'Son 3 ay', buyil: 'Bu yıl', ozel: 'Özel' };
function dashPeriod() {
  const t = T(), cm = F.ym(t);
  let from, to;
  switch (UI.dp) {
    case 'gecenay': from = F.ymAdd(cm, -1) + '-01'; to = F.ymEnd(F.ymAdd(cm, -1)); break;
    case 'ay3': from = F.ymAdd(cm, -2) + '-01'; to = F.ymEnd(cm); break;
    case 'buyil': from = t.slice(0, 4) + '-01-01'; to = t.slice(0, 4) + '-12-31'; break;
    case 'ozel': from = UI.dfrom || cm + '-01'; to = UI.dto || t; if (to < from) [from, to] = [to, from]; break;
    default: from = cm + '-01'; to = F.ymEnd(cm);
  }
  // Önceki dönem: aynı uzunlukta hemen önceki aralık (aylık dönemlerde önceki ay(lar))
  let pfrom, pto;
  if (UI.dp === 'buyil') { const y = +t.slice(0, 4) - 1; pfrom = y + '-01-01'; pto = y + '-12-31'; }
  else if (UI.dp !== 'ozel') { const n = UI.dp === 'ay3' ? 3 : 1; pfrom = F.ymAdd(F.ym(from), -n) + '-01'; pto = F.ymEnd(F.ymAdd(F.ym(from), -1)); }
  else { const n = F.diffDays(from, to) + 1; pto = F.addDays(from, -1); pfrom = F.addDays(from, -n); }
  return { from, to, pfrom, pto };
}
const DASH2 = [['kpi', 'Bakiye ve dönem özeti'], ['hizli', 'Hızlı işlemler'], ['gg', 'Aylık gelir ve gider'], ['nakit', 'Net nakit akışı'], ['dag', 'Kategori dağılımı'], ['son', 'Son işlemler'], ['yak', 'Yaklaşan ödemeler'], ['but', 'Bütçe özeti'], ['hed', 'Hedefler'], ['uyari', 'Uyarılar'], ['kk', 'Kredi kartları'], ['yat', 'Yatırım portföyü'], ['maas', 'Son bordro'], ['nv', 'Net varlık grafiği']];
const DASH2_DEF = ['kpi', 'hizli', 'gg', 'nakit', 'dag', 'son', 'yak', 'but', 'hed', 'uyari'];
const dash2 = () => { const s = S.set.dash2; return Array.isArray(s) ? s.filter(id => DASH2.some(d => d[0] === id)) : DASH2_DEF; };
function dashMonths() { const cm = F.ym(T()), out = []; for (let i = UI.dm - 1; i >= 0; i--) out.push(F.ymAdd(cm, -i)); return out; }
P.genel = {
  t: 'Genel Bakış',
  top: () => `<div class="seg" role="group" aria-label="Dönem">${Object.entries(DPER).map(([k, l]) => `<button data-act="dp" data-k="${k}" class="${UI.dp === k ? 'on' : ''}">${l}</button>`).join('')}</div>${UI.dp === 'ozel' ? `<input type="date" id="dfrom" value="${esc(dashPeriod().from)}" aria-label="Başlangıç" class="din"><input type="date" id="dto" value="${esc(dashPeriod().to)}" aria-label="Bitiş" class="din">` : ''}`,
  html() {
    if (!live('acc').length) return welcome();
    const t = T(), { from, to, pfrom, pto } = dashPeriod(), s = F.summary(S, t);
    const fl = F.flows(S, from, to), pf = F.flows(S, pfrom, pto), hasPrev = live('tx').some(x => x.date <= pto && x.date >= pfrom);
    const on = dash2(), B = {};
    B.kpi = () => `<section class="hero c12"><div class="hb"><div class="lbl">Toplam bakiye</div><div class="hval ${sgn(s.total)}">${M(s.total)}</div><div class="s">Tüm hesapların toplamı (kredi kartı borcu düşülmüş). Net varlık: <b>${M(s.net)}</b>${s.inv ? ' · yatırımlar ' + M(s.inv) : ''}${s.recv ? ' · alacaklar ' + M(s.recv) : ''}</div>${s.missing.length ? `<div class="s wrn">Kur girilmemiş: ${esc(s.missing.join(', '))}</div>` : ''}</div>
      <div class="hk"><div><div class="lbl">Gelir · ${esc(DPER[UI.dp])}</div><div class="mid pos">${M(fl.inc)}</div><div class="s">${hasPrev ? delta(fl.inc, pf.inc) : ''}</div></div><div><div class="lbl">Gider</div><div class="mid neg">${M(fl.exp)}</div><div class="s">${hasPrev ? delta(fl.exp, pf.exp, 1) : ''}</div></div><div><div class="lbl">Net</div><div class="mid ${sgn(fl.net)}">${F.fmt(fl.net, 'TRY', { sign: 1 })}</div><div class="s">${hasPrev ? delta(fl.net, pf.net) : ''}</div></div></div>
      <div class="s mut" style="grid-column:1/-1">${F.fmtDate(from)} – ${F.fmtDate(to)}${hasPrev ? ' · değişim, önceki döneme (' + F.fmtDate(pfrom) + ' – ' + F.fmtDate(pto) + ') göre' : ' · önceki dönemde kayıt olmadığı için değişim gösterilmiyor'}</div></section>`;
    B.hizli = () => `<div class="qa c12"><button class="btn qi" data-act="newTx" data-k="gelir">+ Gelir Ekle</button><button class="btn qe" data-act="newTx" data-k="gider">− Gider Ekle</button><button class="btn" data-act="newTx" data-k="transfer">⇄ Transfer Yap</button></div>`;
    const months = dashMonths(), mon = months.map(m => F.flows(S, m + '-01', F.ymEnd(m))), any = mon.some(x => x.inc || x.exp);
    const mseg = `<span class="seg">${[6, 12].map(n => `<button data-act="dm" data-k="${n}" class="${UI.dm === n ? 'on' : ''}">${n} ay</button>`).join('')}</span>`;
    B.gg = () => card('Aylık gelir ve gider', any ? '<div class="chart"><canvas id="dGG"></canvas></div>' : '<p class="empty">Bu aralıkta gelir veya gider kaydı yok.</p>', 'c8', mseg);
    B.nakit = () => card('Net nakit akışı', any ? '<div class="chart"><canvas id="dNet"></canvas></div><p class="note">Her ay gelir − gider. Transferler ve yatırım alımları dahil değildir.</p>' : '<p class="empty">Grafik için kayıt yok.</p>', 'c4');
    const cats = Object.entries(fl.byCat).sort((a, b) => b[1].total - a[1].total);
    B.dag = () => card('Kategori dağılımı · ' + DPER[UI.dp], cats.length ? `<div class="chart s"><canvas id="dCat"></canvas></div><div class="list">${cats.slice(0, 6).map(([c, o]) => `<a class="it click" href="#islemler" data-act="goTxCat" data-id="${esc(c)}"><span class="dot" style="background:${catColor(c)}"></span><span class="fill">${esc(catName(c))}</span><span class="s">${pctTxt(F.pct(o.total, fl.exp))}</span><b class="a">${M(o.total)}</b></a>`).join('')}</div><p class="note">Bir kategoriye dokunarak o kategorideki işlemleri görün.</p>` : '<p class="empty">Bu dönemde gider kaydı yok.</p>', 'c6');
    const recent = live('tx').slice().sort(txCmp).slice(0, 5);
    B.son = () => card('Son işlemler', recent.length ? txList(recent) : '<p class="empty">Henüz işlem yok. “Gelir Ekle” veya “Gider Ekle” ile başlayın.</p>', 'c6', '<a href="#islemler">Tümünü Gör</a>');
    const up = allPays().filter(p => p.due && p.due <= F.addDays(t, 30)).sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 5);
    B.yak = () => card('Yaklaşan ödemeler', up.length ? payList(up) : '<p class="empty">30 gün içinde planlanmış ödeme yok.</p>', 'c6', '<a href="#takvim">Takvim</a>');
    const bs = F.budget2(S, F.ym(t));
    B.but = () => card('Bütçe özeti · ' + F.ymLabel(F.ym(t)), bs.length ? bs.slice(0, 5).map(budRow2).join('') : '<p class="empty">Bütçe tanımlı değil. <a href="#butce">Bütçe oluşturun</a>.</p>', 'c6', '<a href="#butce">Bütçeler</a>');
    const gs = live('goal');
    B.hed = () => card('Hedefler', gs.length ? gs.slice(0, 4).map(g => { const e = F.goalEta(g, t); return `<div class="it" style="display:block"><div class="row"><span class="t fill">${esc(g.name)}</span><span class="s">${M(e.saved)} / ${M(g.target)}</span></div>${bar(e.pct, 'v')}<div class="s">${pctTxt(e.pct)}${g.date ? ' · hedef ' + F.fmtDate(g.date) : ''}</div></div>`; }).join('') : '<p class="empty">Birikim hedefi yok. <a href="#hedefler">Hedef ekleyin</a>.</p>', 'c6', '<a href="#hedefler">Tümü</a>');
    B.uyari = () => { const a = alerts(); return a ? `<div class="c12">${a}</div>` : ''; };
    B.kk = () => { const cs = accs().filter(a => a.type === 'kk'); return cs.length ? card('Kredi kartları', cs.map(a => { const c = F.card(S, a, t); return `<div class="it"><div class="fill"><div class="t">${esc(a.name)}</div><div class="s">Son ödeme ${c.due ? F.fmtDate(c.due) : '—'} · kullanılabilir ${M(c.avail)}</div></div><div class="a neg">${M(c.total)}</div></div>`; }).join(''), 'c6', '<a href="#borclar">Detay</a>') : ''; };
    B.yat = () => EXTRA_DASH.yat ? EXTRA_DASH.yat() : '';
    B.maas = () => EXTRA_DASH.maas ? EXTRA_DASH.maas() : '';
    B.nv = () => card('Net varlık (12 ay)', '<div class="chart s"><canvas id="dNv"></canvas></div>', 'c6');
    return '<div class="grid">' + on.map(id => B[id] ? B[id]() : '').join('') + '</div>' + `<p class="note">Kartları Ayarlar › Genel Bakış kartları bölümünden seçebilirsiniz.</p>`;
  },
  after() {
    if (!live('acc').length) return;
    const months = dashMonths(), mon = months.map(m => F.flows(S, m + '-01', F.ymEnd(m))), labels = months.map(m => F.ymLabel(m, 1));
    const pos = cssColor('--pos'), neg = cssColor('--neg'), acc = cssColor('--acc');
    chart('dGG', { type: 'bar', data: { labels, datasets: [{ label: 'Gelir', data: mon.map(x => tl(x.inc)), backgroundColor: pos, borderRadius: 3 }, { label: 'Gider', data: mon.map(x => tl(x.exp)), backgroundColor: neg, borderRadius: 3 }] } });
    chart('dNet', { type: 'line', data: { labels, datasets: [{ label: 'Net', data: mon.map(x => tl(x.net)), borderColor: acc, backgroundColor: acc, tension: .25, pointRadius: 3 }] }, options: { plugins: { legend: { display: false } } } });
    const { from, to } = dashPeriod(), fl = F.flows(S, from, to), cats = Object.entries(fl.byCat).sort((a, b) => b[1].total - a[1].total);
    if (cats.length) chart('dCat', { type: 'doughnut', data: { labels: cats.map(([c]) => catName(c)), datasets: [{ data: cats.map(([, o]) => tl(o.total)), backgroundColor: cats.map(([c]) => catColor(c)), borderWidth: 0 }] }, options: { cutout: '62%', plugins: { legend: { display: false } }, onClick: (e, els) => { if (els.length) goTxCat(cats[els[0].index][0]); } } });
    if ($('#dNv')) { const cm = F.ym(T()), ms = []; for (let i = 11; i >= 0; i--) ms.push(F.ymAdd(cm, -i)); chart('dNv', { type: 'line', data: { labels: ms.map(m => F.ymLabel(m, 1)), datasets: [{ label: 'Net varlık', data: ms.map(m => tl(F.summary(S, F.ymEnd(m) > T() ? T() : F.ymEnd(m)).net)), borderColor: acc, backgroundColor: acc, tension: .25 }] } }); }
  },
};
function goTxCat(c) { const { from, to } = dashPeriod(); UI.tf = { cat: c, from, to, type: 'gider' }; UI.tpage = 0; location.hash = 'islemler'; render(); }

/* ===================== İşlemler ===================== */
UI.tf = UI.tf || {}; UI.tpage = 0;
const TTYPES = { '': 'Tüm türler', gelir: 'Gelir', gider: 'Gider', transfer: 'Transfer', diger: 'Diğer (borç, yatırım, düzeltme)' };
const TSORT = { dd: 'Tarih (yeni → eski)', da: 'Tarih (eski → yeni)', ad: 'Tutar (büyük → küçük)', aa: 'Tutar (küçük → büyük)' };
function txFiltered() {
  const f = UI.tf, q = trLow(f.q).trim(), min = f.min ? money(f.min) : null, max = f.max ? money(f.max) : null;
  let a = live('tx').filter(t => {
    if (f.type) { if (f.type === 'diger') { if (['gelir', 'gider', 'transfer'].includes(t.kind)) return false; } else if (t.kind !== f.type) return false; }
    if (f.from && t.date < f.from) return false; if (f.to && t.date > f.to) return false;
    if (f.acc && t.acc !== f.acc && t.to !== f.acc) return false;
    if (f.cat && t.cat !== f.cat) return false;
    if (f.tag && !(t.tags || []).includes(f.tag)) return false;
    if (min !== null && !Number.isNaN(min) && t.amt < min) return false;
    if (max !== null && !Number.isNaN(max) && t.amt > max) return false;
    if (q) { const hay = trLow([t.desc, t.note, t.cat ? catName(t.cat) : '', t.sub, (t.tags || []).join(' '), txTitle(t)].join(' ')); if (!q.split(/\s+/).every(w => hay.includes(w))) return false; }
    return true;
  });
  const s = f.sort || 'dd';
  a.sort(s === 'dd' ? txCmp : s === 'da' ? (x, y) => -txCmp(x, y) : s === 'ad' ? (x, y) => y.amt - x.amt : (x, y) => x.amt - y.amt);
  return a;
}
function txRow(t) {
  const am = txAmt(t);
  return `<div class="it click trow" data-act="editTx" data-id="${esc(t.id)}" role="button" tabindex="0"><span class="kdot k-${esc(t.kind)}" aria-hidden="true"></span><div class="fill"><div class="t">${esc(txTitle(t))}</div><div class="s">${txSub(t)}</div></div><div class="a">${am}</div><div class="tact"><button class="btn sm ghost" data-act="txCopy" data-id="${esc(t.id)}" title="Kopyala" aria-label="Kopyala">⧉</button><button class="btn sm ghost dng" data-act="txDel" data-id="${esc(t.id)}" title="Sil" aria-label="Sil">✕</button></div></div>`;
}
P.islemler = {
  t: 'İşlemler',
  top: () => `<button class="btn qi" data-act="newTx" data-k="gelir">+ Gelir</button><button class="btn qe" data-act="newTx" data-k="gider">− Gider</button><button class="btn" data-act="newTx" data-k="transfer">⇄ Transfer</button>`,
  html() {
    const f = UI.tf, all = txFiltered(), n = all.length, ps = PX.pageSize, pages = Math.max(1, Math.ceil(n / ps));
    if (UI.tpage >= pages) UI.tpage = pages - 1;
    const page = all.slice(UI.tpage * ps, UI.tpage * ps + ps);
    let inc = 0, exp = 0; for (const t of all) { inc += F.incOf(t); exp += F.expOf(t); }
    const tags = allTags(), active = Object.entries(f).filter(([k, v]) => v && k !== 'sort').length;
    const cats = catOpts('gider').concat(catOpts('gelir'));
    let h = `<div class="filters tf">
      <input id="tq" type="search" placeholder="Açıklama, kategori veya etiket ara" value="${esc(f.q || '')}" aria-label="Ara" class="grow">
      <select id="tt" aria-label="Tür">${Object.entries(TTYPES).map(([k, l]) => opt(k, l, f.type || '')).join('')}</select>
      <select id="tacc" aria-label="Hesap"><option value="">Tüm hesaplar</option>${accs(true).map(a => opt(a.id, a.name, f.acc)).join('')}</select>
      <select id="tcat" aria-label="Kategori"><option value="">Tüm kategoriler</option>${cats.map(([a, b]) => opt(a, b, f.cat)).join('')}</select>
      ${tags.length ? `<select id="ttag" aria-label="Etiket"><option value="">Tüm etiketler</option>${tags.map(g => opt(g, '#' + g, f.tag)).join('')}</select>` : ''}
      <label class="fd">Başlangıç<input type="date" id="tfrom" value="${esc(f.from || '')}"></label><label class="fd">Bitiş<input type="date" id="tto" value="${esc(f.to || '')}"></label>
      <input id="tmin" inputmode="decimal" placeholder="En az ₺" value="${esc(f.min || '')}" aria-label="En az tutar" class="am"><input id="tmax" inputmode="decimal" placeholder="En çok ₺" value="${esc(f.max || '')}" aria-label="En çok tutar" class="am">
      <select id="tsort" aria-label="Sıralama">${Object.entries(TSORT).map(([k, l]) => opt(k, l, f.sort || 'dd')).join('')}</select>
      ${active ? `<button class="btn sm" data-act="tclr">Filtreleri temizle (${active})</button>` : ''}
    </div>`;
    h += `<div class="kpis"><div><div class="lbl">Bulunan kayıt</div><div class="mid">${n.toLocaleString('tr-TR')}</div></div><div><div class="lbl">Gelir toplamı</div><div class="mid pos">${M(inc)}</div></div><div><div class="lbl">Gider toplamı</div><div class="mid neg">${M(exp)}</div></div><div><div class="lbl">Net</div><div class="mid ${sgn(inc - exp)}">${F.fmt(inc - exp, 'TRY', { sign: 1 })}</div></div></div>
      <p class="note">Transferler, yatırım alımları ve borç ana parası gelir/gider toplamına girmez.</p>`;
    h += `<section class="card">${page.length ? '<div class="list">' + page.map(txRow).join('') + '</div>' : `<p class="empty">${live('tx').length ? 'Filtrelere uyan kayıt yok.' : 'Henüz işlem yok. Yukarıdaki düğmelerle ilk kaydınızı ekleyin veya CSV dosyasından içe aktarın.'}</p>`}
      ${pages > 1 ? `<div class="pager"><button class="btn sm" data-act="tpg" data-d="-1"${UI.tpage ? '' : ' disabled'}>‹ Önceki</button><span>Sayfa ${UI.tpage + 1} / ${pages}</span><button class="btn sm" data-act="tpg" data-d="1"${UI.tpage < pages - 1 ? '' : ' disabled'}>Sonraki ›</button></div>` : ''}</section>`;
    h += `<div class="row" style="margin-top:14px"><button class="btn sm" data-act="csvOut">Listeyi CSV olarak indir</button><button class="btn sm" data-act="csvIn">CSV’den içe aktar</button>${S.set.lastImport ? `<button class="btn sm dng" data-act="csvUndo">Son içe aktarımı geri al (${S.set.lastImport.n} kayıt)</button>` : ''}</div>`;
    return h;
  },
};
const TF_IDS = { tq: 'q', tt: 'type', tacc: 'acc', tcat: 'cat', ttag: 'tag', tfrom: 'from', tto: 'to', tmin: 'min', tmax: 'max', tsort: 'sort' };
document.addEventListener('change', e => {
  const k = TF_IDS[e.target.id]; if (k && k !== 'q' && k !== 'min' && k !== 'max') { UI.tf = { ...UI.tf, [k]: e.target.value }; UI.tpage = 0; render(); }
  else if (e.target.id === 'dfrom' || e.target.id === 'dto') { const d = dashPeriod(); UI.dfrom = e.target.id === 'dfrom' ? e.target.value : d.from; UI.dto = e.target.id === 'dto' ? e.target.value : d.to; render(); }
  else if (e.target.id === 'racc') { UI.rep.acc = e.target.value; render(); }
  else if (e.target.id === 'cvf' && e.target.files[0]) { csvImport(e.target.files[0]); e.target.value = ''; }
});
let tfT = 0;
document.addEventListener('input', e => { const k = TF_IDS[e.target.id]; if (k === 'q' || k === 'min' || k === 'max') { clearTimeout(tfT); const v = e.target.value; tfT = setTimeout(() => { UI.tf = { ...UI.tf, [k]: v }; UI.tpage = 0; render(); }, 300); } });

/* ---------- CSV dışa aktarma ---------- */
const csvCell = (v, sep) => { const s = String(v ?? ''); return /[";\n\t,]/.test(s) || s.includes(sep) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function txCsv(list) {
  const head = ['Tarih', 'Saat', 'Tür', 'Tutar', 'Hesap', 'Karşı hesap', 'Kategori', 'Alt kategori', 'Açıklama', 'Etiketler', 'Not'];
  const rows = list.map(t => [F.fmtDate(t.date), t.time || '', KIND[t.kind] || t.kind, F.fmtNum(t.amt), accName(t.acc), t.to ? accName(t.to) : '', t.cat ? catName(t.cat) : '', t.sub || '', t.desc || '', (t.tags || []).join(', '), t.note || '']);
  return '\ufeff' + [head].concat(rows).map(r => r.map(c => csvCell(c, ';')).join(';')).join('\r\n');
}
/* ---------- CSV içe aktarma ---------- */
function csvParse(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/)[0] || '', cnt = c => (first.match(new RegExp('\\' + c, 'g')) || []).length;
  const sep = ['\t', ';', ','].sort((a, b) => cnt(b) - cnt(a))[0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row);
  return { sep, rows };
}
function csvDate(s) {
  s = String(s || '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  if ((m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; const d = y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); return F.fmtDate && !isNaN(new Date(d + 'T12:00:00')) && +m[2] <= 12 && +m[1] <= 31 ? d : ''; }
  return '';
}
function csvMoney(s) {
  s = String(s || '').replace(/[₺\sTLtl]/g, '').trim(); if (!s) return NaN;
  let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/^[-+]?\d+(\.\d{1,2})?$/.test(s)) s = s.replace('.', ',');                // 1234.56
  else if (/^[-+]?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, '').replace('.', ','); // 1,234.56
  const k = F.parse(s); return Number.isNaN(k) ? NaN : neg ? -Math.abs(k) : k;
}
const CSV_FIELDS = [['date', 'Tarih', 1], ['amt', 'Tutar', 1], ['type', 'Tür (gelir/gider)'], ['desc', 'Açıklama'], ['cat', 'Kategori'], ['sub', 'Alt kategori'], ['acc', 'Hesap'], ['time', 'Saat'], ['tags', 'Etiketler'], ['note', 'Not']];
const CSV_GUESS = { date: /tarih|date/, amt: /tutar|amount|miktar|meblağ/, type: /tür|tip|type|yön/, desc: /açıklama|description|aciklama|işlem|detay/, cat: /^kategori$|category/, sub: /alt ?kategori|subcat/, acc: /hesap|account/, time: /saat|time/, tags: /etiket|tag/, note: /not|note/ };
async function csvImport(file) {
  let text; try { text = await file.text(); } catch { return toast('Dosya okunamadı.'); }
  const { rows } = csvParse(text);
  if (rows.length < 2) return toast('CSV dosyasında başlık ve en az bir satır olmalı.');
  if (rows.length > 5001) return toast('Tek seferde en fazla 5.000 satır içe aktarılabilir.');
  const head = rows[0].map(h => h.trim()), data = rows.slice(1), map = {};
  for (const [k] of CSV_FIELDS) { const i = head.findIndex(h => CSV_GUESS[k].test(trLow(h))); if (i >= 0 && !Object.values(map).includes(i)) map[k] = i; }
  PX.imp = { name: file.name, head, data, map, acc: (accs().find(a => a.type === 'vadesiz') || accs()[0] || {}).id, dup: false };
  csvDialog();
}
function csvBuild() {
  const I = PX.imp, m = I.map, out = [], existing = live('tx'), cats = { gider: F.cats(S, 'gider'), gelir: F.cats(S, 'gelir') };
  const byName = (list, name) => { const n = trLow(name).trim(); return n ? list.find(c => trLow(c.name) === n) : null; };
  const get = (r, k) => m[k] === undefined || m[k] === '' ? '' : String(r[m[k]] ?? '').trim();
  for (const [ri, r] of I.data.entries()) {
    const date = csvDate(get(r, 'date')), raw = csvMoney(get(r, 'amt')), ty = trLow(get(r, 'type'));
    let kind = /gel|alacak|income|credit|\+/.test(ty) ? 'gelir' : /gid|borç|expense|debit|-/.test(ty) ? 'gider' : (raw < 0 ? 'gider' : 'gelir');
    const amt = Math.abs(raw), err = !date ? 'Tarih okunamadı' : Number.isNaN(raw) || !amt ? 'Tutar okunamadı' : '';
    const acc = (m.acc !== undefined && m.acc !== '' && accs().find(a => trLow(a.name) === trLow(get(r, 'acc')))) || accOf(I.acc);
    const c = byName(cats[kind], get(r, 'cat'));
    const t = { id: 'imp_' + I.batch + '_' + ri, kind, date, amt, acc: acc ? acc.id : '', cat: c ? c.id : (kind === 'gider' ? 'diger' : 'digergelir'), sub: c && get(r, 'sub') && c.subs.includes(get(r, 'sub')) ? get(r, 'sub') : '', desc: get(r, 'desc'), ts: Date.now() + ri };
    const tm = get(r, 'time').match(/^(\d{1,2}):(\d{2})/); if (tm) t.time = tm[1].padStart(2, '0') + ':' + tm[2];
    const tg = parseTags(get(r, 'tags')); if (tg.length) t.tags = tg; if (get(r, 'note')) t.note = get(r, 'note');
    if (!acc) t.err = 'Hesap seçilmedi';
    const dup = !err && F.findDuplicate(S, t, existing.concat(out.filter(x => !x.err).map(x => x.t)));
    out.push({ ri, t, err: err || t.err || '', dup: !!dup, catGuess: !c && get(r, 'cat') ? get(r, 'cat') : '' });
  }
  return out;
}
function csvDialog() {
  const I = PX.imp; I.batch = I.batch || Date.now().toString(36);
  const res = csvBuild(), ok = res.filter(x => !x.err && (!x.dup || I.dup)), bad = res.filter(x => x.err), dups = res.filter(x => x.dup && !x.err);
  const sel = k => `<select data-map="${k}"><option value="">— yok —</option>${I.head.map((h, i) => opt(i, h || 'Sütun ' + (i + 1), I.map[k])).join('')}</select>`;
  dlg.innerHTML = `<div class="mh"><h3>CSV içe aktar: ${esc(I.name)}</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div>
  <div class="mb"><p class="full note" style="margin:0">1) Sütunları eşleyin. 2) Önizlemeyi kontrol edin. 3) İçe aktarın. Tutar sütununda eksi değerler gider, artılar gelir sayılır (Tür sütunu seçilmediyse). Kategori adı eşleşmezse “Diğer” kullanılır.</p>
  ${CSV_FIELDS.map(([k, l, r]) => `<div class="fl"><label>${l}${r ? ' *' : ''}</label>${sel(k)}</div>`).join('')}
  <div class="fl"><label>Hesap sütunu yoksa / eşleşmezse</label><select data-imp="acc">${accs().map(a => opt(a.id, a.name, I.acc)).join('')}</select></div>
  <div class="fl chk"><label><input type="checkbox" data-imp="dup"${I.dup ? ' checked' : ''}> Mükerrer görünenleri de al</label></div>
  <div class="full"><b>${ok.length}</b> kayıt aktarılacak · <span class="wrn">${dups.length} mükerrer</span> · <span class="neg">${bad.length} hatalı</span></div>
  <div class="full scroll" style="max-height:260px"><table><thead><tr><th>#</th><th>Tarih</th><th>Tür</th><th class="r">Tutar</th><th>Açıklama</th><th>Kategori</th><th>Durum</th></tr></thead><tbody>${res.slice(0, 30).map(x => `<tr><td>${x.ri + 2}</td><td>${x.t.date ? F.fmtDate(x.t.date) : '—'}</td><td>${x.t.kind === 'gelir' ? '<span class="pos">Gelir</span>' : '<span class="neg">Gider</span>'}</td><td class="r">${x.t.amt ? M(x.t.amt) : '—'}</td><td>${esc(x.t.desc)}</td><td>${esc(catName(x.t.cat))}${x.catGuess ? ` <span class="s mut">(“${esc(x.catGuess)}” bulunamadı)</span>` : ''}</td><td>${x.err ? `<span class="tag n">${esc(x.err)}</span>` : x.dup ? '<span class="tag w">Mükerrer</span>' : '<span class="tag p">Uygun</span>'}</td></tr>`).join('')}</tbody></table>${res.length > 30 ? `<p class="note">İlk 30 satır gösteriliyor (toplam ${res.length}).</p>` : ''}</div></div>
  <div class="mf"><button class="btn" data-x>Vazgeç</button><button class="btn pri" data-imp-go${ok.length ? '' : ' disabled'}>${ok.length} kaydı içe aktar</button></div>`;
  dlg.onclick = e => {
    if (e.target.closest('[data-x]')) return dlg.close();
    if (e.target.closest('[data-imp-go]')) {
      const list = csvBuild().filter(x => !x.err && (!x.dup || I.dup)).map(x => x.t);
      for (const t of list) { t.imp = I.batch; putTx(t); }
      setS({ lastImport: { batch: I.batch, n: list.length, at: Date.now(), name: I.name } });
      dlg.close(); toast(list.length + ' kayıt içe aktarıldı.', () => csvUndo(true)); changed();
    }
  };
  dlg.onchange = e => {
    const m = e.target.dataset.map, k = e.target.dataset.imp;
    if (m) { I.map[m] = e.target.value === '' ? '' : +e.target.value; csvDialog(); }
    else if (k === 'acc') { I.acc = e.target.value; csvDialog(); }
    else if (k === 'dup') { I.dup = e.target.checked; csvDialog(); }
  };
  if (!dlg.open) dlg.showModal();
}
async function csvUndo(silent) {
  const li = S.set.lastImport; if (!li) return;
  if (!silent && !(await confirmBox('Son içe aktarım geri alınsın mı?', `${li.name || 'CSV'} dosyasından gelen ${li.n} kayıt silinecek (çöp kutusuna taşınır).`, 'Geri al'))) return;
  const now = Date.now(); for (const t of live('tx').filter(t => t.imp === li.batch)) putTx({ ...t, del: now });
  setS({ lastImport: null }); toast('İçe aktarım geri alındı.'); if (!silent) changed();
}

Object.assign(ACT, {
  dp: e => { UI.dp = e.dataset.k; render(); }, dm: e => { UI.dm = +e.dataset.k; render(); },
  goTxCat: e => goTxCat(e.dataset.id),
  tclr: () => { UI.tf = {}; UI.tpage = 0; render(); },
  tpg: e => { UI.tpage += +e.dataset.d; render(); window.scrollTo(0, 0); },
  txCopy: e => { const t = S.tx.find(x => x.id === e.dataset.id); if (!t) return; if (!['gelir', 'gider', 'transfer'].includes(t.kind)) return toast('Bu tür kayıt kopyalanamaz.'); const c = { ...t }; for (const k of ['id', 'rule', 'payId', 'ts', 'sample', 'imp', 'doc', 'del', 'slipId']) delete c[k]; c.date = T(); txForm(t.kind, null, c); },
  txDel: async e => { const t = S.tx.find(x => x.id === e.dataset.id); if (!t) return; if (await confirmBox('İşlem silinsin mi?', `${txTitle(t)} · ${M(t.amt)} · ${F.fmtDate(t.date)}. Silinen kayıt Ayarlar › Çöp kutusundan geri yüklenebilir.`, 'Sil')) delTx(t); },
  csvOut: async () => { const l = txFiltered(); if (!l.length) return toast('Dışa aktarılacak kayıt yok.'); if (!(await download('islemler_' + T() + '.csv', txCsv(l), 'text/csv'))) toast('İndirme yapılamadı.'); },
  csvIn: () => { let i = $('#cvf'); if (!i) { i = document.createElement('input'); i.type = 'file'; i.id = 'cvf'; i.accept = '.csv,.txt,text/csv'; i.hidden = true; document.body.appendChild(i); } i.click(); },
  csvUndo: () => csvUndo(false),
});
// İşlem satırlarında kopyala/sil düğmeleri satırın düzenleme eylemini tetiklemesin
document.addEventListener('click', e => { if (e.target.closest('.tact')) e.stopPropagation(); }, true);
document.addEventListener('click', e => { const b = e.target.closest('.tact [data-act]'); if (b) { e.preventDefault(); ACT[b.dataset.act](b); } }, true);

/* ===================== Bütçeler ===================== */
const BST = { iyi: ['p', 'Planın içinde'], dikkat: ['w', '%70’e ulaştı'], yakin: ['w', '%90’a ulaştı'], asildi: ['n', 'Planın üzerinde'] };
function budRow2(r) {
  const [cls, lbl] = BST[r.status], name = r.b.total ? 'Toplam aylık bütçe' : catName(r.b.cat) + (r.b.sub ? ' / ' + r.b.sub : '');
  return `<div class="it click" data-act="${r.b.total ? 'budTot' : 'budEdit'}" data-id="${esc(r.b.id)}" role="button" tabindex="0"><div class="fill"><div class="row"><span class="t fill">${esc(name)}${r.b.roll ? ' <span class="tag">devreden</span>' : ''}</span><span class="s">${M(r.spent)} / ${M(r.avail)}</span></div>${bar(r.pct, cls === 'p' ? 'p' : cls)}<div class="s"><span class="tag ${cls}">${lbl}</span> ${pctTxt(r.pct)} kullanıldı · ${r.left >= 0 ? 'kalan ' + M(r.left) : 'plan ' + M(-r.left) + ' aşıldı'}${r.carry ? ' · önceki aylardan ' + F.fmt(r.carry, 'TRY', { sign: 1 }) : ''}</div></div></div>`;
}
budForm = function (b = null) {
  openForm({
    title: b ? 'Bütçeyi düzenle' : 'Kategori bütçesi ekle', data: b ? { ...b, limit: F.fmtNum(b.limit) } : { roll: false },
    fields: [
      { id: 'cat', l: 'Kategori', t: 'select', o: catOpts('gider'), req: 1 },
      { id: 'sub', l: 'Alt kategori (isteğe bağlı)', t: 'select', o: v => subOpts(v.cat) },
      { id: 'limit', l: 'Aylık tutar', t: 'money', req: 1 },
      { id: 'roll', l: 'Kalan tutar sonraki aya devretsin', t: 'check', h: 'Harcanmayan kısım sonraki aya eklenir; aşım varsa sonraki aydan düşülür.' },
    ],
    check: v => !b && live('bud').some(x => x.cat === v.cat && (x.sub || '') === (v.sub || '')) ? 'Bu kategori için zaten bütçe var.' : '',
    onDelete: b ? () => { put('bud', { ...b, del: Date.now() }); changed(); } : null,
    onSave: v => { put('bud', { ...(b || {}), id: b ? b.id : F.uid('b'), cat: v.cat, sub: v.sub || '', limit: money(v.limit), roll: v.roll ? 1 : 0, from: (b && b.from) || F.ym(T()) }); toast('Bütçe kaydedildi.'); },
  });
};
function budTotalForm() {
  openForm({
    title: 'Toplam aylık bütçe', data: { limit: S.set.budTotal ? F.fmtNum(S.set.budTotal) : '', roll: !!S.set.budTotalRoll, day: String(S.set.budDay || 1) },
    fields: [
      { id: 'limit', l: 'Aylık toplam harcama planı', t: 'money', h: 'Boş bırakırsanız toplam bütçe kaldırılır.' },
      { id: 'roll', l: 'Kalan tutar sonraki aya devretsin', t: 'check' },
      { id: 'day', l: 'Bütçe dönemi başlangıç günü', t: 'select', o: Array.from({ length: 28 }, (_, i) => [String(i + 1), (i + 1) + '. gün' + (i ? '' : ' (ay başı)')]), h: 'Örneğin maaşınız ayın 15’inde yatıyorsa 15 seçin; dönem 15’inden sonraki ayın 14’üne kadar sayılır.' },
    ],
    onSave: v => { const l = v.limit ? money(v.limit) : 0; if (Number.isNaN(l) || l < 0) return 'Geçerli bir tutar girin.'; setS({ budTotal: l || 0, budTotalRoll: v.roll ? 1 : 0, budTotalFrom: S.set.budTotalFrom || F.ym(T()), budDay: +v.day || 1 }); toast('Toplam bütçe kaydedildi.'); },
  });
}
P.butce = {
  t: 'Bütçeler',
  top: () => monthNav() + `<button class="btn" data-act="budTot">Toplam bütçe</button><button class="btn pri" data-act="newBud">+ Kategori bütçesi</button>`,
  html() {
    const m = ym(), rows = F.budget2(S, m), tot = rows.find(r => r.b.total), cats = rows.filter(r => !r.b.total);
    const [from, to] = F.budPeriod(S, m);
    let h = '<div class="grid">';
    if (!rows.length) return h + card('Bütçe planı', `<p>Harcamalarınız için aylık bir plan oluşturun. Önce toplam aylık tutarı, sonra isterseniz Market, Ulaşım gibi kategoriler için ayrı sınırlar belirleyin.</p><div class="row"><button class="btn pri" data-act="budTot">Toplam bütçe belirle</button><button class="btn" data-act="newBud">Kategori bütçesi ekle</button></div><p class="note">Bütçe kullanımının %70, %90 ve %100’üne ulaşıldığında burada ve Genel Bakış’ta bilgi verilir.</p>`, 'c12') + '</div>';
    const catL = cats.reduce((a, r) => a + r.avail, 0), catS = cats.reduce((a, r) => a + r.spent, 0);
    const T0 = tot || { avail: catL, spent: F.flows(S, from, to).exp };
    h += `<div class="kpis c12"><div><div class="lbl">${tot ? 'Toplam bütçe' : 'Kategori bütçeleri toplamı'}</div><div class="big">${M(T0.avail)}</div></div><div><div class="lbl">Harcanan (${F.fmtDate(from)} – ${F.fmtDate(to)})</div><div class="big">${M(T0.spent)}</div></div><div><div class="lbl">Kalan</div><div class="big ${sgn(T0.avail - T0.spent)}">${M(T0.avail - T0.spent)}</div></div><div><div class="lbl">Kullanım</div><div class="big">${T0.avail ? pctTxt(F.pct(T0.spent, T0.avail)) : '—'}</div></div></div>`;
    const warn = rows.filter(r => r.status !== 'iyi');
    if (warn.length) h += `<div class="c12">${warn.map(r => `<div class="alert ${r.status === 'asildi' ? 'n' : ''}">${esc(r.b.total ? 'Toplam bütçe' : catName(r.b.cat))}: ${r.status === 'asildi' ? 'planlanan tutarın ' + M(-r.left) + ' üzerine çıkıldı. Kalan günlerde bu kategoriyi gözden geçirmek isteyebilirsiniz.' : 'planın ' + pctTxt(r.pct) + '’i kullanıldı; kalan ' + M(r.left) + '.'}</div>`).join('')}</div>`;
    if (tot) h += card('Toplam aylık bütçe', budRow2(tot), 'c12');
    h += card('Kategori bütçeleri · ' + F.ymLabel(m), cats.length ? cats.map(budRow2).join('') + (tot && catL > tot.avail ? `<p class="note wrn">Kategori bütçelerinin toplamı (${M(catL)}) toplam bütçeden fazla.</p>` : '') : '<p class="empty">Kategori bütçesi yok.</p>', 'c8');
    const hist = []; for (let i = 5; i >= 0; i--) { const mm = F.ymAdd(m, -i), r = F.budget2(S, mm), tt = r.find(x => x.b.total), c = r.filter(x => !x.b.total), pl = tt ? tt.avail : c.reduce((a, x) => a + x.avail, 0), sp = tt ? tt.spent : c.reduce((a, x) => a + x.spent, 0); hist.push([mm, pl, sp]); }
    h += card('Geçmiş aylar: plan ve gerçekleşen', `<div class="scroll"><table><thead><tr><th>Ay</th><th class="r">Plan</th><th class="r">Gerçekleşen</th><th class="r">Fark</th></tr></thead><tbody>${hist.map(([mm, pl, sp]) => `<tr><td>${F.ymLabel(mm)}</td><td class="r">${M(pl)}</td><td class="r">${M(sp)}</td><td class="r ${sgn(pl - sp)}">${F.fmt(pl - sp, 'TRY', { sign: 1 })}</td></tr>`).join('')}</tbody></table></div><p class="note">Plan, o ay geçerli olan bütçe tanımlarıyla hesaplanır.</p>`, 'c4');
    h += card('Plan ve gerçekleşen (6 ay)', '<div class="chart s"><canvas id="cBudH"></canvas></div>', 'c12');
    return h + '</div>';
  },
  after() {
    if (!$('#cBudH')) return; const m = ym(), ms = [], pl = [], sp = [];
    for (let i = 5; i >= 0; i--) { const mm = F.ymAdd(m, -i), r = F.budget2(S, mm), tt = r.find(x => x.b.total), c = r.filter(x => !x.b.total); ms.push(F.ymLabel(mm, 1)); pl.push(tl(tt ? tt.avail : c.reduce((a, x) => a + x.avail, 0))); sp.push(tl(tt ? tt.spent : c.reduce((a, x) => a + x.spent, 0))); }
    chart('cBudH', { type: 'bar', data: { labels: ms, datasets: [{ label: 'Plan', data: pl, backgroundColor: cssColor('--ln'), borderRadius: 3 }, { label: 'Gerçekleşen', data: sp, backgroundColor: cssColor('--acc'), borderRadius: 3 }] } });
  },
};
ACT.budTot = () => budTotalForm();
ACT.budEdit = e => budForm(S.bud.find(b => b.id === e.dataset.id));

/* ===================== Takvim ===================== */
UI.cal = UI.cal || F.ym(T()); UI.calv = UI.calv || 'takvim';
function calItems(m) {
  const t = T(), from = m + '-01', to = F.ymEnd(m), out = [];
  for (const x of live('tx')) if ((x.payId || /^kk_/.test(x.id) || /^p_/.test(x.id)) && x.date >= from && x.date <= to) out.push({ date: x.date, name: txTitle(x), amt: x.amt, st: 'odendi', txId: x.id });
  for (const p of allPays()) {
    let d = p.due, g = 0;
    while (d && d <= to && g++ < 400) {
      if (d >= from) out.push({ date: d, name: p.name, amt: p.amt, st: d < t ? 'gecikti' : 'bekliyor', payId: p.id, first: d === p.due, pcat: p.pcat });
      if (!p.freq || p.freq === 'tek' || p.virtual) break;
      d = F.next(d, p.freq, p.day, p.every);
    }
  }
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
const CST = { odendi: ['p', 'Ödendi'], bekliyor: ['a', 'Bekliyor'], gecikti: ['n', 'Gecikti'] };
const calItem = x => `<div class="it click" data-act="calOpen" ${x.txId ? `data-tx="${esc(x.txId)}"` : `data-pay="${esc(x.payId)}" data-first="${x.first ? 1 : 0}"`} role="button" tabindex="0"><div class="fill"><div class="t">${esc(x.name)}</div><div class="s">${F.fmtDate(x.date)}${x.pcat ? ' · ' + esc(x.pcat) : ''}</div></div><span class="tag ${CST[x.st][0]}">${CST[x.st][1]}</span><div class="a">${M(x.amt)}</div></div>`;
P.takvim = {
  t: 'Takvim',
  top: () => `<div class="seg"><button data-act="calM" data-d="-1" aria-label="Önceki ay">‹</button><button class="on" data-act="calM" data-d="0">${F.ymLabel(UI.cal)}</button><button data-act="calM" data-d="1" aria-label="Sonraki ay">›</button></div><div class="seg">${[['takvim', 'Takvim'], ['liste', 'Liste']].map(([k, l]) => `<button data-act="calV" data-k="${k}" class="${UI.calv === k ? 'on' : ''}">${l}</button>`).join('')}</div><button class="btn pri" data-act="newPay">+ Ödeme planla</button>`,
  html() {
    const m = UI.cal, items = calItems(m), t = T();
    const sum = st => items.filter(x => x.st === st).reduce((a, x) => a + x.amt, 0), cnt = st => items.filter(x => x.st === st).length;
    let h = `<div class="kpis"><div><div class="lbl">Ödendi</div><div class="mid pos">${M(sum('odendi'))}</div><div class="s">${cnt('odendi')} ödeme</div></div><div><div class="lbl">Bekliyor</div><div class="mid">${M(sum('bekliyor'))}</div><div class="s">${cnt('bekliyor')} ödeme</div></div><div><div class="lbl">Gecikti</div><div class="mid ${cnt('gecikti') ? 'neg' : ''}">${M(sum('gecikti'))}</div><div class="s">${cnt('gecikti')} ödeme</div></div><div><div class="lbl">Ay toplamı</div><div class="mid">${M(items.reduce((a, x) => a + x.amt, 0))}</div></div></div>`;
    if (UI.calv === 'liste') h += `<section class="card" style="margin-top:14px">${items.length ? '<div class="list">' + items.map(calItem).join('') + '</div>' : '<p class="empty">Bu ay planlanmış veya yapılmış ödeme yok.</p>'}</section>`;
    else {
      const first = new Date(m + '-01T12:00:00'), pad = (first.getDay() + 6) % 7, days = +F.ymEnd(m).slice(8);
      const cells = []; for (let i = 0; i < pad; i++) cells.push('<div class="cd e"></div>');
      for (let d = 1; d <= days; d++) {
        const ds = m + '-' + String(d).padStart(2, '0'), its = items.filter(x => x.date === ds);
        cells.push(`<div class="cd${ds === t ? ' td' : ''}${its.length ? ' has' : ''}"${its.length ? ` data-act="calDay" data-d="${ds}" role="button" tabindex="0" aria-label="${F.fmtDate(ds)}: ${its.length} ödeme"` : ''}><span class="dn">${d}</span>${its.slice(0, 3).map(x => `<span class="ci ${CST[x.st][0]}" title="${esc(x.name)} · ${esc(M(x.amt))}">${esc(x.name)}</span>`).join('')}${its.length > 3 ? `<span class="s">+${its.length - 3}</span>` : ''}</div>`);
      }
      h += `<section class="card cal" style="margin-top:14px"><div class="cg">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(d => `<div class="ch">${d}</div>`).join('')}${cells.join('')}</div><div class="row s" style="margin-top:10px"><span class="tag p">Ödendi</span><span class="tag a">Bekliyor</span><span class="tag n">Gecikti</span></div></section>`;
      const day = UI.calDay && UI.calDay.startsWith(m) ? UI.calDay : null;
      const list = day ? items.filter(x => x.date === day) : items.filter(x => x.st !== 'odendi');
      h += card(day ? F.fmtDate(day) + ' ödemeleri' : 'Bu ay bekleyen ve geciken ödemeler', list.length ? '<div class="list">' + list.map(calItem).join('') + '</div>' : '<p class="empty">Bekleyen ödeme yok.</p>', 'c12', day ? '<button class="btn sm" data-act="calDay" data-d="">Tüm ay</button>' : '');
    }
    h += `<p class="note">Ödemeyi “Ödendi” olarak işaretlediğinizde tek bir kayıt oluşur: fatura ise gider, kredi taksiti ise borç ödemesi (ana para/faiz ayrımıyla), kart ekstresi ise transfer. Aynı ödeme ikinci kez kaydedilmez. Hatırlatmalar yalnızca uygulama içinde gösterilir; telefon veya bilgisayar bildirimi gönderilemez.</p>`;
    return h;
  },
};
Object.assign(ACT, {
  calM: e => { const d = +e.dataset.d; UI.cal = d ? F.ymAdd(UI.cal, d) : F.ym(T()); UI.calDay = null; render(); },
  calV: e => { UI.calv = e.dataset.k; render(); },
  calDay: e => { UI.calDay = e.dataset.d || null; render(); },
  calOpen: e => {
    if (e.dataset.tx) return editTx(e.dataset.tx);
    const p = allPays().find(x => x.id === e.dataset.pay); if (!p) return;
    if (e.dataset.first === '1') payDone(p); else toast('Önce ' + F.fmtDate(p.due) + ' tarihli ödemeyi işaretleyin; tekrarlayan ödemeler sırayla işlenir.');
  },
});

/* ===================== Borçlar ve alacaklar ===================== */
function recvForm(r = null) {
  const d = r ? { ...r, amount: F.fmtNum(r.amount) } : { start: T(), out: true, acc: (accs().find(a => a.type === 'vadesiz' || a.type === 'nakit') || {}).id };
  openForm({
    title: r ? 'Alacağı düzenle' : 'Alacak ekle (verdiğim borç)', data: d,
    fields: [
      { id: 'person', l: 'Kişi / kurum', t: 'text', req: 1, ph: 'Örn. Ahmet Yılmaz' },
      { id: 'amount', l: 'Tutar', t: 'money', req: 1 },
      { id: 'start', l: 'Veriliş tarihi', t: 'date', req: 1 },
      { id: 'dueDate', l: 'Beklenen geri ödeme tarihi', t: 'date' },
      { id: 'out', l: 'Para hesabımdan çıktı', t: 'check', show: () => !r, h: 'İşaretlerseniz tutar seçilen hesaptan düşülür. Gider sayılmaz; alacak olarak varlıklarınızda kalır.' },
      { id: 'acc', l: 'Hesap', t: 'select', o: () => accs().filter(a => a.type !== 'kk').map(a => [a.id, a.name]), show: v => !r && v.out },
      { id: 'note', l: 'Not', t: 'textarea', full: 1 },
    ],
    onDelete: r ? () => { put('debt', { ...r, del: Date.now() }); changed(); } : null,
    onSave: v => {
      const o = { ...(r || {}), id: r ? r.id : F.uid('d'), dir: 'alacak', type: 'alacak', name: v.person.trim(), person: v.person.trim(), amount: money(v.amount), start: v.start, dueDate: v.dueDate || '', note: v.note || '' };
      put('debt', o);
      if (!r && v.out && v.acc) putTx({ id: F.uid('t'), kind: 'alacak_ver', debtId: o.id, acc: v.acc, amt: o.amount, date: o.start, desc: o.person + ' (verilen borç)', ts: Date.now() });
      toast(r ? 'Alacak güncellendi.' : 'Alacak eklendi.');
    },
  });
}
function collectForm(r) {
  const rem = F.debtRemaining(S, r);
  openForm({
    title: 'Tahsilat: ' + r.name, data: { amt: F.fmtNum(rem), date: T(), acc: (accs().find(a => a.type === 'vadesiz' || a.type === 'nakit') || {}).id },
    fields: [{ t: 'info', key: 'i', html: 'Kalan alacak: <b>' + M(rem) + '</b>. Kısmi tahsilat girebilirsiniz.' }, { id: 'amt', l: 'Tahsil edilen tutar', t: 'money', req: 1 }, { id: 'date', l: 'Tarih', t: 'date', req: 1 }, { id: 'acc', l: 'Yatırıldığı hesap', t: 'select', o: () => accs().filter(a => a.type !== 'kk').map(a => [a.id, a.name]), req: 1 }],
    onSave: v => { const a = money(v.amt); if (a > rem) return 'Tutar kalan alacaktan (' + M(rem) + ') büyük olamaz.'; putTx({ id: F.uid('t'), kind: 'alacak_tahsil', debtId: r.id, acc: v.acc, amt: a, date: v.date, desc: r.name + ' tahsilat', ts: Date.now() }); toast('Tahsilat kaydedildi. Gelir sayılmaz; alacak azalır.'); },
  });
}
function recvCard(r) {
  const rem = F.debtRemaining(S, r), hs = live('tx').filter(t => t.debtId === r.id).sort((a, b) => a.date < b.date ? 1 : -1), t = T();
  const late = rem > 0 && r.dueDate && r.dueDate < t;
  return `<div class="it" style="display:block"><div class="row"><div class="fill"><div class="t">${esc(r.name)} ${rem <= 0 ? '<span class="tag p">tahsil edildi</span>' : late ? '<span class="tag n">vadesi geçti</span>' : ''}</div><div class="s">Veriliş ${F.fmtDate(r.start)}${r.dueDate ? ' · beklenen ' + F.fmtDate(r.dueDate) : ''}${r.note ? ' · ' + esc(r.note) : ''}</div></div><div class="a"><div class="pos">${M(rem)}</div><div class="s">kalan / ${M(r.amount)}</div></div></div>
    ${bar(F.pct(r.amount - rem, r.amount), 'p')}
    <div class="row" style="margin-top:8px"><span class="fill"></span>${rem > 0 ? `<button class="btn sm" data-act="collect" data-id="${esc(r.id)}">Tahsilat ekle</button>` : ''}<button class="btn sm" data-act="recvEdit" data-id="${esc(r.id)}">Düzenle</button></div>
    ${hs.length ? `<details style="margin-top:6px"><summary class="s" style="cursor:pointer">Hareketler (${hs.length})</summary><div class="list">${hs.map(x => `<div class="it"><span class="fill s">${F.fmtDate(x.date)} · ${esc(KIND[x.kind])} · ${esc(accName(x.acc))}</span><b>${M(x.amt)}</b></div>`).join('')}</div></details>` : ''}</div>`;
}
const _debtCard = debtCard;
debtCard = d => _debtCard(d).replace('</div><div class="s">', `${d.person ? ' <span class="s mut">· ' + esc(d.person) + '</span>' : ''}</div><div class="s">`);
P.borclar = {
  t: 'Borçlar ve Alacaklar',
  top: () => `<button class="btn" data-act="newAcc" data-k="kk">+ Kredi kartı</button><button class="btn" data-act="newRecv">+ Alacak</button><button class="btn pri" data-act="newDebt">+ Borç / kredi</button>`,
  html() {
    const t = T(), s = F.summary(S, t), ds = live('debt').filter(d => d.dir !== 'alacak'), rs = live('debt').filter(d => d.dir === 'alacak');
    const act = ds.filter(d => F.debtRemaining(S, d) > 0), done = ds.filter(d => F.debtRemaining(S, d) <= 0);
    const monthly = act.reduce((a, d) => a + (d.installment || 0), 0);
    let h = `<div class="grid"><div class="kpis c12"><div><div class="lbl">Toplam borç</div><div class="big neg">${M(s.liabilities)}</div></div><div><div class="lbl">Kredi kartları</div><div class="big">${M(s.cards)}</div></div><div><div class="lbl">Krediler ve diğer borçlar</div><div class="big">${M(s.loans)}</div><div class="s">aylık taksit ${M(monthly)}</div></div><div><div class="lbl">Alacaklarım</div><div class="big pos">${M(s.recv)}</div></div></div>`;
    const cs = accs().filter(a => a.type === 'kk');
    if (cs.length) h += card('Kredi kartları', cs.map(a => { const c = F.card(S, a, t); return `<div class="it" style="display:block"><div class="row"><b class="fill">${esc(a.name)}</b><button class="btn sm" data-act="cardPay" data-id="${esc(a.id)}">Ekstre öde</button><button class="btn sm" data-act="newTx" data-k="gider" data-acc="${esc(a.id)}">Harcama</button></div>${bar(F.pct(c.total, c.limit || 1), F.pct(c.total, c.limit || 1) > 80 ? 'n' : '')}<div class="split" style="margin-top:6px">${kv('Limit', M(c.limit))}${kv('Kullanılabilir', M(c.avail), c.avail < 0 ? 'neg' : '')}${kv('Dönem borcu', M(c.stmtLeft), c.stmtLeft ? 'neg' : '')}${kv('Son ödeme', c.due ? F.fmtDate(c.due) : '—')}${kv('Asgari', M(c.minLeft))}${kv('Toplam borç', M(c.total), 'neg')}</div></div>`; }).join('') + '<p class="note">Kart ekstresi ödemesi transfer olarak işlenir; harcamalar zaten gider yazıldığı için ikinci kez gider oluşmaz.</p>', 'c12');
    h += card('Krediler ve borçlar', act.length ? act.map(debtCard).join('') : '<p class="empty">Aktif kredi veya borç yok.</p>', 'c6');
    h += card('Alacaklar (verdiğim borçlar)', rs.length ? rs.sort((a, b) => F.debtRemaining(S, b) - F.debtRemaining(S, a)).map(recvCard).join('') : '<p class="empty">Alacak kaydı yok. Birine borç verdiyseniz “+ Alacak” ile ekleyin; tahsilatları kısmen girebilirsiniz.</p>', 'c6');
    if (ds.length || rs.length) h += card('Kalan borç ve alacak (12 ay)', '<div class="chart s"><canvas id="cDebtR"></canvas></div>', 'c12');
    if (done.length) h += card('Kapanmış borçlar', done.map(debtCard).join(''), 'c12');
    return h + '</div>';
  },
  after() {
    if (!$('#cDebtR')) return; const cm = F.ym(T()), ms = []; for (let i = 11; i >= 0; i--) ms.push(F.ymAdd(cm, -i));
    const at = m => { const d = F.ymEnd(m) > T() ? T() : F.ymEnd(m); let l = 0, r = 0; for (const x of live('debt')) { if (x.start > d) continue; const v = F.debtRemaining(S, x, d); if (x.dir === 'alacak') r += v; else l += v; } return [l, r]; };
    const v = ms.map(at);
    chart('cDebtR', { type: 'line', data: { labels: ms.map(m => F.ymLabel(m, 1)), datasets: [{ label: 'Kalan borç', data: v.map(x => tl(x[0])), borderColor: cssColor('--neg'), backgroundColor: cssColor('--neg'), tension: .2 }, { label: 'Kalan alacak', data: v.map(x => tl(x[1])), borderColor: cssColor('--pos'), backgroundColor: cssColor('--pos'), tension: .2 }] } });
  },
};
const _debtEdit = ACT.debtEdit;
Object.assign(ACT, {
  newRecv: () => recvForm(), recvEdit: e => recvForm(S.debt.find(d => d.id === e.dataset.id)), collect: e => collectForm(S.debt.find(d => d.id === e.dataset.id)),
  debtEdit: e => { const d = S.debt.find(x => x.id === e.dataset.id); if (d && d.dir === 'alacak') recvForm(d); else _debtEdit(e); },
});

/* ===================== Raporlar ===================== */
Object.assign(REPS, { butce: 'Bütçe ve gerçekleşen', sabit: 'Sabit ve değişken giderler', yatirim: 'Yatırım performansı', borcalacak: 'Borç ve alacak özeti' });
EXTRA_REP.butce = (from, to, months) => ({ head: ['Ay', 'Plan', 'Gerçekleşen', 'Fark'], rows: months.map(m => { const r = F.budget2(S, m), tt = r.find(x => x.b.total), c = r.filter(x => !x.b.total), pl = tt ? tt.avail : c.reduce((a, x) => a + x.avail, 0), sp = tt ? tt.spent : c.reduce((a, x) => a + x.spent, 0); return [F.ymLabel(m), pl, sp, pl - sp]; }) });
EXTRA_REP.sabit = (from, to, months, filt) => ({ head: ['Ay', 'Sabit gider', 'Değişken gider', 'Zorunlu', 'İsteğe bağlı', 'Toplam'], rows: months.map(m => { const x = F.flows(S, m + '-01', F.ymEnd(m), filt); return [F.ymLabel(m), x.fixed.f, x.fixed.v, x.ess.e, x.ess.d, x.exp]; }) });
EXTRA_REP.yatirim = (from, to) => { const pf = F.portfolio(S, to > T() ? T() : to); return { head: ['Varlık', 'Tür', 'İlk alış', 'Maliyet', 'Değer', 'Kâr/zarar', 'Getiri', 'Fiyat tarihi'], rows: pf.ps.filter(p => p.qty > 0 || p.realized).map(p => [p.a.name, (typeof INVC !== 'undefined' && INVC[p.a.cls]) || p.a.cls, p.first ? F.fmtDate(p.first) : '', p.cost, p.value, p.unrealized + p.realized, pctTxt(p.upct), p.a.priceAt ? F.fmtDate(p.a.priceAt) : 'fiyat yok']) }; };
EXTRA_REP.borcalacak = (from, to) => ({ head: ['Ad', 'Tür', 'Kişi / kurum', 'Başlangıç', 'Kalan', 'Dönemde ödenen/tahsil'], rows: live('debt').map(d => { const p = live('tx').filter(t => t.debtId === d.id && t.date >= from && t.date <= to && (t.kind === 'borc_odeme' || t.kind === 'alacak_tahsil')); return [d.name, d.dir === 'alacak' ? 'Alacak' : DEBT[d.type] || 'Borç', d.person || '', d.amount, F.debtRemaining(S, d), p.reduce((a, t) => a + (t.kind === 'borc_odeme' ? t.principal || 0 : t.amt), 0)]; }).concat(accs().filter(a => a.type === 'kk').map(a => { const c = F.card(S, a, T()); return [a.name, 'Kredi kartı', a.bank || '', c.limit, c.total, c.paidSince]; })) });
const _repHtml = P.raporlar.html;
P.raporlar.t = 'Raporlar';
P.raporlar.html = () => {
  let h = _repHtml();
  if (UI.rep.type === 'hareket') h = h.replace('<span class="fill"></span><button class="btn sm" data-act="pdf">', `<select id="racc" aria-label="Hesap"><option value="">Tüm hesaplar</option>${accs(true).map(a => opt(a.id, a.name, UI.rep.acc)).join('')}</select><span class="fill"></span><button class="btn sm" data-act="pdf">`);
  return h + '<p class="note">PDF, Excel ve CSV dosyaları kişisel finans bilgilerinizi içerir; güvenli bir yerde saklayın.</p>';
};

/* ===================== Ayarlar ===================== */
function resetAll() {
  dlg.innerHTML = `<div class="mh"><h3>Bütün verileri sıfırla</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="mb"><p class="full" style="margin:0">Bu işlem bütün hesap, işlem, bütçe, ödeme, borç, hedef, bordro ve yatırım kayıtlarını <b>kalıcı olarak</b> siler. Önce bir yedek alınır.</p>
    <div class="full row"><button class="btn" data-rb="dl">1) Yedeği indir</button><button class="btn" data-rb="cp">Yedeği kopyala</button><span class="s" id="rbs">${PX.resetBackup ? '✓ Yedek alındı' : 'Yedek henüz alınmadı'}</span></div>
    <div class="fl full"><label for="rsc">2) Onaylamak için SIFIRLA yazın</label><input id="rsc" autocomplete="off"></div><p class="err" id="rse"></p></div>
    <div class="mf"><button class="btn" data-x>Vazgeç</button><button class="btn pri dngb" data-rb="go">Sıfırla</button></div>`;
  dlg.onclick = async e => {
    if (e.target.closest('[data-x]')) return dlg.close();
    const b = e.target.closest('[data-rb]'); if (!b) return;
    if (b.dataset.rb === 'dl') { if (await _download('butcem-yedek-' + T() + '.json', backupText(), 'application/json')) { PX.resetBackup = 1; $('#rbs').textContent = '✓ Yedek indirildi'; } else $('#rbs').textContent = 'İndirilemedi; kopyalamayı deneyin.'; }
    else if (b.dataset.rb === 'cp') { try { await navigator.clipboard.writeText(backupText()); PX.resetBackup = 1; $('#rbs').textContent = '✓ Yedek panoya kopyalandı; bir dosyaya yapıştırıp saklayın.'; } catch { $('#rbs').textContent = 'Kopyalanamadı.'; } }
    else if (b.dataset.rb === 'go') {
      if (!PX.resetBackup) return $('#rse').textContent = 'Önce yedek alın.';
      if ($('#rsc').value.trim().toLocaleUpperCase('tr-TR') !== 'SIFIRLA') return $('#rse').textContent = 'Onay metni hatalı.';
      try { localStorage.setItem('kf_reset_yedek', backupText()); } catch { }
      for (const k of KINDS) for (const x of S[k].slice()) drop(k, x.id);
      const months = [...new Set(S.tx.map(t => F.ym(t.date)))]; S.tx = []; months.forEach(m => persist('txm/' + m));
      S.set = { theme: S.set.theme, appName: S.set.appName, pinHash: S.set.pinHash, pinSalt: S.set.pinSalt, dateFmt: S.set.dateFmt }; persist('set');
      PX.resetBackup = 0; dlg.close(); toast('Bütün veriler silindi. Yedekten geri yükleyebilirsiniz.'); location.hash = 'genel'; changed();
    }
  };
  dlg.onchange = null; dlg.showModal();
}
function setForm() {
  openForm({
    title: 'Genel ayarlar', data: { appName: S.set.appName || '', dateFmt: S.set.dateFmt || 'nokta', remind: (S.set.remindDef || [7, 3, 1, 0]).map(String) },
    fields: [
      { id: 'appName', l: 'Uygulama adı', t: 'text', ph: 'Bütçem' },
      { t: 'info', key: 'cur', html: 'Para birimi: <b>Türk lirası (₺)</b>. Döviz ve altın hesapları Ayarlar › Kurlar ile TL’ye çevrilir.' },
      { id: 'dateFmt', l: 'Tarih biçimi', t: 'select', o: [['nokta', 'GG.AA.YYYY (31.12.2026)'], ['slash', 'GG/AA/YYYY (31/12/2026)']] },
      { id: 'remind', l: 'Yeni ödemeler için varsayılan hatırlatma', t: 'chips', o: [['7', '7 gün önce'], ['3', '3 gün önce'], ['1', '1 gün önce'], ['0', 'Ödeme günü']], full: 1 },
    ],
    onSave: v => { setS({ appName: (v.appName || '').trim().slice(0, 40), dateFmt: v.dateFmt, remindDef: (v.remind || []).map(Number) }); toast('Ayarlar kaydedildi.'); },
  });
}
function catEdit(id, type) {
  const c = F.cats(S, type).find(x => x.id === id) || { name: catName(id) };
  openForm({ title: 'Kategoriyi düzenle', data: { name: c.name }, fields: [{ id: 'name', l: 'Kategori adı', t: 'text', req: 1 }, { t: 'info', key: 'i', html: 'Ad değişikliği geçmiş kayıtları bozmaz; eski kayıtlar yeni adla görünür.' }], onSave: v => { const own = S.cat.find(x => x.id === id); if (own) put('cat', { ...own, name: v.name.trim() }); else setS({ catRename: { ...(S.set.catRename || {}), [id]: v.name.trim() } }); toast('Kategori güncellendi.'); } });
}
catManager = function () {
  const ex = F.cats(S, 'gider'), inc = F.cats(S, 'gelir'), hidden = (S.set.hiddenCats || []), ownArch = S.cat.filter(c => c.del);
  const row = (c, k) => `<div class="it" style="display:block"><div class="row"><b class="fill">${esc(c.name)}</b>${k === 'gider' ? `<label class="s"><input type="checkbox" data-act="essTog" data-id="${esc(c.id)}"${F.catEss(S, c.id) ? ' checked' : ''}> zorunlu</label><button class="btn sm" data-act="subAdd" data-id="${esc(c.id)}">+ Alt</button>` : ''}<button class="btn sm" data-act="catEdit" data-id="${esc(c.id)}" data-k="${k}">Düzenle</button><button class="btn sm" data-act="catDel" data-id="${esc(c.id)}">Arşivle</button></div>${k === 'gider' && c.subs.length ? `<div class="chips" style="margin-top:6px">${c.subs.map(s => `<span class="tag">${esc(s)} <button class="btn ghost sm" style="min-height:20px;padding:0 2px" data-act="subDel" data-id="${esc(c.id)}" data-s="${esc(s)}" aria-label="${esc(s)} kaldır">✕</button></span>`).join('')}</div>` : ''}</div>`;
  return `<details><summary style="cursor:pointer;font-weight:600">Gider kategorileri (${ex.length})</summary>${ex.map(c => row(c, 'gider')).join('')}<button class="btn sm" data-act="catAdd" data-k="gider" style="margin-top:8px">+ Gider kategorisi</button></details>
  <details style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">Gelir kategorileri (${inc.length})</summary>${inc.map(c => row(c, 'gelir')).join('')}<button class="btn sm" data-act="catAdd" data-k="gelir" style="margin-top:8px">+ Gelir kategorisi</button></details>
  ${hidden.length || ownArch.length ? `<p class="note">Arşivdeki kategoriler: ${hidden.map(h => `<button class="btn sm ghost" data-act="catShow" data-id="${esc(h)}">${esc(F.catName(S, h))} ↺</button>`).join('')}${ownArch.map(c => `<button class="btn sm ghost" data-act="restore" data-k="cat" data-id="${esc(c.id)}">${esc(c.name)} ↺</button>`).join('')}</p>` : ''}
  <p class="note">Arşivlenen kategoriler yeni kayıtlarda seçilemez; eski kayıtlar silinmez ve raporlarda görünmeye devam eder.</p>`;
};
ACT.catDel = async e => { const id = e.dataset.id, own = S.cat.find(c => c.id === id); if (!(await confirmBox('Kategori arşivlensin mi?', 'Yeni kayıtlarda görünmez; eski kayıtlar korunur. İstediğiniz zaman geri alabilirsiniz.', 'Arşivle'))) return; if (own) put('cat', { ...own, del: Date.now() }); else setS({ hiddenCats: [...new Set((S.set.hiddenCats || []).concat(id))] }); changed(); };
Object.assign(ACT, {
  catEdit: e => catEdit(e.dataset.id, e.dataset.k), setForm: () => setForm(), pin: () => pinForm(!!S.set.pinHash), lockNow: () => { PX.unlocked = false; render(); },
  resetAll: () => resetAll(), theme: e => { setS({ theme: e.dataset.k }); changed(); },
  d2: e => { const id = e.dataset.id, cur = dash2(); setS({ dash2: e.checked ? DASH2.map(d => d[0]).filter(x => cur.includes(x) || x === id) : cur.filter(x => x !== id) }); changed(); },
  d2def: () => { setS({ dash2: null }); changed(); },
});
document.addEventListener('change', e => { if (e.target.matches('[data-act=d2]')) ACT.d2({ dataset: e.target.dataset, checked: e.target.checked }); });
const _ayar2 = P.ayarlar.html;
const swapCard = (h, title, html) => h.replace(new RegExp('<section class="card c6"><h2>' + title + '[\\s\\S]*?</section>'), html);
P.ayarlar.html = () => {
  let h = _ayar2();
  const th = S.set.theme || 'acik';
  h = swapCard(h, 'Görünüm', card('Genel', `<div class="row"><span class="fill">Tema</span><div class="seg">${[['acik', 'Açık (varsayılan)'], ['koyu', 'Koyu'], ['sistem', 'Sistem']].map(([k, l]) => `<button data-act="theme" data-k="${k}" class="${th === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>${kv('Uygulama adı', esc(appName()))}${kv('Para birimi', 'Türk lirası (₺)')}${kv('Tarih biçimi', S.set.dateFmt === 'slash' ? 'GG/AA/YYYY' : 'GG.AA.YYYY')}${kv('Varsayılan hatırlatma', (S.set.remindDef || [7, 3, 1, 0]).map(d => d ? d + ' gün önce' : 'ödeme günü').join(', '))}<div class="row" style="margin-top:10px"><button class="btn sm" data-act="setForm">Düzenle</button></div>`, 'c6'));
  h = swapCard(h, 'Uyarılar', card('Bütçe ve hatırlatmalar', `<p style="margin-top:0">Bütçe kullanımında %70, %90 ve %100 eşiklerinde uygulama içinde bilgi verilir. Bütçe dönemi ${S.set.budDay > 1 ? 'her ayın ' + S.set.budDay + '. günü' : 'ay başında'} başlar.</p><div class="row"><button class="btn sm" data-act="budTot">Bütçe dönemini ayarla</button></div><p class="note">Ödeme hatırlatmaları Genel Bakış’ta, Takvim’de ve menüde gösterilir. Uygulama kapalıyken telefon veya bilgisayar bildirimi gönderilemez.</p>`, 'c6'));
  h = swapCard(h, 'Genel bakış düzeni', card('Genel Bakış kartları', `<div class="list">${DASH2.map(([id, l]) => `<label class="ord"><input type="checkbox" data-act="d2" data-id="${id}"${dash2().includes(id) ? ' checked' : ''}> <span class="fill">${esc(l)}</span></label>`).join('')}</div><button class="btn sm" data-act="d2def" style="margin-top:8px">Varsayılan sade görünüm</button>`, 'c6'));
  h = h.replace(/<\/div>\s*$/, '') + card('Güvenlik', `${kv('Uygulama kilidi', S.set.pinHash ? '<span class="pos">Açık</span>' : 'Kapalı')}<div class="row" style="margin:8px 0"><button class="btn sm" data-act="pin">${S.set.pinHash ? 'PIN’i değiştir / kaldır' : 'PIN belirle'}</button>${S.set.pinHash ? '<button class="btn sm" data-act="lockNow">Şimdi kilitle</button>' : ''}</div><p class="note">PIN bir ekran kilididir, verileri şifrelemez. PIN yalnızca karma (SHA-256) olarak saklanır. Banka şifresi, kart numarası, kart PIN’i ve internet bankacılığı bilgileri hiçbir yerde istenmez ve saklanmaz.</p>`, 'c6')
    + card('Gizlilik ve depolama', `<p style="margin-top:0">${Store.mode === 'bulut' ? 'Verileriniz claude.ai hesabınıza bağlı, yalnızca sizin erişebildiğiniz özel bir alanda saklanır ve bu uygulamayı açtığınız cihazlar arasında eşitlenir. Ayrıca bu tarayıcıda bir önbellek kopyası tutulur.' : 'Bulut eşitlemesi şu anda yok: veriler yalnızca bu tarayıcının yerel deposunda. Tarayıcı verilerini temizlerseniz kaybolur; düzenli yedek alın.'}</p>${kv('Durum', esc(syncText()))}${kv('Kayıt sayısı', live('tx').length.toLocaleString('tr-TR') + ' işlem, ' + live('acc').length + ' hesap')}<p class="note">Bordro ve fiş okuma, asistan ve fiyat araması için seçtiğiniz belge veya sorular Claude’a gönderilir; bunlar yalnızca siz düğmeye bastığınızda olur. Dışa aktarılan dosyalar hassas bilgi içerir.</p>`, 'c6')
    + card('Tam sıfırlama', `<p style="margin-top:0">Bütün kayıtları silip uygulamayı ilk haline döndürür. Önce yedek alınması zorunludur.</p><button class="btn sm dng" data-act="resetAll">Bütün verileri sıfırla…</button>`, 'c6')
    + (S.set.lastImport ? card('Son CSV içe aktarımı', `<p style="margin-top:0">${esc(S.set.lastImport.name || '')} · ${S.set.lastImport.n} kayıt · ${new Date(S.set.lastImport.at).toLocaleString('tr-TR')}</p><button class="btn sm dng" data-act="csvUndo">Geri al</button>`, 'c6') : '') + '</div>';
  return h;
};

/* ===================== Başlat ===================== */
if (hot) { try { hot.snapshot(() => ({ ym: UI.ym, gran: UI.gran, ptab: UI.ptab, hz: UI.hz, rep: UI.rep, f: UI.f, accOpen: UI.accOpen, mtab: UI.mtab, ty: UI.ty, dp: UI.dp, dm: UI.dm, tf: UI.tf, cal: UI.cal, calv: UI.calv, unl: PX.unlocked })); hot.ready(d => { if (d) { Object.assign(UI, d); PX.unlocked = d.unl; } render(); }); } catch { } }
render();
connect();
