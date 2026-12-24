/* Bütçem · Yatırımlarım genişletmesi: BES sözleşmeleri, fon ve hisse ayrıntısı, değerli metaller, döviz,
   diğer varlıklar, birleşik portföy, toplu fiyat güncelleme ve TCMB döviz kurları. */

/* ===================== Türler ===================== */
Object.assign(INVC, { fon: 'Yatırım fonları', borsa: 'Borsa İstanbul (hisse)', altin: 'Altın ve değerli metaller', doviz: 'Döviz', mevduat: 'Mevduat', bes: 'BES', diger: 'Diğer varlıklar' });
INVS.fon = ['TEFAS fonu', 'Hisse senedi fonu', 'Altın fonu', 'Gümüş fonu', 'Para piyasası fonu', 'Borçlanma araçları fonu', 'Değişken fon', 'Yabancı hisse fonu', 'Diğer fon'];
INVS.borsa = ['Hisse senedi', 'ETF', 'BIST fonu', 'Yatırım fonu'];
INVS.altin = ['Gram altın', 'Çeyrek altın', 'Yarım altın', 'Cumhuriyet altını', 'Ons altın', 'Gümüş', 'Ata altın', 'Bilezik / takı', 'Diğer altın'];
INVS.doviz = ['ABD doları', 'Euro', 'İngiliz sterlini', 'İsviçre frangı', 'Diğer para birimi'];
INVS.diger = ['Nakit', 'Gayrimenkul', 'Araç', 'Kripto varlık', 'Tahvil / bono', 'Diğer birikim', 'Gümüş', 'Diğer'];
Object.assign(RATEKEY, { 'İsviçre frangı': 'CHF' });
const FXCODE = { 'ABD doları': 'USD', 'Euro': 'EUR', 'İngiliz sterlini': 'GBP', 'İsviçre frangı': 'CHF' };
const BESCO = ['Anadolu Hayat Emeklilik', 'Türkiye Hayat ve Emeklilik', 'Allianz Yaşam ve Emeklilik', 'AgeSA Hayat ve Emeklilik', 'Garanti BBVA Emeklilik', 'Axa Hayat ve Emeklilik', 'Katılım Emeklilik', 'BNP Paribas Cardif Emeklilik', 'Bereket Emeklilik', 'HDI Fiba Emeklilik', 'Viennalife Emeklilik', 'Diğer'];
const maskNo = s => { s = String(s || '').replace(/\s/g, ''); return s.length > 4 ? '•••• ' + s.slice(-4) : s; };

/* ===================== Son fiyat değişimi ===================== */
function lastMove(a) {
  const h = (a.hist || []).filter(x => x.p > 0); if (h.length < 2) return null;
  const x = h[h.length - 1], y = h[h.length - 2];
  return { pct: F.pct(x.p - y.p, y.p), from: y.d, to: x.d };
}

/* ===================== BES sözleşmeleri ===================== */
const besList = () => live('asset').filter(a => a.contract);
function besForm(a = null, pre = null) {
  const t = T(), d = a ? { ...a } : { company: BESCO[0], start: '', vest: '' };
  const fmt = k => (d[k] != null && d[k] !== '' ? F.fmtNum(d[k]) : '');
  const data = { company: d.company || BESCO[0], name: d.name || '', no: d.no || '', start: d.start || '', monthly: fmt('monthly'), contrib: fmt('contrib'), val: fmt('val'), stateC: fmt('stateC'), vest: d.vest != null && d.vest !== '' ? String(d.vest) : '', valAt: d.valAt || t, funds: (d.funds || []).map(f => `${f.code || ''} ; ${f.name || ''} ; ${f.pct ?? ''} ; ${f.ret ?? ''}`).join('\n'), payAcc: d.payAcc || '' };
  if (pre) Object.assign(data, pre);
  openForm({
    title: a ? 'BES sözleşmesini düzenle' : pre ? 'Dökümden okunan BES bilgilerini onaylayın' : 'BES sözleşmesi ekle', data,
    fields: [
      pre ? { t: 'info', key: 'r', html: '<div class="alert">Bu değerler dökümden okundu. Boş kalan alanlar belgede bulunamadı demektir; tahmin edilmez.</div>' } : { t: 'info', key: 'r0', html: '' },
      { id: 'company', l: 'Emeklilik şirketi', t: 'select', o: BESCO.map(x => [x, x]), req: 1 },
      { id: 'name', l: 'Sözleşme adı', t: 'text', ph: 'Örn. Bireysel emeklilik planı' },
      { id: 'no', l: 'Sözleşme numarası', t: 'text', h: 'Ekranda yalnızca son 4 hanesi gösterilir.' },
      { id: 'start', l: 'Başlangıç tarihi', t: 'date' },
      { id: 'monthly', l: 'Aylık katkı payı', t: 'money' },
      { id: 'valAt', l: 'Değerlerin tarihi', t: 'date', req: 1 },
      { id: 'contrib', l: 'Toplam ödenen katkı payı', t: 'money', req: 1 },
      { id: 'val', l: 'Güncel birikim (katkı payı + getirisi)', t: 'money', req: 1 },
      { id: 'stateC', l: 'Devlet katkısı birikimi', t: 'money' },
      { id: 'vest', l: 'Devlet katkısı hak ediş oranı (%)', t: 'int', h: v => { const s = F.besVest(v.start, T()); return s === null ? 'Başlangıç tarihi girilirse süreye göre önerilir (3 yıl %15, 6 yıl %35, 10 yıl %60; 56 yaş ve 10 yıl %100).' : 'Başlangıç tarihine göre: %' + s + '. 56 yaş koşulunu sağlıyorsanız 100 girin.'; } },
      { id: 'funds', l: 'Fon dağılımı (her satıra: kod ; fon adı ; pay % ; getiri %)', t: 'textarea', full: 1, ph: 'AEA ; Anadolu Hayat Hisse Senedi Fonu ; 40 ; 32,5' },
    ],
    onDelete: a ? () => { put('asset', { ...a, del: Date.now() }); toast('Sözleşme silindi.'); changed(); } : null,
    onSave: v => {
      const m = k => (v[k] ? money(v[k]) : 0);
      for (const k of ['contrib', 'val', 'stateC', 'monthly']) if (v[k] && Number.isNaN(money(v[k]))) return 'Tutarlar geçersiz.';
      const vest = v.vest !== '' && v.vest != null ? Math.max(0, Math.min(100, +v.vest)) : (F.besVest(v.start, T()) ?? 0);
      const funds = String(v.funds || '').split('\n').map(l => l.split(';').map(x => x.trim())).filter(p => p.some(Boolean)).map(([code, name, pct, ret]) => ({ code: (code || '').toUpperCase(), name: name || '', pct: pct ? +pct.replace(',', '.') : null, ret: ret ? +ret.replace(',', '.') : null }));
      const snap = { d: v.valAt, val: m('val'), contrib: m('contrib'), stateC: m('stateC') };
      const hist = ((a && a.hist) || []).filter(x => x.d !== v.valAt).concat(snap).sort((x, y) => x.d < y.d ? -1 : 1).slice(-240);
      const last = hist[hist.length - 1];
      put('asset', { ...(a || {}), id: a ? a.id : F.uid('bes'), cls: 'bes', sub: 'BES sözleşmesi', contract: 1, name: (v.name || '').trim() || v.company, company: v.company, no: (v.no || '').trim(), start: v.start || '', monthly: m('monthly'), vest, funds, hist, val: last.val, contrib: last.contrib, stateC: last.stateC, valAt: last.d, unit: 'sözleşme' });
      toast(a ? 'Sözleşme güncellendi.' : 'Sözleşme eklendi.');
    },
  });
}
function besCard() {
  const cs = besList(), t = T();
  if (!cs.length) return card('BES – Bireysel Emeklilik', '<p class="empty">BES sözleşmesi yok. Anadolu Hayat, Türkiye Hayat veya diğer şirketlerdeki sözleşmelerinizi ekleyin ya da hesap dökümünüzü Belgelerim › D) BES hesap dökümü ile yükleyin.</p><div class="row" style="justify-content:center"><button class="btn pri" data-act="besNew">+ BES sözleşmesi</button></div>', 'c12');
  const P_ = cs.map(a => F.besPos(a, t)), sum = k => P_.reduce((s, p) => s + (p.bes[k] || 0), 0);
  const totVal = sum('val'), totC = sum('contrib'), totS = sum('stateC'), totSV = sum('stateV');
  let h = `<div class="kpis" style="margin-bottom:12px"><div><div class="lbl">Toplam birikim</div><div class="big">${M(totVal)}</div></div><div><div class="lbl">Ödenen katkı payı</div><div class="mid">${M(totC)}</div></div><div><div class="lbl">Getiri (katkı payı)</div><div class="mid ${sgn(totVal - totC)}">${F.fmt(totVal - totC, 'TRY', { sign: 1 })} (${pctTxt(F.pct(totVal - totC, totC))})</div></div><div><div class="lbl">Devlet katkısı · hak edilen</div><div class="mid">${M(totS)} · ${M(totSV)}</div></div></div>`;
  h += P_.map(p => { const a = p.a, b = p.bes, sug = F.besVest(a.start, t);
    return `<div class="it" style="display:block"><div class="row"><div class="fill"><div class="t">${esc(a.company)}${a.name && a.name !== a.company ? ' · ' + esc(a.name) : ''}</div><div class="s">${a.no ? 'Sözleşme ' + esc(maskNo(a.no)) + ' · ' : ''}${a.start ? 'başlangıç ' + F.fmtDate(a.start) + ' · ' : ''}değerler ${a.valAt ? F.fmtDate(a.valAt) : '—'}${a.monthly ? ' · aylık katkı ' + M(a.monthly) : ''}</div></div><button class="btn sm" data-act="besEdit" data-id="${esc(a.id)}">Güncelle</button></div>
      <div class="split" style="margin-top:6px">${kv('Güncel birikim', M(b.val))}${kv('Ödenen katkı payı', M(b.contrib))}${kv('Kazanç / kayıp', `<span class="${sgn(b.val - b.contrib)}">${F.fmt(b.val - b.contrib, 'TRY', { sign: 1 })} (${pctTxt(F.pct(b.val - b.contrib, b.contrib))})</span>`)}${kv('Devlet katkısı', M(b.stateC))}${kv('Hak ediş oranı', '%' + b.vest + (sug !== null && sug !== b.vest ? ' <span class="mut">(süreye göre %' + sug + ')</span>' : ''))}${kv('Net varlığa katılan', M(p.value))}</div>
      ${(a.funds || []).length ? `<div class="scroll" style="margin-top:6px"><table><thead><tr><th>Fon</th><th class="r">Pay</th><th class="r">Getiri</th></tr></thead><tbody>${a.funds.map(f => `<tr><td>${f.code ? '<b>' + esc(f.code) + '</b> ' : ''}${esc(f.name)}</td><td class="r">${f.pct != null ? pctTxt(f.pct) : '—'}</td><td class="r ${f.ret != null ? sgn(f.ret) : ''}">${f.ret != null ? pctTxt(f.ret) : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${(a.hist || []).length > 1 ? `<div class="chart s" style="height:160px"><canvas id="bes_${esc(a.id)}"></canvas></div>` : ''}</div>`; }).join('');
  return card('BES – Bireysel Emeklilik', h + '<p class="note">Net varlığa birikim ile devlet katkısının hak edilen kısmı eklenir. Değerler şirketin dökümünden girilir; fon fiyatları otomatik alınmaz.</p>', 'c12', '<button class="btn sm pri" data-act="besNew">+ Sözleşme</button>');
}

/* ===================== Birleşik portföy ve ayrıntılar ===================== */
const GROUPS = [['fon', 'Yatırım fonları'], ['borsa', 'Borsa İstanbul'], ['altin', 'Altın ve değerli metaller'], ['doviz', 'Döviz'], ['mevduat', 'Mevduat'], ['bes', 'BES'], ['diger', 'Diğer varlıklar']];
function detailTable(ps, cls) {
  const rows = ps.filter(p => p.a.cls === cls && p.qty > 0); if (!rows.length) return '';
  const tot = rows.reduce((s, p) => s + p.value, 0), cost = rows.reduce((s, p) => s + p.cost, 0);
  return card(INVC[cls] || cls, `<div class="scroll"><table class="stack"><thead><tr><th>${cls === 'fon' || cls === 'borsa' ? 'Kod / ad' : 'Varlık'}</th><th class="r">${cls === 'doviz' ? 'Miktar' : 'Adet'}</th><th class="r">${cls === 'doviz' ? 'Ort. alış kuru' : 'Ort. maliyet'}</th><th class="r">Güncel fiyat</th><th class="r">Toplam maliyet</th><th class="r">Güncel değer</th><th class="r">Son değişim</th><th class="r">Kâr / zarar</th></tr></thead><tbody>${rows.map(p => { const mv = lastMove(p.a);
    return `<tr><td>${p.a.symbol ? '<b>' + esc(p.a.symbol) + '</b> ' : ''}${esc(p.a.name)}<div class="s mut">${esc(p.a.sub)}</div></td><td class="r">${qtyFmt(p.qty)}</td><td class="r">${priceFmt(F.mulDiv(p.cost, 10000000000, p.qty))}</td><td class="r">${p.a.price ? priceFmt(p.a.price) : '<span class="mut">yok</span>'}<div class="s mut">${p.a.priceAt ? F.fmtDate(p.a.priceAt) : ''}</div></td><td class="r">${M(p.cost)}</td><td class="r"><b>${M(p.value)}</b></td><td class="r">${mv ? `<span class="${sgn(mv.pct)}">${mv.pct > 0 ? '+' : ''}${pctTxt(mv.pct)}</span><div class="s mut">${F.fmtDate(mv.from)} → ${F.fmtDate(mv.to)}</div>` : '<span class="mut">—</span>'}</td><td class="r ${sgn(p.unrealized)}">${F.fmt(p.unrealized, 'TRY', { sign: 1 })}<div class="s">${pctTxt(p.upct)}</div></td></tr>`; }).join('')}</tbody><tfoot><tr><td><b>Toplam</b></td><td></td><td></td><td></td><td class="r">${M(cost)}</td><td class="r"><b>${M(tot)}</b></td><td></td><td class="r ${sgn(tot - cost)}">${F.fmt(tot - cost, 'TRY', { sign: 1 })}<div class="s">${pctTxt(F.pct(tot - cost, cost))}</div></td></tr></tfoot></table></div>`, 'c12');
}
{
  const base = P.yatirimlar.html, baseAfter = P.yatirimlar.after;
  P.yatirimlar.t = 'Yatırımlarım';
  P.yatirimlar.top = () => `<button class="btn" data-act="priceBulk">Fiyatları güncelle</button><button class="btn" data-act="ratesAuto">Döviz kurlarını al</button><button class="btn" data-act="besNew">+ BES</button><button class="btn" data-act="assetNew">+ Varlık</button><button class="btn pri" data-act="trade">+ Alış / satış</button>`;
  P.yatirimlar.html = function () {
    const t = T(), pf = F.portfolio(S, t), by = {};
    for (const p of pf.ps) { if (!(p.qty > 0) && !p.a.contract) continue; const o = by[p.a.cls] || (by[p.a.cls] = { v: 0, c: 0, n: 0 }); o.v += p.value; o.c += p.cost; o.n++; }
    const top = `<div class="grid" style="margin-bottom:14px">${card('Toplam portföy', pf.value ? `<div class="row" style="align-items:flex-start;gap:20px"><div style="flex:1;min-width:220px">${GROUPS.filter(([k]) => by[k]).map(([k, l]) => `<div class="it" style="display:block"><div class="row"><span class="fill t">${esc(l)}</span><span class="s">${pctTxt(F.pct(by[k].v, pf.value))}</span><b>${M(by[k].v)}</b></div>${bar(F.pct(by[k].v, pf.value))}<div class="s ${sgn(by[k].v - by[k].c)}">${by[k].n} kalem · kâr/zarar ${F.fmt(by[k].v - by[k].c, 'TRY', { sign: 1 })}</div></div>`).join('')}</div><div class="chart s" style="flex:1;min-width:200px;max-width:320px"><canvas id="pfMix"></canvas></div></div>` : '<p class="empty">Henüz yatırım yok.</p>', 'c12')}</div>`;
    const ps = pf.ps.filter(p => !p.a.contract);
    const det = `<div class="grid" style="margin-top:14px">${['fon', 'borsa', 'altin', 'doviz'].map(c => detailTable(ps, c)).join('')}${besCard()}</div>`;
    const rs = S.set.ratesAt ? `<p class="note">Döviz kurları: ${esc(S.set.ratesSrc || '')} · ${new Date(S.set.ratesAt).toLocaleString('tr-TR')}. Altın, hisse ve fon fiyatları otomatik alınmaz; her fiyatın tarihi yanında yazar.</p>` : '<p class="note">Altın, hisse ve fon fiyatları için güvenilir ve ücretsiz bir otomatik kaynak yok; “Fiyatları güncelle” ile elle girin. Döviz kurları TCMB’den alınabilir.</p>';
    return top + base.call(this) + det + rs;
  };
  P.yatirimlar.after = function () {
    baseAfter && baseAfter.call(this);
    const t = T(), pf = F.portfolio(S, t), by = {};
    for (const p of pf.ps) { if (!(p.qty > 0) && !p.a.contract) continue; by[p.a.cls] = (by[p.a.cls] || 0) + p.value; }
    const ks = GROUPS.filter(([k]) => by[k]), pal = ['#1b365d', '#3f6aa1', '#c9a227', '#2f8f6b', '#7a8ca5', '#5b4b8a', '#a3adbb'];
    if ($('#pfMix') && ks.length) chart('pfMix', { type: 'doughnut', data: { labels: ks.map(([, l]) => l), datasets: [{ data: ks.map(([k]) => tl(by[k])), backgroundColor: ks.map((_, i) => pal[i % pal.length]), borderWidth: 0 }] }, options: { cutout: '60%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } } } } });
    for (const a of besList()) if ((a.hist || []).length > 1 && $('#bes_' + a.id)) chart('bes_' + a.id, { type: 'line', data: { labels: a.hist.map(h => F.fmtDate(h.d)), datasets: [{ label: 'Birikim', data: a.hist.map(h => tl(h.val)), borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), tension: .2 }, { label: 'Ödenen katkı', data: a.hist.map(h => tl(h.contrib)), borderColor: cssColor('--mut'), backgroundColor: cssColor('--mut'), borderDash: [4, 4], tension: .2 }] } });
  };
}

/* ===================== Toplu fiyat güncelleme ===================== */
function priceBulk() {
  const list = F.portfolio(S, T()).ps.filter(p => !p.a.contract && p.qty > 0);
  if (!list.length) return toast('Fiyatı güncellenecek varlık yok.');
  dlg.innerHTML = `<div class="mh"><h3>Fiyatları güncelle</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="mb"><div class="full"><div class="fl"><label for="pbD">Fiyat tarihi</label><input type="date" id="pbD" value="${T()}"></div><div class="fl"><label for="pbS">Kaynak</label><input id="pbS" placeholder="Örn. banka uygulaması, TEFAS, Borsa İstanbul"></div></div>
    <div class="full scroll"><table><thead><tr><th>Varlık</th><th class="r">Son fiyat</th><th class="r">Yeni birim fiyat (₺)</th></tr></thead><tbody>${list.map(p => `<tr><td>${p.a.symbol ? '<b>' + esc(p.a.symbol) + '</b> ' : ''}${esc(p.a.name)}<div class="s mut">${esc(p.a.sub)}</div></td><td class="r">${p.a.price ? priceFmt(p.a.price) : '—'}<div class="s mut">${p.a.priceAt ? F.fmtDate(p.a.priceAt) : ''}</div></td><td class="r"><input class="pbI" data-id="${esc(p.a.id)}" inputmode="decimal" style="width:120px;min-height:38px;border:1px solid var(--ln);border-radius:8px;background:var(--bg);padding:0 8px;text-align:right" placeholder="${p.a.price ? esc(F.fmtDec(p.a.price, 6)) : ''}"></td></tr>`).join('')}</tbody></table></div><p class="note full" style="margin:0">Boş bıraktığınız varlıkların fiyatı değişmez. Fiyat güncellemesi alış maliyetini değiştirmez.</p><p class="err" id="pbErr"></p></div>
    <div class="mf"><button class="btn" data-x>Vazgeç</button><button class="btn pri" id="pbOk">Kaydet</button></div>`;
  dlg.onclick = e => { if (e.target.closest('[data-x]')) dlg.close(); };
  dlg.showModal();
  $('#pbOk').onclick = () => {
    const d = $('#pbD').value, src = $('#pbS').value.trim() || 'Elle girildi'; if (!d) { $('#pbErr').textContent = 'Tarih girin.'; return; }
    let n = 0;
    for (const i of dlg.querySelectorAll('.pbI')) { if (!i.value.trim()) continue; const p = F.dec(i.value.trim(), 6); if (!(p > 0)) { $('#pbErr').textContent = 'Geçersiz fiyat: ' + i.value; return; } savePrice(assetOf(i.dataset.id), p, d, src); n++; }
    dlg.close(); toast(n ? n + ' fiyat güncellendi.' : 'Değişiklik yok.'); render();
  };
}

/* ===================== TCMB döviz kurları (Frankfurter üzerinden, ücretsiz) ===================== */
async function ratesAuto(silent) {
  const codes = ['USD', 'EUR', 'GBP', 'CHF'];
  const tryUrl = async url => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  const parse = j => {
    const out = {}; let date = '';
    const arr = Array.isArray(j) ? j : Array.isArray(j && j.rates) ? j.rates : null;
    if (arr) for (const x of arr) { if (String(x.base).toUpperCase() === 'TRY' && x.rate > 0) { out[String(x.quote).toUpperCase()] = 1 / x.rate; date = x.date || date; } }
    else if (j && j.rates && typeof j.rates === 'object') { for (const [k, v] of Object.entries(j.rates)) if (v > 0) out[k.toUpperCase()] = 1 / v; date = j.date || ''; }
    return { out, date };
  };
  let res = null, src = '';
  for (const [url, s] of [['https://api.frankfurter.dev/v2/rates?base=TRY&quotes=' + codes.join(',') + '&providers=TCMB', 'TCMB gösterge kurları (Frankfurter)'], ['https://api.frankfurter.dev/v2/rates?base=TRY&quotes=' + codes.join(','), 'Merkez bankası referans kurları (Frankfurter)'], ['https://api.frankfurter.app/latest?from=TRY&to=' + codes.join(','), 'ECB referans kurları (Frankfurter)']]) {
    try { const p = parse(await tryUrl(url)); if (Object.keys(p.out).length) { res = p; src = s; break; } } catch { }
  }
  if (!res) { if (!silent) toast('Kurlar alınamadı (bağlantı yok veya kaynak yanıt vermedi). Son kurlar ' + (S.set.ratesAt ? new Date(S.set.ratesAt).toLocaleDateString('tr-TR') : '—') + ' tarihli; isterseniz elle girin.'); return false; }
  const rates = { ...(S.set.rates || {}) }, d = res.date || T();
  for (const [k, v] of Object.entries(res.out)) rates[k] = F.dec(String(Math.round(v * 10000) / 10000).replace('.', ','), 6);
  setS({ rates, ratesAt: Date.now(), ratesSrc: src + (res.date ? ', ' + F.fmtDate(res.date) : '') });
  for (const a of live('asset')) { const c = a.cls === 'doviz' && (FXCODE[a.sub] || (a.symbol && rates[a.symbol] ? a.symbol : null)); if (c && rates[c]) savePrice(a, rates[c], d, src); }
  if (!silent) toast('Döviz kurları güncellendi: ' + Object.keys(res.out).map(k => k + ' ' + F.fmtDec(rates[k], 6).replace(/(,\d{2})\d+$/, '$1')).join(', ') + '.');
  render(); return true;
}

/* ===================== BES dökümü okuma ===================== */
E.besDoc = text => {
  const lines = String(text || '').split('\n'), v = {}, R = [
    ['contrib', /(ODENEN (TOPLAM )?KATKI PAYI|TOPLAM KATKI PAYI|KATKI PAYI TOPLAMI|ODENEN KATKI|YATIRILAN KATKI)/], ['val', /(TOPLAM BIRIKIM|BIRIKIM TUTARI|FON TUTARI|BIRIKIMINIZ|GUNCEL BIRIKIM|HESAP DEGERI|TOPLAM FON DEGERI)/],
    ['stateC', /(DEVLET KATKISI (BIRIKIMI|TUTARI|TOPLAMI)?)/], ['monthly', /(AYLIK KATKI PAYI|DUZENLI KATKI PAYI|ODEME TUTARI)/],
  ];
  for (const [k, re] of R) for (const l of lines) { const n = E.norm(l), m = n.match(re); if (!m) continue; const a = E.amounts(l.slice(m.index + m[0].length)); if (a.length) { v[k] = a[0].k; break; } }
  const n = E.norm(text);
  let m = n.match(/HAK EDIS (ORANI)?[^\d%]{0,20}%?\s*(\d{1,3})/); if (m && +m[2] <= 100) v.vest = +m[2];
  m = n.match(/(SOZLESME|POLICE) (NO|NUMARASI)[^\d]{0,10}(\d{5,14})/); if (m) v.no = m[3];
  m = n.match(/(BASLANGIC|YURURLUK|GIRIS) TARIHI[^\d]{0,15}(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/); if (m) v.start = E.date(m[2]);
  for (const c of BESCO) if (c !== 'Diğer' && n.includes(E.norm(c.split(' ').slice(0, 2).join(' ')))) { v.company = c; break; }
  return v;
};
{
  // Belgelerim › D) BES: dökümü oku ve sözleşme formunu doldur
  const pd = processDoc;
  processDoc = async function (file, cat, acc, keep) {
    if (cat !== 'bes') return pd(file, cat, acc, keep);
    const progress = busy('Döküm okunuyor…');
    try {
      const buf = await file.arrayBuffer(), hash = await sha256(buf);
      const same = live('doc').find(d => d.hash === hash);
      if (same) { dlg.close(); return alertBox('Bu belge daha önce yüklendi', `“${esc(same.name)}” zaten yüklü.`); }
      const base = { id: F.uid('doc'), cat, acc: '', name: file.name.slice(0, 140), size: file.size, type: file.type, hash, up: Date.now() };
      const got = await readFileForDoc(file, cat, progress);
      const text = got.src === 'tablo' ? got.rows.map(r => r.filter(c => String(c).trim() !== '').join('  ')).join('\n') : got.text;
      const v = E.besDoc(text), n = Object.keys(v).length;
      if (keep) { try { await DocStore.put(base.id, file); base.file = 1; } catch { } }
      put('doc', { ...base, src: got.src, stats: { read: n }, note: n ? n + ' alan okundu.' : 'BES alanları okunamadı; belge arşivlendi.' });
      dlg.close();
      if (!n) { toast('Dökümde tanınan alan bulunamadı; belge arşivlendi.'); render(); return; }
      const pre = { valAt: T() };
      for (const k of ['contrib', 'val', 'stateC', 'monthly']) if (v[k] != null) pre[k] = F.fmtNum(v[k]);
      for (const k of ['vest', 'no', 'start', 'company']) if (v[k] != null) pre[k] = String(v[k]);
      const ex = besList().find(a => v.no && a.no && a.no.replace(/\s/g, '') === v.no) || (besList().length === 1 && !v.no ? besList()[0] : null);
      location.hash = 'yatirimlar'; render(); besForm(ex, pre);
    } catch (e) { console.error(e); if (dlg.open) dlg.close(); alertBox('Belge okunamadı', esc((e && e.message) || 'Dosya açılamadı.')); }
  };
}
DOCHINT.bes = 'Toplam birikim, ödenen katkı payı, devlet katkısı ve hak ediş oranı okunur; BES sözleşmesine işlenir.';

Object.assign(ACT, {
  besNew: () => besForm(), besEdit: e => besForm(assetOf(e.dataset.id)),
  priceBulk: () => priceBulk(), ratesAuto: () => ratesAuto(false),
});
// Günde bir kez kurları sessizce yenile (yalnızca döviz varlığı veya döviz hesabı varsa)
setTimeout(() => {
  const need = live('asset').some(a => a.cls === 'doviz') || accs().some(a => a.cur !== 'TRY' && a.cur !== 'XAU');
  if (need && navigator.onLine && (!S.set.ratesAt || Date.now() - S.set.ratesAt > 20 * 3600e3)) ratesAuto(true);
}, 4000);

/* ===================== Ek raporlar ===================== */
Object.assign(REPS, { banka: 'Banka bazlı hesap raporu', kart: 'Kredi kartı borç raporu', maasrap: 'Maaş ve gelir gelişimi', besrap: 'BES raporu', tasarruf: 'Tasarruf oranı raporu' });
EXTRA_REP.banka = (from, to) => {
  const to2 = to > T() ? T() : to, b0 = F.balances(S, F.addDays(from, -1)), b1 = F.balances(S, to2), io = {};
  for (const t of live('tx')) { if (t.date < from || t.date > to2) continue; for (const [a, v] of F.effects(t)) { if (!a) continue; const o = io[a] || (io[a] = [0, 0]); if (v > 0) o[0] += v; else o[1] -= v; } }
  return { head: ['Hesap', 'Banka', 'Tür', 'Başlangıç bakiyesi', 'Giren', 'Çıkan', 'Dönem sonu'], rows: accs(true).map(a => [a.name, a.bank || '—', F.ACCT[a.type] || a.type, b0[a.id] || 0, (io[a.id] || [0])[0], (io[a.id] || [0, 0])[1], b1[a.id] || 0]) };
};
EXTRA_REP.kart = () => ({ head: ['Kart', 'Banka', 'Limit', 'Güncel borç', 'Ekstre borcu', 'Asgari ödeme', 'Son ödeme', 'Gelecek taksit'], rows: accs().filter(a => a.type === 'kk').map(a => { const c = F.card(S, a, T()); return [a.name, a.bank || '—', c.limit, c.total, c.stmtLeft, c.minLeft, c.due ? F.fmtDate(c.due) : '—', c.instLeft || 0]; }) });
EXTRA_REP.maasrap = (from, to, months) => {
  let prev = null;
  return { head: ['Ay', 'Brüt', 'Net (bordro)', 'Kesinti ve vergi', 'Hesaba yatan maaş', 'Diğer gelir', 'Net değişim'], rows: months.map(m => {
    const sl = live('slip').filter(s => s.ym === m), br = sl.reduce((a, s) => a + ((s.v || {}).brut || 0), 0), nt = sl.reduce((a, s) => a + ((s.v || {}).net || 0), 0);
    const fl = F.flows(S, m + '-01', F.ymEnd(m)), sal = fl.incCat.maas || 0, oth = fl.inc - sal, base = nt || sal;
    const ch = prev ? pctTxt(F.pct(base - prev, prev)) : '—'; if (base) prev = base;
    return [F.ymLabel(m), br, nt, br && nt ? br - nt : 0, sal, oth, ch];
  }) };
};
EXTRA_REP.besrap = () => ({ head: ['Sözleşme', 'Şirket', 'Değer tarihi', 'Ödenen katkı', 'Birikim', 'Getiri', 'Devlet katkısı', 'Hak ediş', 'Net varlığa katılan'], rows: besList().map(a => { const p = F.besPos(a, T()), b = p.bes; return [a.name + (a.no ? ' (' + maskNo(a.no) + ')' : ''), a.company, a.valAt ? F.fmtDate(a.valAt) : '—', b.contrib, b.val, pctTxt(F.pct(b.val - b.contrib, b.contrib)), b.stateC, '%' + b.vest, p.value]; }) });
EXTRA_REP.tasarruf = (from, to, months, filt) => ({ head: ['Ay', 'Gelir', 'Gider', 'Biriken', 'Oran'], rows: months.map(m => { const x = F.flows(S, m + '-01', F.ymEnd(m), filt); return [F.ymLabel(m), x.inc, x.exp, x.net, x.inc ? pctTxt(x.rate) : '—']; }) });
