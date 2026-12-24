/* Bütçem · finansal kontrol merkezi
   14 bölümlü menü, yeni Genel Bakış, Kredi Kartlarım, Varlıklarım ve Borçlarım, Finansal Analiz.
   premium.js'ten sonra, pwa.js'ten önce yüklenir. */

/* ===================== Menü ===================== */
NAV.length = 0;
NAV.push(
  ['genel', 'Genel Bakış'], ['gelirler', 'Gelirler'], ['giderler', 'Giderler'], ['butce', 'Bütçe Planım'],
  ['hesaplar', 'Hesaplarım'], ['takvim', 'Ödemelerim'], ['kartlar', 'Kredi Kartlarım'], ['belgeler', 'Belgelerim ve Ekstrelerim'],
  ['yatirimlar', 'Yatırımlarım'], ['borclar', 'Varlıklarım ve Borçlarım'], ['analiz', 'Finansal Analiz'], ['raporlar', 'Raporlar'],
  ['hedefler', 'Hedeflerim'], ['ayarlar', 'Ayarlar']);
MORE.length = 0;
MORE.push(['islemler', 'Tüm işlemler'], ['maas', 'Maaş ve bordro'], ['odemeler', 'Ödeme planları ve nakit akışı'], ['asistan', 'Asistan']);
Object.assign(NICON, {
  gelirler: 'M12 19V5M5 12l7-7 7 7', giderler: 'M12 5v14M5 12l7 7 7-7', kartlar: 'M3 6h18v12H3zM3 10h18M7 15h4',
  belgeler: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6', borclar: 'M12 3l9 4-9 4-9-4zM3 12l9 4 9-4M3 17l9 4 9-4',
  analiz: 'M4 19h16M7 15l3-4 3 2 4-6', hedefler: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', takvim: 'M7 3v4M17 3v4M4 8h16v12H4z',
});
const navOn = () => NAV.filter(([k]) => P[k]);
nav = function () {
  const n = reminders().filter(r => r.level !== 'yaklasan').length, r = UI.route;
  const link = ([k, l]) => `<a href="#${k}" class="${r === k ? 'on' : ''}"${r === k ? ' aria-current="page"' : ''}>${svg(NICON[k] || NICON.more)}<span>${l}</span>${k === 'takvim' && n ? `<b>${n}</b>` : ''}</a>`;
  const more = MORE.filter(([k]) => P[k]), moreOpen = more.some(([k]) => k === r);
  $('#side').innerHTML = `<div class="brand"><img src="icons/icon-192.png" alt="" width="28" height="28">${esc(appName())}</div>` + navOn().map(link).join('') +
    `<details class="more"${moreOpen ? ' open' : ''}><summary>${svg(NICON.more)}<span>Diğer</span></summary>${more.map(([k, l]) => `<a href="#${k}" class="${r === k ? 'on' : ''}">${l}</a>`).join('')}</details>`;
  const b = (k, l) => `<a href="#${k}" class="${r === k ? 'on' : ''}">${svg(NICON[k])}${l}</a>`;
  const main = ['genel', 'giderler', 'takvim'];
  $('#bot').innerHTML = b('genel', 'Genel') + b('giderler', 'Giderler') + `<button class="plus" data-act="quick" aria-label="Hızlı işlem ekle"><span>+</span></button>` + b('takvim', 'Ödemeler' + (n ? ` (${n})` : '')) + `<button data-act="menu" class="${main.includes(r) ? '' : 'on'}">${svg(NICON.more)}Menü</button>`;
};
ACT.menu = () => {
  const g = (t, a) => `<h4 class="mgh">${t}</h4><div class="menu-grid">${a.map(([k, l]) => `<a href="#${k}" class="${UI.route === k ? 'on' : ''}">${svg(NICON[k] || NICON.more)}<span>${l}</span></a>`).join('')}</div>`;
  dlg.innerHTML = `<div class="mh"><h3>Menü</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div>${g('Bölümler', navOn())}${g('Diğer', MORE.filter(([k]) => P[k]))}`;
  dlg.onclick = e => { if (e.target.closest('[data-x]') || e.target.closest('a')) dlg.close(); };
  dlg.showModal();
};
P.butce.t = 'Bütçe Planım'; P.takvim.t = 'Ödemelerim'; P.borclar.t = 'Varlıklarım ve Borçlarım'; P.hedefler.t = 'Hedeflerim'; P.yatirimlar.t = 'Yatırımlarım'; P.hesaplar.t = 'Hesaplarım';
P.islemler.t = 'Tüm işlemler'; P.odemeler.t = 'Ödeme planları ve nakit akışı';
{ const tt = P.takvim.top; P.takvim.top = () => tt() + `<a class="btn" href="#odemeler">Ödeme planları</a><button class="btn pri" data-act="newPay">+ Ödeme</button>`; }
if (!ACT.newPay) ACT.newPay = () => payForm();

/* ===================== Ortak yardımcılar ===================== */
const pctOf = (a, b) => (b ? F.pct(a, b) : 0);
const chg = (cur, prev, inverse) => {
  if (!prev) return '<span class="mut">—</span>';
  const p = F.pct(cur - prev, Math.abs(prev)), good = inverse ? p <= 0 : p >= 0;
  return `<span class="${p === 0 ? 'mut' : good ? 'pos' : 'neg'}">${p > 0 ? '▲' : p < 0 ? '▼' : ''} ${pctTxt(Math.abs(p))}</span>`;
};
const round100 = x => Math.round(x / 10000) * 10000; // kuruş: 100 TL'ye yuvarla
const MONEY0 = v => F.fmt(v, 'TRY').replace(/,\d\d(?=\s*₺)/, '');

/* ===================== Dönem ===================== */
const DPER2 = { ay: 'Aylık', ay3: '3 ay', ay6: '6 ay', yil: 'Yıllık', ozel: 'Özel' };
if (!DPER2[UI.dp]) UI.dp = 'ay';
function dashPeriod() {
  const t = T(), cm = F.ym(t);
  let from, to, n = 1;
  switch (UI.dp) {
    case 'ay3': n = 3; break;
    case 'ay6': n = 6; break;
    case 'yil': n = 12; break;
  }
  if (UI.dp === 'ozel') { from = UI.dfrom || cm + '-01'; to = UI.dto || t; if (to < from) [from, to] = [to, from]; const len = F.diffDays(from, to) + 1; return { from, to, pto: F.addDays(from, -1), pfrom: F.addDays(from, -len), label: F.fmtDate(from) + ' – ' + F.fmtDate(to) }; }
  from = F.ymAdd(cm, -(n - 1)) + '-01'; to = F.ymEnd(cm);
  return { from, to, pfrom: F.ymAdd(cm, -(2 * n - 1)) + '-01', pto: F.ymEnd(F.ymAdd(cm, -n)), label: n === 1 ? F.ymLabel(cm) : 'Son ' + n + ' ay' };
}

/* ===================== Değerlendirme (kural tabanlı) ===================== */
function insights(today = T()) {
  const out = [], av = F.averages(S, today, 6);
  if (!av) return { list: [], note: 'Değerlendirme için en az bir tamamlanmış ayın kaydı gerekiyor.' };
  if (av.inc) out.push({ k: av.rate >= 10 ? 'p' : av.rate >= 0 ? 'w' : 'n', t: `Son ${av.n} ayda aylık ortalama gelirin ${M(av.inc)}, giderin ${M(av.exp)}. Gelirinin <b>${pctTxt(av.rate)}</b> kadarını biriktiriyorsun (aylık ortalama ${M(av.net)}).` });
  const tr = F.catTrends(S, today).filter(x => x.prev >= 50000 && x.pct !== null && x.pct >= 10);
  if (tr[0]) {
    const x = tr[0], save = Math.max(10000, round100(x.cur * 0.2));
    out.push({ k: 'w', t: `Son üç ayda <b>${esc(catName(x.cat))}</b> harcamaların önceki üç aya göre <b>${pctTxt(Math.round(x.pct))}</b> arttı. Aylık ortalaman ${MONEY0(x.cur)} oldu. Bu kategoride aylık ${MONEY0(save)} tasarruf sağlarsan yılda ${MONEY0(save * 12)} birikim oluşturabilirsin.` });
  }
  const dn = F.catTrends(S, today).filter(x => x.prev >= 50000 && x.pct !== null && x.pct <= -10).sort((a, b) => a.diff - b.diff);
  if (dn[0]) out.push({ k: 'p', t: `${esc(catName(dn[0].cat))} harcamaların son üç ayda ${pctTxt(Math.round(-dn[0].pct))} azaldı (aylık ${MONEY0(dn[0].prev)} → ${MONEY0(dn[0].cur)}).` });
  const rec = F.recurring(S, today);
  if (rec.length) { const sum = rec.reduce((a, r) => a + r.avg, 0); out.push({ k: '', t: `${rec.length} tekrarlayan harcama buldum (kira, fatura, abonelik vb.); aylık toplam yaklaşık ${MONEY0(sum)}. Kullanmadıklarını <a href="#analiz">Finansal Analiz</a> sayfasından gözden geçirebilirsin.` }); }
  const cards = accs().filter(a => a.type === 'kk').map(a => F.card(S, a, today)), debt = cards.reduce((a, c) => a + c.total, 0), fut = cards.reduce((a, c) => a + (c.instLeft || 0), 0);
  if (debt && av.inc) out.push({ k: debt > av.inc ? 'n' : '', t: `Kredi kartı borcun ${M(debt)}; bu, aylık ortalama gelirinin ${pctTxt(pctOf(debt, av.inc))} kadarı.${fut ? ' Bunun ' + M(fut) + ' kadarı gelecek ekstrelere yansıyacak taksitler.' : ''}` });
  const over = F.budget2(S, F.ym(today)).filter(b => b.status === 'asildi' || b.status === 'yakin');
  if (over.length) out.push({ k: 'n', t: `Bu ay ${over.length} bütçe sınırına yaklaştı veya aştı: ${over.slice(0, 3).map(b => esc(b.b.total ? 'Toplam bütçe' : catName(b.b.cat))).join(', ')}.` });
  return { list: out, note: 'Bu değerlendirme yalnızca kayıtlarındaki rakamlardan hesaplanır; tahminler kesin sonuç değildir ve yatırım tavsiyesi içermez.' };
}
const insightHtml = ins => ins.list.length ? `<ul class="ins">${ins.list.map(i => `<li class="${i.k}">${i.t}</li>`).join('')}</ul><p class="note">${ins.note}</p>` : `<p class="empty">${ins.note || 'Yeterli veri yok.'}</p>`;

/* ===================== Genel Bakış ===================== */
UI.dm = UI.dm || 6;
P.genel = {
  t: 'Genel Bakış',
  top: () => `<div class="seg" role="group" aria-label="Dönem">${Object.entries(DPER2).map(([k, l]) => `<button data-act="dp" data-k="${k}" class="${UI.dp === k ? 'on' : ''}">${l}</button>`).join('')}</div>${UI.dp === 'ozel' ? `<input type="date" id="dfrom" value="${esc(dashPeriod().from)}" aria-label="Başlangıç" class="din"><input type="date" id="dto" value="${esc(dashPeriod().to)}" aria-label="Bitiş" class="din">` : ''}`,
  html() {
    if (!live('acc').length) return welcome();
    const t = T(), per = dashPeriod(), s = F.summary(S, t), fl = F.flows(S, per.from, per.to), pf = F.flows(S, per.pfrom, per.pto);
    const ft = F.firstTx(S), hasPrev = !!ft && ft <= F.addDays(per.pfrom, 7) && live('tx').some(x => x.date >= per.pfrom && x.date <= per.pto), pv = (a, b, inv) => hasPrev ? chg(a, b, inv) : '';
    const pfv = F.portfolio(S, t);
    let h = `<section class="kpi7" aria-label="Finansal özet">
      <div class="kx hero2"><div class="lbl">Net servetim</div><div class="hval">${M(s.net)}</div><div class="s">Varlıklar − borçlar${s.missing.length ? ` · <span class="wrn">kur girilmemiş: ${esc(s.missing.join(', '))}</span>` : ''}</div></div>
      <a class="kx" href="#borclar"><div class="lbl">Toplam varlıklarım</div><div class="mid">${M(s.assets)}</div></a>
      <a class="kx" href="#borclar"><div class="lbl">Toplam borçlarım</div><div class="mid neg">${M(s.liabilities)}</div></a>
      <a class="kx" href="#yatirimlar"><div class="lbl">Yatırım portföyüm</div><div class="mid">${M(pfv.value)}</div>${pfv.cost ? `<div class="s ${sgn(pfv.unrealized)}">${F.fmt(pfv.unrealized, 'TRY', { sign: 1 })}</div>` : ''}</a>
      <a class="kx" href="#gelirler"><div class="lbl">Gelir · ${esc(per.label)}</div><div class="mid pos">${M(fl.inc)}</div><div class="s">${pv(fl.inc, pf.inc)}</div></a>
      <a class="kx" href="#giderler"><div class="lbl">Gider · ${esc(per.label)}</div><div class="mid neg">${M(fl.exp)}</div><div class="s">${pv(fl.exp, pf.exp, 1)}</div></a>
      <div class="kx"><div class="lbl">Kalan param</div><div class="mid ${sgn(fl.net)}">${F.fmt(fl.net, 'TRY', { sign: 1 })}</div><div class="s">${fl.inc ? 'Tasarruf oranı ' + pctTxt(fl.rate) : 'Bu dönemde gelir yok'}</div></div>
    </section>
    <p class="note" style="margin:6px 2px 14px">${esc(F.fmtDate(per.from))} – ${esc(F.fmtDate(per.to))}${hasPrev ? ` · değişim, önceki döneme (${F.fmtDate(per.pfrom)} – ${F.fmtDate(per.pto)}) göre` : ' · önceki dönemde kayıt olmadığı için değişim gösterilmiyor'}. Transferler ve kredi kartı ödemeleri gelir veya gider sayılmaz.</p>`;
    const months = dashMonths(), mon = months.map(m => F.flows(S, m + '-01', F.ymEnd(m))), any = mon.some(x => x.inc || x.exp);
    const mseg = `<span class="seg">${[6, 12].map(n => `<button data-act="dm" data-k="${n}" class="${UI.dm === n ? 'on' : ''}">${n} ay</button>`).join('')}</span>`;
    h += '<div class="grid">';
    h += card('Gelir ve gider', any ? '<div class="chart"><canvas id="dGG"></canvas></div>' : '<p class="empty">Bu aralıkta gelir veya gider kaydı yok.</p>', 'c8', mseg);
    h += card('Aylık tasarruf oranı', any ? '<div class="chart"><canvas id="dRate"></canvas></div><p class="note">(Gelir − gider) / gelir. Gelirin olmadığı aylar boş.</p>' : '<p class="empty">Grafik için kayıt yok.</p>', 'c4');
    const cats = Object.entries(fl.byCat).sort((a, b) => b[1].total - a[1].total), incs = Object.entries(fl.incCat).sort((a, b) => b[1] - a[1]);
    h += card('Gider dağılımı · ' + esc(per.label), cats.length ? `<div class="chart s"><canvas id="dCat"></canvas></div>` : '<p class="empty">Bu dönemde gider yok.</p>', 'c4');
    h += card('Gelir dağılımı · ' + esc(per.label), incs.length ? incs.map(([c, v]) => `<div class="it"><span class="dot" style="background:var(--pos)"></span><span class="fill">${esc(catName(c))}</span><span class="s">${pctTxt(pctOf(v, fl.inc))}</span><b class="a">${M(v)}</b></div>`).join('') : '<p class="empty">Bu dönemde gelir yok.</p>', 'c4');
    const ptot = Object.fromEntries(Object.entries(pf.byCat).map(([c, o]) => [c, o.total]));
    h += card('En çok harcadığım kategoriler', cats.length ? cats.slice(0, 6).map(([c, o]) => `<a class="it click" href="#islemler" data-act="goTxCat" data-id="${esc(c)}" style="display:block"><div class="row"><span class="fill t">${esc(catName(c))}</span>${hasPrev ? `<span class="s">${chg(o.total, ptot[c] || 0, 1)}</span>` : ''}<b>${M(o.total)}</b></div>${bar(pctOf(o.total, cats[0][1].total))}</a>`).join('') : '<p class="empty">Gider kaydı yok.</p>', 'c4');
    const row = (l, a, b, inv, fmt = M) => `<tr><td>${l}</td><td class="r">${fmt(a)}</td><td class="r">${hasPrev ? fmt(b) : '—'}</td><td class="r">${hasPrev ? chg(a, b, inv) : '—'}</td></tr>`;
    h += card('Geçmiş dönemle karşılaştırma', `<div class="scroll"><table><thead><tr><th></th><th class="r">${esc(per.label)}</th><th class="r">Önceki dönem</th><th class="r">Değişim</th></tr></thead><tbody>${row('Gelir', fl.inc, pf.inc)}${row('Gider', fl.exp, pf.exp, 1)}${row('Kalan', fl.net, pf.net)}<tr><td>Tasarruf oranı</td><td class="r">${fl.inc ? pctTxt(fl.rate) : '—'}</td><td class="r">${hasPrev && pf.inc ? pctTxt(pf.rate) : '—'}</td><td class="r">${hasPrev && fl.inc && pf.inc ? `<span class="${fl.rate >= pf.rate ? 'pos' : 'neg'}">${fl.rate >= pf.rate ? '+' : '−'}${(Math.round(Math.abs(fl.rate - pf.rate) * 10) / 10).toLocaleString('tr-TR')} puan</span>` : '—'}</td></tr></tbody></table></div>`, 'c6');
    const up = allPays().filter(p => p.due && p.due <= F.addDays(t, 30)).sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 5);
    h += card('Yaklaşan ödemeler', up.length ? payList(up) : '<p class="empty">30 gün içinde planlanmış ödeme yok.</p>', 'c6', '<a href="#takvim">Tümü</a>');
    const cs = accs().filter(a => a.type === 'kk');
    h += card('Kredi kartı borçları', cs.length ? cs.map(a => { const c = F.card(S, a, t); return `<a class="it click" href="#kartlar"><div class="fill"><div class="t">${esc(a.name)}</div><div class="s">Ekstre ${M(c.stmtLeft)} · son ödeme ${c.due ? F.fmtDate(c.due) : '—'}${c.instLeft ? ' · gelecek taksit ' + M(c.instLeft) : ''}</div></div><div class="a neg">${M(c.total)}</div></a>`; }).join('') : '<p class="empty">Kredi kartı eklenmemiş. <a href="#kartlar">Kart ekleyin</a>.</p>', 'c6', '<a href="#kartlar">Kartlarım</a>');
    const recent = live('tx').slice().sort(txCmp).slice(0, 6);
    h += card('Son işlemler', recent.length ? txList(recent) : '<p class="empty">Henüz işlem yok.</p>', 'c6', '<a href="#islemler">Tümü</a>');
    h += card('Yatırım performansı', pfv.ps.length ? `<div class="big">${M(pfv.value)}</div>${kv('Toplam maliyet', M(pfv.cost))}${kv('Kâr / zarar', `<span class="${sgn(pfv.unrealized)}">${F.fmt(pfv.unrealized, 'TRY', { sign: 1 })} (${pctTxt(pfv.upct)})</span>`)}${kv('Gerçekleşen kâr', F.fmt(pfv.realized, 'TRY', { sign: 1 }))}` : '<p class="empty">Yatırım eklenmemiş. <a href="#yatirimlar">Yatırım ekleyin</a>.</p>', 'c6', '<a href="#yatirimlar">Detay</a>');
    const gs = live('goal');
    h += card('Finansal hedeflerim', gs.length ? gs.slice(0, 4).map(g => { const e = F.goalEta(g, t); return `<div class="it" style="display:block"><div class="row"><span class="t fill">${esc(g.name)}</span><span class="s">${M(e.saved)} / ${M(g.target)}</span></div>${bar(e.pct, 'p')}<div class="s">${pctTxt(e.pct)}${e.eta && e.pct < 100 ? ' · tahmini ' + F.fmtDate(e.eta) : ''}</div></div>`; }).join('') : '<p class="empty">Hedef yok. <a href="#hedefler">Hedef ekleyin</a>.</p>', 'c6', '<a href="#hedefler">Tümü</a>');
    h += card('Finansal değerlendirme', insightHtml(insights(t)), 'c12', '<a href="#analiz">Analiz</a>');
    return h + '</div>';
  },
  after() {
    if (!live('acc').length) return;
    const months = dashMonths(), mon = months.map(m => F.flows(S, m + '-01', F.ymEnd(m))), labels = months.map(m => F.ymLabel(m, 1));
    const pos = cssColor('--pos'), neg = cssColor('--neg'), acc = cssColor('--acc');
    chart('dGG', { type: 'bar', data: { labels, datasets: [{ label: 'Gelir', data: mon.map(x => tl(x.inc)), backgroundColor: pos, borderRadius: 3 }, { label: 'Gider', data: mon.map(x => tl(x.exp)), backgroundColor: neg, borderRadius: 3 }] } });
    chart('dRate', { type: 'line', data: { labels, datasets: [{ label: 'Tasarruf oranı %', data: mon.map(x => x.inc ? Math.round(x.rate * 10) / 10 : null), borderColor: acc, backgroundColor: acc, tension: .25, spanGaps: false, pointRadius: 3 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: v => '%' + v } } } } });
    const per = dashPeriod(), fl = F.flows(S, per.from, per.to), cats = Object.entries(fl.byCat).sort((a, b) => b[1].total - a[1].total);
    if (cats.length) chart('dCat', { type: 'doughnut', data: { labels: cats.map(([c]) => catName(c)), datasets: [{ data: cats.map(([, o]) => tl(o.total)), backgroundColor: cats.map(([c]) => catColor(c)), borderWidth: 0 }] }, options: { cutout: '62%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } } }, onClick: (e, els) => { if (els.length) goTxCat(cats[els[0].index][0]); } } });
  },
};
ACT.dp = e => { UI.dp = e.dataset.k; render(); };

/* ===================== Kredi Kartlarım ===================== */
P.kartlar = {
  t: 'Kredi Kartlarım',
  top: () => `<button class="btn" data-act="newTx" data-k="gider">− Kart harcaması</button><button class="btn pri" data-act="newAcc" data-k="kk">+ Kredi kartı</button>`,
  html() {
    const t = T(), cs = accs().filter(a => a.type === 'kk');
    if (!cs.length) return `<section class="card"><p class="empty">Henüz kredi kartı yok. “+ Kredi kartı” ile banka, limit, ekstre kesim ve son ödeme günlerini girin. Kart numarası veya şifre istenmez.</p></section>`;
    const C = cs.map(a => ({ a, c: F.card(S, a, t) }));
    const sum = k => C.reduce((s, x) => s + (x.c[k] || 0), 0);
    let h = `<div class="kpis"><div><div class="lbl">Toplam kart borcu</div><div class="big neg">${M(sum('total'))}</div></div><div><div class="lbl">Ödenecek ekstre borcu</div><div class="big">${M(sum('stmtLeft'))}</div></div><div><div class="lbl">Toplam limit / kullanılabilir</div><div class="mid">${M(sum('limit'))} / ${M(sum('avail'))}</div></div><div><div class="lbl">Gelecek ekstrelere yansıyacak taksit</div><div class="big">${M(sum('instLeft'))}</div></div></div><div class="grid" style="margin-top:14px">`;
    for (const { a, c } of C) {
      const use = pctOf(c.total, c.limit), days = c.due ? F.diffDays(t, c.due) : null;
      h += `<section class="card c6 kcard"><div class="row"><div class="fill"><div class="lbl">${esc(a.bank || 'Banka girilmemiş')}</div><div class="mid">${esc(a.name)}</div></div><button class="btn sm" data-act="accEdit" data-id="${esc(a.id)}">Düzenle</button><button class="btn sm pri" data-act="cardPay" data-id="${esc(a.id)}">Borç öde</button></div>
        <div class="row" style="margin:10px 0 4px"><span class="fill lbl">Limit kullanımı</span><span class="s">${M(c.total)} / ${M(c.limit)}</span></div>${bar(use, use > 90 ? 'n' : use > 70 ? 'w' : '')}
        <div class="split" style="margin-top:10px">${kv('Güncel borç', M(c.total), 'neg')}${kv('Kullanılabilir limit', M(c.avail))}${kv('Ekstre borcu', M(c.stmt))}${kv('Kalan ekstre borcu', M(c.stmtLeft))}${kv('Asgari ödeme', M(c.minLeft) + (c.minLeft !== c.min ? ' <span class="mut">(' + M(c.min) + ')</span>' : ''))}${kv('Son ödeme', c.due ? F.fmtDate(c.due) + (days !== null && c.stmtLeft ? ` <span class="tag ${days < 0 ? 'n' : days <= 3 ? 'w' : ''}">${days < 0 ? -days + ' gün geçti' : days + ' gün'}</span>` : '') : '—')}${kv('Ekstre kesim', c.cut ? F.fmtDate(c.cut) + ' (her ayın ' + a.cutDay + '. günü)' : '—')}${kv('Dönem içi harcama', M(c.spendSince))}</div>
        ${c.instItems.filter(i => i.left > 0).length ? `<h2 style="margin-top:14px">Taksitli alışverişler</h2>${c.instItems.filter(i => i.left > 0).map(i => `<div class="it"><div class="fill"><div class="t">${esc(i.t.desc || catName(i.t.cat))}</div><div class="s">${F.fmtDate(i.t.date)} · ${i.stmt ? 'aylık ' + M(i.t.amt) + ' (ekstreden)' : M(i.t.amt)} · ${i.billed}/${i.n} taksit yansıdı</div></div><div class="a">${M(i.left)}<div class="s">kalan</div></div></div>`).join('')}` : ''}
      </section>`;
    }
    h += '</div>';
    const fut = {}; for (const { c } of C) for (const f of c.instFuture) { const m = f.cut.slice(0, 7); fut[m] = (fut[m] || 0) + f.amt; }
    const fm = Object.keys(fut).sort().slice(0, 12);
    h += `<div class="grid" style="margin-top:14px">${card('Gelecek aylara yansıyacak taksitler', fm.length ? `<div class="chart s"><canvas id="kFut"></canvas></div><div class="scroll"><table><thead><tr><th>Ekstre ayı</th><th class="r">Taksit toplamı</th></tr></thead><tbody>${fm.map(m => `<tr><td>${esc(F.ymLabel(m))}</td><td class="r">${M(fut[m])}</td></tr>`).join('')}</tbody></table></div><p class="note">Taksitli harcamalar kart borcuna (limite) tamamen yansır; ekstreye her ay bir taksit girer.</p>` : '<p class="empty">Taksitli alışveriş yok. Kart harcaması eklerken “Taksit sayısı” girerseniz burada görünür.</p>', 'c12')}</div>`;
    PX.kFut = fm.map(m => [m, fut[m]]);
    return h;
  },
  after() { if (PX.kFut && PX.kFut.length && $('#kFut')) chart('kFut', { type: 'bar', data: { labels: PX.kFut.map(([m]) => F.ymLabel(m, 1)), datasets: [{ label: 'Taksit', data: PX.kFut.map(([, v]) => tl(v)), backgroundColor: cssColor('--acc'), borderRadius: 3 }] }, options: { plugins: { legend: { display: false } } } }); },
};

/* ===================== Varlıklarım ve Borçlarım ===================== */
{
  const base = P.borclar.html;
  P.borclar.html = function () {
    const t = T(), s = F.summary(S, t), pfv = F.portfolio(S, t), groups = {};
    for (const x of s.per) { if (x.a.type === 'kk') { if (x.tl > 0) groups.kk = (groups.kk || 0) + x.tl; continue; } groups[x.a.type] = (groups[x.a.type] || 0) + x.tl; }
    const rows = Object.entries(groups).filter(([, v]) => v).map(([k, v]) => [F.ACCT[k] || k, v]);
    if (pfv.value) rows.push(['Yatırımlar', pfv.value]);
    if (s.recv) rows.push(['Alacaklar', s.recv]);
    rows.sort((a, b) => b[1] - a[1]);
    const head = `<div class="kpis"><div><div class="lbl">Toplam varlıklarım</div><div class="big">${M(s.assets)}</div></div><div><div class="lbl">Toplam borçlarım</div><div class="big neg">${M(s.liabilities)}</div></div><div><div class="lbl">Net servetim</div><div class="big ${sgn(s.net)}">${M(s.net)}</div></div><div><div class="lbl">Harcanabilir nakit</div><div class="big">${M(s.liquid)}</div></div></div>
      <div class="grid" style="margin:14px 0">${card('Varlıklarım', rows.length ? rows.map(([l, v]) => `<div class="it" style="display:block"><div class="row"><span class="fill t">${esc(l)}</span><span class="s">${pctTxt(pctOf(v, s.assets))}</span><b>${M(v)}</b></div>${bar(pctOf(v, s.assets), 'p')}</div>`).join('') : '<p class="empty">Varlık yok.</p>', 'c6')}${card('Borçlarım', `${kv('Kredi kartları', M(s.cards), 'neg')}${kv('Krediler ve diğer borçlar', M(s.loans), 'neg')}${kv('Toplam', M(s.liabilities), 'neg')}<p class="note">Borç / varlık oranı: ${s.assets ? pctTxt(pctOf(s.liabilities, s.assets)) : '—'}</p>`, 'c6')}${card('Net servet (12 ay)', '<div class="chart s"><canvas id="vNet"></canvas></div>', 'c12')}</div>`;
    return head + base.call(this);
  };
  const baseAfter = P.borclar.after;
  P.borclar.after = function () {
    baseAfter && baseAfter.call(this);
    if (!$('#vNet')) return; const cm = F.ym(T()), ms = []; for (let i = 11; i >= 0; i--) ms.push(F.ymAdd(cm, -i));
    const v = ms.map(m => F.summary(S, F.ymEnd(m) > T() ? T() : F.ymEnd(m)));
    chart('vNet', { type: 'line', data: { labels: ms.map(m => F.ymLabel(m, 1)), datasets: [{ label: 'Varlık', data: v.map(x => tl(x.assets)), borderColor: cssColor('--pos'), backgroundColor: cssColor('--pos'), tension: .2 }, { label: 'Borç', data: v.map(x => tl(x.liabilities)), borderColor: cssColor('--neg'), backgroundColor: cssColor('--neg'), tension: .2 }, { label: 'Net servet', data: v.map(x => tl(x.net)), borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), tension: .2, borderWidth: 3 }] } });
  };
}

/* ===================== Finansal Analiz ===================== */
P.analiz = {
  t: 'Finansal Analiz',
  html() {
    const t = T(), av = F.averages(S, t, 12);
    if (!av) return `<section class="card"><p class="empty">Analiz için en az bir tamamlanmış ayın gelir ve gider kaydı gerekiyor. Belgelerim bölümünden geçmiş ekstrelerinizi yükleyerek başlayabilirsiniz.</p></section>`;
    const ins = insights(t), tr = F.catTrends(S, t), rec = F.recurring(S, t), ol = F.outlook(S, t, 3);
    const hi = av.months.reduce((a, b) => b.exp > a.exp ? b : a), lo = av.months.filter(x => x.exp).reduce((a, b) => b.exp < a.exp ? b : a, hi);
    let h = `<div class="kpis"><div><div class="lbl">Aylık ortalama gelir</div><div class="big pos">${M(av.inc)}</div></div><div><div class="lbl">Aylık ortalama gider</div><div class="big neg">${M(av.exp)}</div></div><div><div class="lbl">Aylık ortalama tasarruf</div><div class="big ${sgn(av.net)}">${M(av.net)}</div></div><div><div class="lbl">Gelirin harcanan payı</div><div class="big">${av.inc ? pctTxt(pctOf(av.exp, av.inc)) : '—'}</div></div></div>
      <p class="note" style="margin:6px 2px 14px">Son ${av.n} tamamlanmış aya göre (${F.ymLabel(av.months[0].ym)} – ${F.ymLabel(av.months[av.months.length - 1].ym)}). İçinde bulunulan ay eksik olduğu için dahil değil.</p><div class="grid">`;
    h += card('Değerlendirme', insightHtml(ins), 'c12');
    h += card('Aylık gelir, gider ve tasarruf', '<div class="chart"><canvas id="aM"></canvas></div>', 'c8');
    h += card('Öne çıkan aylar', `${kv('En yüksek harcama', esc(F.ymLabel(hi.ym)) + ' · ' + M(hi.exp))}${kv('En düşük harcama', esc(F.ymLabel(lo.ym)) + ' · ' + M(lo.exp))}${kv('En yüksek gelir', (m => esc(F.ymLabel(m.ym)) + ' · ' + M(m.inc))(av.months.reduce((a, b) => b.inc > a.inc ? b : a)))}${kv('Tasarruf yapılan ay', av.months.filter(x => x.net > 0).length + ' / ' + av.n)}`, 'c4');
    h += card('Kategori eğilimleri (son 3 ay / önceki 3 ay, aylık ortalama)', tr.length ? `<div class="scroll"><table><thead><tr><th>Kategori</th><th class="r">Önceki</th><th class="r">Son</th><th class="r">Değişim</th></tr></thead><tbody>${tr.filter(x => x.prev || x.cur).map(x => `<tr><td>${esc(catName(x.cat))}</td><td class="r">${M(x.prev)}</td><td class="r">${M(x.cur)}</td><td class="r">${x.prev ? chg(x.cur, x.prev, 1) : '<span class="mut">yeni</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Karşılaştırma için en az 6 aylık kayıt gerekiyor.</p>', 'c6');
    h += card('Tekrarlayan harcamalar', rec.length ? rec.map(r => `<div class="it"><div class="fill"><div class="t">${esc(r.name)}</div><div class="s">${esc(catName(r.cat))} · ${r.months} ayda görüldü · son ${F.fmtDate(r.last)}</div></div><div class="a">${M(r.avg)}<div class="s">yılda ≈ ${MONEY0(r.yearly)}</div></div></div>`).join('') + '<p class="note">Son 6 ayda en az 3 farklı ayda, birbirine yakın tutarla görülen harcamalar. Kullanmadığınız abonelikleri iptal ederek tasarruf edebilirsiniz.</p>' : '<p class="empty">Tekrarlayan harcama bulunamadı (en az 3 ay veri gerekir).</p>', 'c6');
    if (ol) h += card('Önümüzdeki 3 ay için tahmin', `<div class="scroll"><table><thead><tr><th>Ay</th><th class="r">Gelir</th><th class="r">Gider</th><th class="r">Kalan</th><th class="r">Tahmini nakit</th></tr></thead><tbody>${ol.months.map(m => `<tr><td>${esc(F.ymLabel(m.ym))}</td><td class="r">${M(m.inc)}</td><td class="r">${M(m.exp)}</td><td class="r ${sgn(m.net)}">${F.fmt(m.net, 'TRY', { sign: 1 })}</td><td class="r">${M(m.bal)}</td></tr>`).join('')}</tbody></table></div>
      <p class="note"><b>Varsayımlar:</b> son ${ol.basis.n} ayın ortalama geliri (${M(ol.basis.inc)}) ve gideri (${M(ol.basis.exp)}) aynen sürer; başlangıç, bugünkü harcanabilir nakit (${M(ol.start)}). Maaş artışı, ikramiye, büyük tek seferlik harcamalar ve faiz hesaba katılmaz. Bu bir tahmindir, kesin sonuç değildir. Takvimdeki planlı ödemelere göre gün gün tahmin için <a href="#odemeler">Ödeme planları ve nakit akışı</a> sayfasına bakın.</p>`, 'c12');
    return h + '</div>';
  },
  after() {
    const av = F.averages(S, T(), 12); if (!av || !$('#aM')) return;
    chart('aM', { type: 'bar', data: { labels: av.months.map(m => F.ymLabel(m.ym, 1)), datasets: [{ label: 'Gelir', data: av.months.map(m => tl(m.inc)), backgroundColor: cssColor('--pos'), borderRadius: 3 }, { label: 'Gider', data: av.months.map(m => tl(m.exp)), backgroundColor: cssColor('--neg'), borderRadius: 3 }, { type: 'line', label: 'Tasarruf', data: av.months.map(m => tl(m.net)), borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), tension: .25 }] } });
  },
};

/* ===================== Tarayıcı bildirimleri (yaklaşan ödemeler) ===================== */
const notifOK = () => 'Notification' in window;
async function notifyDue() {
  if (!S.set.notifOn || !notifOK() || Notification.permission !== 'granted') return;
  const sent = lsGet('kf_bildirim') || {}, today = T(), out = [];
  for (const r of reminders()) {
    if (r.level === 'yaklasan') continue;
    const k = r.pay.id + '|' + r.pay.due + '|' + today; if (sent[k]) continue;
    out.push(r); sent[k] = 1;
  }
  if (!out.length) return;
  for (const k of Object.keys(sent)) if (!k.endsWith(today)) delete sent[k];
  lsSet('kf_bildirim', sent);
  const body = out.slice(0, 4).map(r => `${r.pay.name}: ${M(r.pay.amt)} · ${r.text}`).join('\n') + (out.length > 4 ? `\n+${out.length - 4} ödeme daha` : '');
  const opt = { body, icon: 'icons/icon-192.png', badge: 'icons/favicon-48.png', tag: 'butcem-odeme', data: { url: './#takvim' } };
  try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg && reg.showNotification) await reg.showNotification(appName() + ': yaklaşan ödemeler', opt); else new Notification(appName() + ': yaklaşan ödemeler', opt); } catch { }
}
ACT.notifOn = async () => {
  if (!notifOK()) return toast('Bu tarayıcı bildirimleri desteklemiyor. Hatırlatmalar uygulama içinde gösterilir.');
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (p !== 'granted') { setS({ notifOn: false }); render(); return toast('Bildirim izni verilmedi. Tarayıcı ayarlarından izin verebilirsiniz.'); }
  setS({ notifOn: true }); lsSet('kf_bildirim', {}); render(); toast('Bildirimler açıldı.'); notifyDue();
};
ACT.notifOff = () => { setS({ notifOn: false }); render(); };
setTimeout(notifyDue, 5000); setInterval(notifyDue, 3600e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) notifyDue(); });
{
  const base = P.ayarlar.html;
  P.ayarlar.html = function () {
    let h = base.call(this).replace(/<section class="card[^"]*"><h2>Genel Bakış kartları[\s\S]*?<\/section>/, '');
    const st = !notifOK() ? 'Bu tarayıcı desteklemiyor' : S.set.notifOn && Notification.permission === 'granted' ? '<span class="pos">Açık</span>' : Notification.permission === 'denied' ? '<span class="neg">Tarayıcıda engellenmiş</span>' : 'Kapalı';
    const nc = card('Bildirimler', `${kv('Yaklaşan ödeme bildirimi', st)}<p class="note">Ödeme günü yaklaşınca, bugün olunca veya geciktiğinde bildirim gösterilir. Bildirim, uygulama açıkken veya ana ekrandan açıldığında kontrol edilir; telefon tamamen kapalıyken bildirim gönderilemez (bunun için bir sunucu gerekir). Hatırlatmalar ayrıca Ödemelerim sayfasında ve menüde gösterilir.</p><div class="row">${S.set.notifOn ? '<button class="btn sm" data-act="notifOff">Bildirimleri kapat</button>' : '<button class="btn sm pri" data-act="notifOn">Bildirimleri aç</button>'}</div>`, 'c6');
    return h.replace(/(<section class="card[^"]*"><h2>Güvenlik)/, nc + '$1');
  };
}

/* ===================== Finansal asistan (hazır sorular, gerçek kayıtlardan) ===================== */
const ASK = [
  ['top12', 'Son 12 ayda en çok nereye para harcadım?', /EN COK|NEREYE|HANGI KATEGORI/],
  ['market6', 'Son altı ayda market harcamalarım ne kadar arttı?', /MARKET|GIDA/],
  ['save', 'Aylık ortalama ne kadar tasarruf ediyorum?', /TASARRUF|BIRIKTIR(MIYOR|IYOR)|ORTALAMA NE KADAR/],
  ['salaryexp', 'Maaşımın yüzde kaçı giderlere gidiyor?', /YUZDE KAC|MAASIMIN.*GIDER/],
  ['outlook', 'Önümüzdeki üç ayda finansal durumum nasıl olacak?', /ONUMUZDEKI|GELECEK|TAHMIN|NASIL OLACAK/],
  ['cut', 'Hangi harcamalarımı azaltabilirim?', /AZALT|KIS(ABILIR|MAK)|TASARRUF EDEBILIR/],
  ['cards', 'Kredi kartı borçlarımın gelecekteki yükü ne kadar?', /KART|TAKSIT/],
  ['net', 'Toplam net servetim ne kadar?', /NET SERVET|SERVET|VARLIK/],
  ['bes', 'BES birikimlerim ne durumda?', /\bBES\b|EMEKLILIK/],
  ['inv', 'Yatırımlarımın toplam getirisi ne kadar?', /YATIRIM|GETIRI|PORTFOY/],
  ['salsave', 'Maaşımın ne kadarını biriktirebiliyorum?', /MAAS.*BIRIK|BIRIKTIREBIL/],
];
function answer(id) {
  const t = T(), av = F.averages(S, t, 12), need = '<p>Bu soruyu cevaplamak için yeterli kayıt yok. Geçmiş ekstrelerinizi Belgelerim bölümünden yükleyin.</p>';
  const salAvg = () => { const ms = F.doneMonths(t, 6).map(m => F.flows(S, m + '-01', F.ymEnd(m)).incCat.maas || 0).filter(Boolean); return ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 0; };
  switch (id) {
    case 'top12': { const ms = F.doneMonths(t, 12), tot = {}; let all = 0; for (const m of ms) { const fl = F.flows(S, m + '-01', F.ymEnd(m)); for (const [c, o] of Object.entries(fl.byCat)) { tot[c] = (tot[c] || 0) + o.total; all += o.total; } }
      const s = Object.entries(tot).sort((a, b) => b[1] - a[1]); if (!s.length) return need;
      return `<p>Son 12 tamamlanmış ayda toplam ${M(all)} harcadın. En çok harcadığın kategoriler:</p><ol>${s.slice(0, 5).map(([c, v]) => `<li><b>${esc(catName(c))}</b>: ${M(v)} (${pctTxt(F.pct(v, all))}, aylık ortalama ${M(Math.round(v / 12))})</li>`).join('')}</ol>`; }
    case 'market6': { const ms = F.doneMonths(t, 6), v = ms.map(m => (F.flows(S, m + '-01', F.ymEnd(m)).byCat.market || { total: 0 }).total); if (!v.some(Boolean)) return need;
      const a = Math.round((v[0] + v[1] + v[2]) / 3), b = Math.round((v[3] + v[4] + v[5]) / 3);
      return `<p>Market ve gıda harcamaların ilk üç ayda aylık ortalama ${M(a)}, son üç ayda ${M(b)}. ${a ? `Değişim: <b class="${b > a ? 'neg' : 'pos'}">${b >= a ? '+' : ''}${pctTxt(F.pct(b - a, a))}</b>.` : ''}</p><p class="note">Aylar: ${ms.map((m, i) => F.ymLabel(m, 1) + ' ' + M(v[i])).join(' · ')}</p>`; }
    case 'save': return av ? `<p>Son ${av.n} ayda aylık ortalama gelirin ${M(av.inc)}, giderin ${M(av.exp)}. Ortalama <b>${M(av.net)}</b> biriktiriyorsun; bu gelirinin ${pctTxt(av.rate)} kadarı.</p>` : need;
    case 'salaryexp': { const s = salAvg(); if (!s || !av) return need; return `<p>Son 6 ayda ortalama maaş gelirin ${M(s)}, ortalama giderin ${M(av.exp)}. Giderlerin maaşının <b>${pctTxt(F.pct(av.exp, s))}</b> kadarı.</p>`; }
    case 'outlook': { const o = F.outlook(S, t, 3); if (!o) return need; return `<p>Son ${o.basis.n} ayın ortalaması sürerse her ay yaklaşık ${F.fmt(o.basis.net, 'TRY', { sign: 1 })} ${o.basis.net >= 0 ? 'artı' : 'eksi'} kapatırsın; üç ay sonra harcanabilir nakdin yaklaşık <b>${M(o.months[2].bal)}</b> olur (bugün ${M(o.start)}).</p><p class="note">Varsayım: gelir ve gider son ayların ortalaması kadar olur. Zam, ikramiye ve tek seferlik büyük harcamalar dahil değildir. Kesin sonuç değildir. Ayrıntı için Finansal Analiz › tahmin tablosuna bakın.</p>`; }
    case 'cut': { const tr = F.catTrends(S, t).filter(x => x.diff > 0 && x.prev).slice(0, 3), rec = F.recurring(S, t).slice(0, 4), dis = F.cats(S, 'gider').filter(c => !c.ess).map(c => c.id);
      const ms = F.doneMonths(t, 3), d = {}; for (const m of ms) for (const [c, o] of Object.entries(F.flows(S, m + '-01', F.ymEnd(m)).byCat)) if (dis.includes(c)) d[c] = (d[c] || 0) + o.total;
      const ds = Object.entries(d).sort((a, b) => b[1] - a[1]).slice(0, 3); if (!tr.length && !rec.length && !ds.length) return need;
      return `${ds.length ? `<p><b>İsteğe bağlı harcamaların</b> (son 3 ay, aylık ortalama): ${ds.map(([c, v]) => esc(catName(c)) + ' ' + M(Math.round(v / 3))).join(', ')}. Bunlarda %20 azaltma aylık yaklaşık ${M(round100(ds.reduce((a, [, v]) => a + v, 0) / 3 * 0.2))} tasarruf eder.</p>` : ''}${tr.length ? `<p><b>Artan kategoriler:</b> ${tr.map(x => esc(catName(x.cat)) + ' ' + (x.pct !== null ? '+' + pctTxt(x.pct) : '')).join(', ')}.</p>` : ''}${rec.length ? `<p><b>Tekrarlayan ödemeler:</b> ${rec.map(r => esc(r.name) + ' (' + M(r.avg) + '/ay)').join(', ')}. Kullanmadığın abonelik varsa iptal edebilirsin.</p>` : ''}<p class="note">Bu bir öneri listesidir, kayıtlarındaki rakamlardan hesaplanmıştır.</p>`; }
    case 'cards': { const cs = accs().filter(a => a.type === 'kk'); if (!cs.length) return '<p>Kayıtlı kredi kartı yok.</p>'; const C = cs.map(a => [a, F.card(S, a, t)]), tot = C.reduce((s, [, c]) => s + c.total, 0), fut = C.reduce((s, [, c]) => s + (c.instLeft || 0), 0), st = C.reduce((s, [, c]) => s + c.stmtLeft, 0);
      const fm = {}; for (const [, c] of C) for (const f of c.instFuture) fm[f.cut.slice(0, 7)] = (fm[f.cut.slice(0, 7)] || 0) + f.amt;
      return `<p>Toplam kart borcun <b>${M(tot)}</b>. Bunun ${M(st)} kadarı ödenecek ekstre borcu, ${M(fut)} kadarı gelecek ekstrelere yansıyacak taksitler.</p>${Object.keys(fm).length ? `<p class="note">Gelecek aylardaki taksit yükü: ${Object.keys(fm).sort().slice(0, 6).map(m => F.ymLabel(m, 1) + ' ' + M(fm[m])).join(' · ')}</p>` : ''}`; }
    case 'net': { const s = F.summary(S, t); return `<p>Net servetin <b>${M(s.net)}</b>: varlıkların ${M(s.assets)} (yatırımlar ${M(s.inv)}, alacaklar ${M(s.recv)}), borçların ${M(s.liabilities)} (kartlar ${M(s.cards)}, krediler ${M(s.loans)}).</p>`; }
    case 'bes': { const cs = besList(); if (!cs.length) return '<p>Kayıtlı BES sözleşmesi yok.</p>'; const ps = cs.map(a => F.besPos(a, t)), v = ps.reduce((s, p) => s + p.bes.val, 0), c = ps.reduce((s, p) => s + p.bes.contrib, 0), sc = ps.reduce((s, p) => s + p.bes.stateC, 0);
      return `<p>${cs.length} sözleşmede toplam birikimin <b>${M(v)}</b>; ödediğin katkı payı ${M(c)}, getiri ${F.fmt(v - c, 'TRY', { sign: 1 })} (${pctTxt(F.pct(v - c, c))}). Devlet katkısı birikimi ${M(sc)}.</p><p class="note">Değerler en son girilen dökümlere göredir (${cs.map(a => a.valAt ? F.fmtDate(a.valAt) : '—').join(', ')}).</p>`; }
    case 'inv': { const pf = F.portfolio(S, t); if (!pf.ps.length) return '<p>Kayıtlı yatırım yok.</p>'; return `<p>Portföyünün güncel değeri <b>${M(pf.value)}</b>, maliyeti ${M(pf.cost)}. Gerçekleşmemiş kâr/zarar ${F.fmt(pf.unrealized, 'TRY', { sign: 1 })} (${pctTxt(pf.upct)}), gerçekleşen kâr ${F.fmt(pf.realized, 'TRY', { sign: 1 })}.</p><p class="note">Değerler girdiğin son fiyatlara göredir; geçmiş getiri gelecekteki getiriyi göstermez. Bu bir yatırım tavsiyesi değildir.</p>`; }
    case 'salsave': { const s = salAvg(); if (!s || !av) return need; return `<p>Ortalama maaşın ${M(s)}, aylık ortalama birikimin ${M(av.net)}. Maaşının <b>${pctTxt(F.pct(av.net, s))}</b> kadarını biriktirebiliyorsun.</p>`; }
  }
  return need;
}
UI.ask = UI.ask || null;
{
  const base = P.analiz.html;
  P.analiz.html = function () {
    const qa = card('Finansal asistan', `<p class="note" style="margin-top:0">Sorunu seç veya yaz. Cevaplar yalnızca kayıtlarındaki rakamlardan hesaplanır; yapay zekâ servisine veri gönderilmez.</p><div class="chipsel">${ASK.map(([id, q]) => `<button data-act="qask" data-k="${id}" class="${UI.ask && UI.ask.id === id ? 'on' : ''}">${esc(q)}</button>`).join('')}</div>
      <form class="row" id="askF" style="margin-top:8px"><input id="askQ" class="fill" placeholder="Örn. kart borcum ne kadar?" style="min-height:40px;border:1px solid var(--ln);border-radius:10px;padding:0 12px;background:var(--bg)" value="${esc(UI.ask ? UI.ask.q : '')}"><button class="btn pri">Sor</button></form>
      ${UI.ask ? `<div class="ansb"><div class="lbl">${esc(UI.ask.q)}</div>${UI.ask.id ? answer(UI.ask.id) : '<p>Bu soruyu anlayamadım. Yukarıdaki hazır sorulardan birini seçin.</p>'}</div>` : ''}`, 'c12');
    const h = base.call(this);
    return h.replace('<div class="grid">', '<div class="grid">' + qa);
  };
}
ACT.qask = e => { const q = ASK.find(a => a[0] === e.dataset.k); UI.ask = { id: q[0], q: q[1] }; render(); };
document.addEventListener('submit', e => {
  if (e.target.id !== 'askF') return; e.preventDefault();
  const q = $('#askQ').value.trim(); if (!q) return; const n = E.norm(q), hit = ASK.find(a => a[2].test(n));
  UI.ask = { id: hit ? hit[0] : null, q }; render();
});
