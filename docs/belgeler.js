/* Bütçem · Belgelerim ve Ekstrelerim
   Dosyalar bu cihazda okunur; hiçbir sunucuya veya yapay zekâ servisine gönderilmez.
   Akış: dosya seç → oku (PDF metni, Excel/CSV tablosu veya fotoğraf OCR) → ayrıştır (ekstre.js) → kontrol ve onay → kaydet. */

const DOCCAT = {
  kk: 'Kredi kartı ekstresi', banka: 'Banka hesap hareketleri', bordro: 'Maaş bordrosu', bes: 'BES hesap dökümü',
  fon: 'Yatırım fonu dökümü', borsa: 'Borsa hesap ekstresi', sigorta: 'Sigorta ve birikim belgesi', diger: 'Diğer finansal belge',
};
const DOCHINT = {
  kk: 'İşlemler, taksitler, faiz ve ücretler, ödemeler okunur; kart borcu ödemesi gider sayılmaz.',
  banka: 'Gelen ve giden para, maaş, kart ödemesi, ATM ve hesaplar arası transferler okunur.',
  bordro: 'Brüt, net, kazanç ve kesinti kalemleri okunur; banka hesabına yatan maaşla eşleştirilir.',
  bes: 'Belge arşivlenir. Sözleşme bilgileri Yatırımlarım › BES bölümünden girilir.',
  fon: 'Belge arşivlenir. Fon pozisyonları Yatırımlarım bölümünden girilir.',
  borsa: 'Belge arşivlenir. Hisse pozisyonları Yatırımlarım bölümünden girilir.',
  sigorta: 'Belge arşivlenir.', diger: 'Belge arşivlenir.',
};
const PARSED = ['kk', 'banka', 'bordro'];
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.xls,.xlsx,.csv,application/pdf,image/jpeg,image/png,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const OCR_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

/* ===================== Belgenin aslı: yalnızca bu cihazda (IndexedDB) ===================== */
const DocStore = {
  db: null,
  open() { return this.db || (this.db = new Promise((res, rej) => { const r = indexedDB.open('butcem_belgeler', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
  async put(id, blob) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
  async get(id) { const db = await this.open(); return new Promise((res, rej) => { const r = db.transaction('f').objectStore('f').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); }); },
  async del(id) { const db = await this.open(); return new Promise(res => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').delete(id); t.oncomplete = res; t.onerror = res; }); },
};
async function sha256(buf) {
  if (crypto.subtle) { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 997) s += String.fromCharCode(u[i]); return 'f' + u.length + E.hash(s) + E.hash(s.split('').reverse().join(''));
}

/* ===================== Okuma ===================== */
const kindOf = f => { const n = (f.name || '').toLowerCase(); if (/\.pdf$/.test(n) || f.type === 'application/pdf') return 'pdf'; if (/\.(xlsx|xls)$/.test(n)) return 'xls'; if (/\.csv$/.test(n) || f.type === 'text/csv') return 'csv'; if (/\.(jpe?g|png)$/.test(n) || /^image\//.test(f.type)) return 'img'; return ''; };
async function pdfLib() { await loadScript(CDN + 'pdf.js/3.11.174/pdf.min.js'); await loadScript(CDN + 'pdf.js/3.11.174/pdf.worker.min.js'); return pdfjsLib; }
// PDF metnini satır satır geri kur (aynı yükseklikteki parçalar soldan sağa)
async function pdfText(buf, progress) {
  const lib = await pdfLib(), pdf = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    progress && progress('PDF okunuyor: sayfa ' + i + ' / ' + pdf.numPages);
    const pg = await pdf.getPage(i), tc = await pg.getTextContent(), rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let r = rows.find(r => Math.abs(r.y - y) <= 2.5); if (!r) rows.push(r = { y, items: [] });
      r.items.push({ x, w: it.width || 0, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    pages.push(rows.map(r => { r.items.sort((a, b) => a.x - b.x); let line = '', end = null; for (const it of r.items) { line += (end !== null && it.x - end > 2 ? '  ' : end !== null ? '' : '') + it.s; end = it.x + it.w; } return line.replace(/\s{2,}/g, '  ').trim(); }).join('\n'));
  }
  return { text: pages.join('\n'), pdf };
}
async function pdfImages(pdf, progress) {
  const out = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 10); i++) {
    progress && progress('Taranmış sayfa hazırlanıyor: ' + i);
    const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: 2.2 }), c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; out.push(c);
  }
  return out;
}
async function ocr(images, progress) {
  progress && progress('Fotoğraf okuma aracı yükleniyor (ilk kullanımda yaklaşık 10 MB indirilir)…');
  await loadScript(OCR_URL);
  const w = await Tesseract.createWorker('tur', 1, { logger: m => { if (m.status === 'recognizing text' && progress) progress('Fotoğraf okunuyor: %' + Math.round((m.progress || 0) * 100)); } });
  let text = '';
  try { for (const im of images) { const r = await w.recognize(im); text += r.data.text + '\n'; } }
  finally { await w.terminate(); }
  return text;
}
function decodeText(buf) {
  let t = new TextDecoder('utf-8').decode(buf);
  if (t.includes('\uFFFD')) { try { t = new TextDecoder('windows-1254').decode(buf); } catch { } }
  return t.replace(/^\uFEFF/, '');
}
function csvRows(text) {
  const head = text.split(/\r?\n/).slice(0, 10).join('\n');
  const cnt = c => (head.match(new RegExp('\\' + c, 'g')) || []).length;
  const d = [';', '\t', ','].sort((a, b) => cnt(b) - cnt(a))[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === d) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
async function readFileForDoc(file, docType, progress) {
  const k = kindOf(file), buf = await file.arrayBuffer();
  if (k === 'csv') { const rows = csvRows(decodeText(buf)); return { src: 'tablo', rows }; }
  if (k === 'xls') {
    progress('Excel okunuyor…'); await loadScript(XLSX_URL);
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    let rows = []; for (const n of wb.SheetNames) rows = rows.concat(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }));
    return { src: 'tablo', rows };
  }
  if (k === 'pdf') {
    const { text, pdf } = await pdfText(buf, progress);
    if (text.replace(/\s/g, '').length > 80) return { src: 'pdf', text };
    return { src: 'ocr', text: await ocr(await pdfImages(pdf, progress), progress) };
  }
  if (k === 'img') return { src: 'ocr', text: await ocr([file], progress) };
  throw new Error('Bu dosya türü desteklenmiyor. PDF, JPG, PNG, XLS, XLSX veya CSV yükleyin.');
}

/* ===================== Sayfa ===================== */
UI.docf = UI.docf || '';
P.belgeler = {
  t: 'Belgelerim ve Ekstrelerim',
  top: () => UI.rev ? '' : `<button class="btn pri" data-act="docNew">+ Belge yükle</button>`,
  html() {
    if (UI.rev) return reviewHtml();
    const docs = live('doc').sort((a, b) => (b.up || 0) - (a.up || 0)), f = UI.docf;
    const cnt = k => docs.filter(d => d.cat === k).length;
    let h = `<section class="card dropz" data-act="docNew" role="button" tabindex="0"><div class="dz-ic">${svg(NICON.belgeler)}</div><div class="fill"><b>Ekstre, hesap hareketi veya bordro yükleyin</b><div class="s">PDF, JPG, PNG, XLS, XLSX veya CSV. Dosya bu cihazda okunur, hiçbir sunucuya gönderilmez. Kart ve IBAN numaraları maskelenir.</div></div><span class="btn pri">Dosya seç</span></section>`;
    h += `<div class="chipsel" role="group" aria-label="Belge türü"><button data-act="docF" data-k="" class="${!f ? 'on' : ''}">Tümü (${docs.length})</button>${Object.entries(DOCCAT).map(([k, l]) => `<button data-act="docF" data-k="${k}" class="${f === k ? 'on' : ''}">${String.fromCharCode(65 + Object.keys(DOCCAT).indexOf(k))}) ${l} (${cnt(k)})</button>`).join('')}</div>`;
    const list = docs.filter(d => !f || d.cat === f);
    h += `<section class="card">${list.length ? '<div class="list">' + list.map(docRow).join('') + '</div>' : `<p class="empty">${docs.length ? 'Bu türde belge yok.' : 'Henüz belge yüklenmedi. Geçmiş aylara ait ekstrelerinizi yükleyerek harcama geçmişinizi oluşturabilirsiniz; aynı ekstreyi tekrar yüklemek mükerrer kayıt oluşturmaz.'}</p>`}</section>`;
    const learned = Object.keys(S.set.catRules || {}).length;
    h += `<p class="note">Okunan belgeler: ${docs.filter(d => PARSED.includes(d.cat)).length} · eklenen işlem: ${docs.reduce((a, d) => a + ((d.stats || {}).added || 0), 0)} · öğrenilen kategori kuralı: ${learned}${learned ? ' (<a href="#" data-act="ruleList">göster</a>)' : ''}</p>`;
    return h;
  },
};
function docRow(d) {
  const st = d.stats || {}, acc = accOf(d.acc);
  return `<div class="it" style="align-items:flex-start"><span class="dtag">${esc(String.fromCharCode(65 + Object.keys(DOCCAT).indexOf(d.cat)))}</span><div class="fill"><div class="t">${esc(d.name)}</div>
    <div class="s">${esc(DOCCAT[d.cat])}${d.bank ? ' · ' + esc(d.bank) : ''}${acc ? ' · ' + esc(acc.name) : ''}${d.period ? ' · dönem ' + esc(d.period) : ''} · yüklendi ${F.fmtDate(F.iso(new Date(d.up)))}</div>
    ${PARSED.includes(d.cat) && d.cat !== 'bordro' ? `<div class="s">${st.read || 0} işlem okundu · ${st.added || 0} eklendi${st.dup ? ' · ' + st.dup + ' zaten kayıtlıydı' : ''}${st.skipped ? ' · ' + st.skipped + ' atlandı' : ''}${d.check ? ` · <span class="${d.check.ok === true ? 'pos' : d.check.ok === false ? 'neg' : 'mut'}">${d.check.ok === true ? 'toplam tuttu' : d.check.ok === false ? 'toplam tutmadı' : 'toplam kontrol edilemedi'}</span>` : ''}</div>` : ''}
    ${d.note ? `<div class="s">${esc(d.note)}</div>` : ''}</div>
    <div class="row" style="justify-content:flex-end">${d.file ? `<button class="btn sm" data-act="docOpen" data-id="${esc(d.id)}">Aç</button>` : ''}${(st.added || 0) ? `<button class="btn sm" data-act="docTx" data-id="${esc(d.id)}">İşlemler</button>` : ''}<button class="btn sm dng" data-act="docDel" data-id="${esc(d.id)}">Sil</button></div></div>`;
}

/* ===================== Yükleme ===================== */
function docNew() {
  const kk = accs().filter(a => a.type === 'kk'), bk = accs().filter(a => a.type !== 'kk');
  openForm({
    title: 'Belge yükle', data: { cat: UI.docf || 'kk', acc: '', keep: S.set.docKeep !== false },
    fields: [
      { id: 'cat', l: 'Belge türü', t: 'select', o: Object.entries(DOCCAT).map(([k, l], i) => [k, String.fromCharCode(65 + i) + ') ' + l]), req: 1, full: 1 },
      { t: 'info', key: 'hint', html: v => `<p class="note" style="margin:0">${DOCHINT[v.cat]}</p>` },
      { id: 'acc', l: 'Hangi kart?', t: 'select', o: () => [['', '— Seçin —']].concat(kk.map(a => [a.id, a.name + (a.bank ? ' · ' + a.bank : '')])).concat([['_new', '+ Yeni kredi kartı ekle']]), show: v => v.cat === 'kk', full: 1 },
      { id: 'acc2', l: 'Hangi hesap?', t: 'select', o: () => [['', '— Seçin —']].concat(bk.map(a => [a.id, a.name + (a.bank ? ' · ' + a.bank : '')])).concat([['_new', '+ Yeni hesap ekle']]), show: v => v.cat === 'banka', full: 1 },
      { id: 'keep', l: 'Belgenin aslını bu cihazda sakla (yalnızca bu tarayıcıda durur)', t: 'check', full: 1 },
      { t: 'info', key: 'f', html: '<div class="fl full"><label for="docfile">Dosya</label><input type="file" id="docfile" accept="' + ACCEPT + '"><div class="hint">PDF, JPG, PNG, XLS, XLSX veya CSV · en fazla 25 MB</div></div>' },
    ],
    check: v => {
      if (v.cat === 'kk' && !v.acc) return 'Ekstrenin ait olduğu kartı seçin.';
      if (v.cat === 'banka' && !v.acc2) return 'Hareketlerin ait olduğu hesabı seçin.';
      const f = $('#docfile') && $('#docfile').files[0]; if (!f) return 'Bir dosya seçin.';
      if (!kindOf(f)) return 'Bu dosya türü desteklenmiyor.'; if (f.size > 25 * 1048576) return 'Dosya 25 MB’tan büyük.';
    },
    onSave: v => {
      const file = $('#docfile').files[0]; setS({ docKeep: !!v.keep });
      const acc = v.cat === 'kk' ? v.acc : v.cat === 'banka' ? v.acc2 : '';
      if (acc === '_new') { setTimeout(() => { toast('Önce ' + (v.cat === 'kk' ? 'kartı' : 'hesabı') + ' ekleyin, sonra belgeyi yükleyin.'); accForm(); if (v.cat === 'kk') { FORM.setV('type', 'kk'); FORM.sync(); } }, 50); return; }
      setTimeout(() => processDoc(file, v.cat, acc, !!v.keep), 30);
    },
  });
}
function busy(msg) {
  dlg.innerHTML = `<div class="mh"><h3>Belge okunuyor</h3></div><div class="mb"><div class="full"><div class="spin" aria-hidden="true"></div><p id="busyMsg" class="note" role="status">${esc(msg)}</p></div></div>`;
  dlg.onclick = null; if (!dlg.open) dlg.showModal();
  return m => { const e = $('#busyMsg'); if (e) e.textContent = m; };
}
async function processDoc(file, cat, acc, keep) {
  const progress = busy('Dosya hazırlanıyor…');
  try {
    const buf = await file.arrayBuffer(), hash = await sha256(buf);
    const same = live('doc').find(d => d.hash === hash);
    if (same) { dlg.close(); return alertBox('Bu belge daha önce yüklendi', `“${esc(same.name)}” ${F.fmtDate(F.iso(new Date(same.up)))} tarihinde yüklenmiş. Aynı belge ikinci kez eklenmez; böylece kayıtlar mükerrer olmaz.`); }
    const base = { id: F.uid('doc'), cat, acc, name: file.name.slice(0, 140), size: file.size, type: file.type, hash, up: Date.now() };
    if (!PARSED.includes(cat)) {
      if (keep) { await DocStore.put(base.id, file); base.file = 1; }
      put('doc', { ...base, note: '' }); dlg.close(); toast('Belge arşivlendi.'); UI.docf = cat; render(); return;
    }
    const got = await readFileForDoc(file, cat, progress);
    if (cat === 'bordro') { dlg.close(); return payslipFromDoc(got, base, keep ? file : null); }
    let parsed;
    if (got.src === 'tablo') {
      const map = E.mapColumns(got.rows);
      if (!map) { dlg.close(); return mapColumnsDlg(got.rows, cat, m => finishParse(E.parseTable(got.rows, m), got, base, file, keep)); }
      parsed = { ...E.parseTable(got.rows, map), bank: E.bank(got.rows.slice(0, 15).map(r => r.join(' ')).join(' ')), head: {} };
    } else parsed = E.parseText(got.text, cat);
    finishParse(parsed, got, base, file, keep);
  } catch (e) {
    console.error(e); if (dlg.open) dlg.close();
    alertBox('Belge okunamadı', esc(e && e.message && !/^[A-Z]/.test(e.message) ? 'Hata: ' + e.message : (e && e.message) || 'Dosya açılamadı.') + '<br><br>Dosya şifreli veya bozuk olabilir. Bankanızın internet şubesinden indirdiğiniz PDF veya Excel dosyasını deneyin.');
  }
}
function alertBox(title, html) {
  dlg.innerHTML = `<div class="mh"><h3>${esc(title)}</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="mb"><p class="full" style="margin:0">${html}</p></div><div class="mf"><button class="btn pri" data-x>Tamam</button></div>`;
  dlg.onclick = e => { if (e.target.closest('[data-x]')) dlg.close(); }; if (!dlg.open) dlg.showModal();
}
function mapColumnsDlg(rows, cat, done) {
  const sample = rows.filter(r => r && r.some(c => String(c).trim())).slice(0, 6), n = Math.max(...sample.map(r => r.length));
  const cols = [['-1', '—']].concat([...Array(n)].map((_, i) => [String(i), (i + 1) + '. sütun: ' + String(sample[0][i] ?? '').slice(0, 18)]));
  const sel = (id, l) => `<div class="fl"><label for="${id}">${l}</label><select id="${id}">${cols.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></div>`;
  dlg.innerHTML = `<div class="mh"><h3>Sütunları eşleştirin</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="mb"><p class="full note" style="margin:0">Tablonun başlıkları tanınmadı. Hangi sütunun ne olduğunu seçin.</p>
    <div class="full scroll"><table><tbody>${sample.map(r => `<tr>${[...Array(n)].map((_, i) => `<td>${esc(String(r[i] ?? '').slice(0, 24))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${sel('mD', 'Tarih')}${sel('mA', 'Açıklama')}${sel('mT', 'Tutar (eksi/artı işaretli)')}${sel('mB', 'Borç / çıkan')}${sel('mC', 'Alacak / giren')}${sel('mK', 'Bakiye')}<p class="err" id="mErr"></p></div>
    <div class="mf"><button class="btn" data-x>Vazgeç</button><button class="btn pri" id="mOk">Devam</button></div>`;
  dlg.onclick = e => { if (e.target.closest('[data-x]')) dlg.close(); };
  dlg.showModal();
  $('#mOk').onclick = () => {
    const g = id => +$('#' + id).value, m = { head: -1, date: g('mD'), desc: g('mA'), amt: g('mT'), debit: g('mB'), credit: g('mC'), bal: g('mK'), inst: -1 };
    if (m.date < 0 || m.desc < 0 || (m.amt < 0 && m.debit < 0 && m.credit < 0)) { $('#mErr').textContent = 'Tarih, açıklama ve tutar (veya borç/alacak) sütunlarını seçin.'; return; }
    dlg.close(); done(m);
  };
}
function finishParse(parsed, got, base, file, keep) {
  if (dlg.open) dlg.close();
  const cat = base.cat, acc = accOf(base.acc), rules = S.set.catRules || {};
  const ids = E.ids(parsed.rows, base.acc), existing = new Set(S.tx.filter(t => !t.del).map(t => t.id));
  const cardFrom = acc && acc.type === 'kk' ? (acc.payAcc || (accs().find(a => a.type === 'vadesiz') || {}).id || '') : '';
  const cards = accs().filter(a => a.type === 'kk'), cash = accs().find(a => a.type === 'nakit');
  const rows = parsed.rows.map((r, i) => {
    const c = E.classify(r, cat, rules), id = ids[i];
    const row = { i, id, r, ...c, inc: true, ocr: got.src === 'ocr', st: 'yeni', guess: c.cat + '|' + c.sub };
    if (row.kind === 'transfer') {
      if (cat === 'kk') { row.from = row.type === 'nakit' ? base.acc : cardFrom; row.to = row.type === 'nakit' ? (cash || {}).id || '' : base.acc; }
      else { row.from = row.type === 'transfer_in' ? '' : base.acc; row.to = row.type === 'transfer_in' ? base.acc : row.type === 'kartodeme' ? (cards.length === 1 ? cards[0].id : '') : row.type === 'nakit' ? (cash || {}).id || '' : ''; }
    }
    if (existing.has(id)) { row.st = 'var'; row.inc = false; }
    else {
      const probe = toTx(row, base, parsed);
      const dup = probe && (row.kind === 'transfer' ? findTransferDup(probe) : F.findDuplicate(S, probe));
      if (dup) { row.st = 'benzer'; row.inc = false; row.dupOf = dup.id; }
    }
    if (row.ocr) row.unsure = true;
    return row;
  });
  const check = E.check(parsed, cat);
  UI.rev = { base, parsed: { bank: parsed.bank, head: parsed.head || {}, unread: parsed.unread || [] }, rows, check, src: got.src, keep, file, onlyUnsure: false, updCard: !!(acc && acc.type === 'kk' && parsed.head && (parsed.head.cut || parsed.head.limit)) };
  location.hash = 'belgeler'; render(); window.scrollTo(0, 0);
}
// Kart ödemesi: aynı karta ±3 gün içinde aynı tutarlı transfer varsa aynı ödemedir (kart ekstresi ve banka hareketi ikisi birden yüklenince)
function findTransferDup(t) {
  return live('tx').find(x => x.kind === 'transfer' && x.id !== t.id && ((x.to === t.to && t.to) || (x.acc === t.acc && x.to === t.to)) && x.amt === t.amt && Math.abs(F.diffDays(x.date, t.date)) <= 3) || null;
}
function toTx(row, base, parsed) {
  const r = row.r, o = { id: row.id, date: r.date, desc: r.desc, amt: r.k, docId: base.id, src: 'belge', ts: Date.now() };
  if (row.kind === 'gider') Object.assign(o, { kind: 'gider', acc: base.acc, cat: row.cat || 'diger', sub: row.sub || '' });
  else if (row.kind === 'gelir') Object.assign(o, { kind: 'gelir', acc: base.acc, cat: row.cat || 'digergelir' });
  else if (row.kind === 'transfer') { if (!row.from || !row.to || row.from === row.to) return null; Object.assign(o, { kind: 'transfer', acc: row.from, to: row.to }); if ((accOf(row.to) || {}).type === 'kk') o.cardPay = 1; }
  else return null;
  if (r.inst) o.instInfo = r.inst;
  if (base.cat === 'kk' && parsed && parsed.head && parsed.head.cut) o.cut = parsed.head.cut;
  return o;
}

/* ===================== Kontrol ve onay ekranı ===================== */
const RTYPE = { harcama: 'Harcama', ucret: 'Faiz / ücret', iade: 'İade (gelir)', gelir: 'Gelir', maas: 'Maaş', faiz: 'Faiz geliri', odeme: 'Kart borcu ödemesi', kartodeme: 'Kredi kartı ödemesi', nakit: 'Nakit çekim', transfer: 'Hesaplar arası transfer', transfer_in: 'Gelen transfer', atla: 'Atla' };
const typeKind = t => ['harcama', 'ucret'].includes(t) ? 'gider' : ['iade', 'gelir', 'maas', 'faiz'].includes(t) ? 'gelir' : t === 'atla' ? 'atla' : 'transfer';
function reviewHtml() {
  const R = UI.rev, b = R.base, h = R.parsed.head, rows = R.rows, acc = accOf(b.acc);
  const nOk = rows.filter(x => !x.unsure).length, nUn = rows.filter(x => x.unsure).length, nUnread = R.parsed.unread.length;
  const sel = rows.filter(x => x.inc), needCat = sel.filter(x => x.kind === 'gider' && !x.cat).length, needAcc = sel.filter(x => x.kind === 'transfer' && (!x.from || !x.to || x.from === x.to)).length;
  const fld = (l, v) => `<div class="kv"><span>${l}</span><span>${v == null || v === '' ? '<span class="mut">okunamadı</span>' : v}</span></div>`;
  let x = `<div class="row" style="margin-bottom:12px"><button class="btn sm" data-act="revCancel">‹ Vazgeç</button><span class="fill"></span><span class="note">${esc(b.name)}</span></div>
  <div class="kpis rk"><div><div class="lbl">Okunan işlem</div><div class="big">${rows.length}</div></div><div><div class="lbl">Başarıyla okunan</div><div class="big pos">${nOk}</div></div><div><div class="lbl">Emin olunamayan</div><div class="big ${nUn ? 'wrn' : ''}">${nUn}</div></div><div><div class="lbl">Okunamayan satır</div><div class="big ${nUnread ? 'neg' : ''}">${nUnread}</div></div></div>
  <div class="grid" style="margin-top:14px">
  ${card('Belge bilgileri', `${fld('Belge türü', esc(DOCCAT[b.cat]))}${fld('Banka', esc(R.parsed.bank))}${fld(b.cat === 'kk' ? 'Kart' : 'Hesap', acc ? esc(acc.name) : '')}${b.cat === 'kk' ? fld('Hesap kesim tarihi', h.cut && F.fmtDate(h.cut)) + fld('Son ödeme tarihi', h.due && F.fmtDate(h.due)) + fld('Dönem borcu', h.stmt != null ? M(h.stmt) : null) + fld('Asgari ödeme', h.min != null ? M(h.min) : null) + fld('Önceki dönem borcu', h.prev != null ? M(h.prev) : null) : fld('Devir bakiyesi', h.open != null ? M(h.open) : null)}${fld('Okuma yöntemi', R.src === 'ocr' ? 'Fotoğraftan metin tanıma (her satırı kontrol edin)' : R.src === 'pdf' ? 'PDF metni' : 'Tablo (CSV / Excel)')}${R.updCard ? `<label class="chkl"><input type="checkbox" id="updCard" ${R.updCardOn !== false ? 'checked' : ''}> Kartın kesim ve son ödeme günlerini${h.limit ? ', limitini' : ''} bu ekstreye göre güncelle</label>` : ''}`, 'c6')}
  ${card('Toplam kontrolü', `<p class="${R.check.ok === true ? 'pos' : R.check.ok === false ? 'neg' : 'wrn'}" style="margin-top:0"><b>${R.check.ok === true ? '✓ Tutuyor' : R.check.ok === false ? '✗ Tutmuyor' : 'Kontrol edilemedi'}</b></p><p style="margin:0 0 8px">${esc(R.check.msg)}</p>${kv(b.cat === 'kk' ? 'Okunan harcama + ücret' : 'Okunan çıkışlar', M(R.check.spend))}${kv(b.cat === 'kk' ? 'Okunan ödeme + iade' : 'Okunan girişler', M(R.check.credit))}${nUnread ? `<details style="margin-top:8px"><summary>Okunamayan ${nUnread} satırı göster</summary><div class="note" style="white-space:pre-wrap;margin-top:6px">${R.parsed.unread.slice(0, 50).map(esc).join('\n')}</div></details>` : ''}`, 'c6')}
  </div>`;
  if (!rows.length) return x + `<section class="card" style="margin-top:14px"><p class="empty">Belgede tarih ve tutar içeren işlem satırı bulunamadı. Belge farklı bir biçimde olabilir: bankanızın internet şubesinden Excel veya CSV olarak indirmeyi deneyin. Hiçbir kayıt eklenmedi.</p><div class="row" style="justify-content:center"><button class="btn" data-act="revCancel">Kapat</button>${R.keep ? '<button class="btn pri" data-act="revArchive">Yalnızca belgeyi arşivle</button>' : ''}</div></section>`;
  const vis = rows.filter(r => !R.onlyUnsure || r.unsure || r.st !== 'yeni');
  x += `<section class="card" style="margin-top:14px"><div class="row" style="margin-bottom:10px"><h2 class="fill" style="margin:0">İşlemler</h2><label class="chkl"><input type="checkbox" data-act="revOnly" ${R.onlyUnsure ? 'checked' : ''}> Yalnızca kontrol gerekenler</label>
    <select id="revBulk" aria-label="Seçilenlerin kategorisi"><option value="">Seçilenlere kategori ver…</option>${catOpts('gider').map(([a, l]) => `<option value="${esc(a)}">${esc(l)}</option>`).join('')}</select></div>
    <div class="scroll"><table class="rev"><thead><tr><th><input type="checkbox" data-act="revAll" aria-label="Tümünü seç" ${rows.every(r => r.inc || r.st !== 'yeni') ? 'checked' : ''}></th><th>Tarih</th><th>Açıklama</th><th class="r">Tutar</th><th>Tür</th><th>Kategori / hesap</th></tr></thead><tbody>${vis.map(revRow).join('')}</tbody></table></div>
    <p class="note">Kart borcu ödemeleri, hesaplar arası transferler ve nakit çekimler gelir veya gider sayılmaz. Emin olunamayan satırlar sarı işaretlidir; belgede olmayan bilgi doldurulmaz. Elle seçtiğiniz kategoriler bir sonraki belgede aynı işyeri için otomatik kullanılır.</p></section>`;
  x += `<div class="revbar"><div class="fill">${sel.length} işlem eklenecek${rows.filter(r => r.st === 'var').length ? ' · ' + rows.filter(r => r.st === 'var').length + ' zaten kayıtlı (atlanacak)' : ''}${needCat ? ` · <span class="wrn">${needCat} işlemin kategorisi seçilmedi</span>` : ''}${needAcc ? ` · <span class="neg">${needAcc} transferin hesabı eksik</span>` : ''}</div>${needCat ? '<label class="chkl"><input type="checkbox" id="revDiger"> Seçilmeyenleri “Diğer” olarak kaydet</label>' : ''}<button class="btn pri" data-act="revSave"${sel.length ? '' : ' disabled'}>Onayla ve kaydet</button></div>`;
  return x;
}
function revRow(x) {
  const r = x.r, inflow = UI.rev.base.cat === 'kk' ? (r.neg || r.credit) : r.credit;
  const types = UI.rev.base.cat === 'kk' ? ['harcama', 'ucret', 'odeme', 'iade', 'nakit', 'atla'] : ['harcama', 'ucret', 'gelir', 'maas', 'faiz', 'iade', 'kartodeme', 'nakit', 'transfer', 'transfer_in', 'atla'];
  const accO = (v, filt) => `<option value="">— hesap —</option>` + accs().filter(filt || (() => true)).map(a => `<option value="${esc(a.id)}"${a.id === v ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
  let right;
  if (x.kind === 'gider') right = `<select data-rf="cat" data-i="${x.i}" aria-label="Kategori" class="${x.cat ? '' : 'need'}"><option value="">— seçin —</option>${catOpts('gider').map(([a, l]) => `<option value="${esc(a)}"${a === x.cat ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${x.cat ? `<select data-rf="sub" data-i="${x.i}" aria-label="Alt kategori">${subOpts(x.cat).map(([a, l]) => `<option value="${esc(a)}"${a === x.sub ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}`;
  else if (x.kind === 'gelir') right = `<select data-rf="cat" data-i="${x.i}" aria-label="Gelir kategorisi">${catOpts('gelir').map(([a, l]) => `<option value="${esc(a)}"${a === x.cat ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  else if (x.kind === 'transfer') right = `<span class="tr2"><select data-rf="from" data-i="${x.i}" aria-label="Gönderen hesap" class="${x.from ? '' : 'need'}">${accO(x.from)}</select> → <select data-rf="to" data-i="${x.i}" aria-label="Alan hesap" class="${x.to ? '' : 'need'}">${accO(x.to)}</select></span>`;
  else right = '<span class="mut">eklenmeyecek</span>';
  const tag = x.st === 'var' ? '<span class="tag">zaten kayıtlı</span>' : x.st === 'benzer' ? '<span class="tag w">benzer kayıt var</span>' : x.unsure ? `<span class="tag w">kontrol edin</span>` : '';
  return `<tr class="${x.unsure && x.st === 'yeni' ? 'uns' : ''}${x.inc ? '' : ' off'}"><td><input type="checkbox" data-act="revInc" data-i="${x.i}" ${x.inc ? 'checked' : ''} ${x.st === 'var' ? 'disabled' : ''} aria-label="Ekle"></td><td class="nw">${F.fmtDate(r.date)}</td>
    <td><div>${esc(r.desc || '(açıklama yok)')}</div><div class="s">${r.inst ? `<span class="tag a">${r.inst.n}/${r.inst.of} taksit</span> ` : ''}${tag}${x.why ? ' ' + esc(x.why) : ''}</div></td>
    <td class="r nw ${inflow ? 'pos' : ''}">${inflow ? '+' : ''}${M(r.k)}</td>
    <td><select data-rf="type" data-i="${x.i}" aria-label="Tür">${types.map(t => `<option value="${t}"${t === (x.kind === 'atla' ? 'atla' : x.type) ? ' selected' : ''}>${RTYPE[t]}</option>`).join('')}</select></td><td>${right}</td></tr>`;
}
document.addEventListener('change', e => {
  const el = e.target; if (!UI.rev) return;
  if (el.matches('input[type=checkbox][data-act^=rev]')) { ACT[el.dataset.act](el); return; }
  if (el.dataset.rf) {
    const x = UI.rev.rows[+el.dataset.i], f = el.dataset.rf, v = el.value;
    if (f === 'type') {
      x.type = v; x.kind = typeKind(v); x.inc = v !== 'atla' && x.st !== 'var';
      if (x.kind === 'gelir') x.cat = v === 'maas' ? 'maas' : v === 'faiz' ? 'faiz' : v === 'iade' ? 'iade' : 'digergelir';
      if (x.kind === 'gider' && v === 'ucret' && !x.cat) { x.cat = 'finans'; x.sub = 'Banka komisyonu'; }
      if (x.kind === 'gider' && !CATIDS().includes(x.cat)) { x.cat = ''; x.sub = ''; }
      if (x.kind === 'transfer') { const b = UI.rev.base, cash = accs().find(a => a.type === 'nakit'), cards = accs().filter(a => a.type === 'kk'), bacc = accOf(b.acc);
        if (v === 'odeme') { x.from = (bacc && bacc.payAcc) || ''; x.to = b.acc; } else if (v === 'kartodeme') { x.from = b.acc; x.to = cards.length === 1 ? cards[0].id : ''; } else if (v === 'nakit') { x.from = b.acc; x.to = (cash || {}).id || ''; } else if (v === 'transfer_in') { x.from = ''; x.to = b.acc; } else { x.from = b.acc; x.to = ''; } }
      x.unsure = false;
    } else if (f === 'cat') { x.cat = v; x.sub = ''; x.unsure = false; x.picked = 1; }
    else if (f === 'sub') { x.sub = v; x.picked = 1; }
    else if (f === 'from' || f === 'to') x[f] = v;
    render();
  } else if (el.id === 'revBulk' && el.value) {
    for (const x of UI.rev.rows) if (x.inc && x.kind === 'gider') { x.cat = el.value; x.sub = ''; x.unsure = false; x.picked = 1; }
    render();
  } else if (el.id === 'updCard') UI.rev.updCardOn = el.checked;
});
const CATIDS = () => catOpts('gider').map(([a]) => a);
Object.assign(ACT, {
  docNew: () => docNew(),
  docF: e => { UI.docf = e.dataset.k; render(); },
  revCancel: () => { UI.rev = null; render(); },
  revOnly: e => { UI.rev.onlyUnsure = e.checked; render(); },
  revInc: e => { UI.rev.rows[+e.dataset.i].inc = e.checked; render(); },
  revAll: e => { for (const x of UI.rev.rows) if (x.st !== 'var') x.inc = e.checked && x.kind !== 'atla'; render(); },
  revArchive: async () => { const R = UI.rev; if (R.keep && R.file) { await DocStore.put(R.base.id, R.file); } put('doc', { ...R.base, file: R.keep ? 1 : 0, stats: { read: 0, added: 0 }, note: 'İşlem satırı okunamadı.' }); UI.rev = null; toast('Belge arşivlendi.'); render(); },
  revSave: async () => {
    const R = UI.rev, sel = R.rows.filter(x => x.inc && x.kind !== 'atla');
    const toDiger = $('#revDiger') && $('#revDiger').checked;
    if (sel.some(x => x.kind === 'gider' && !x.cat) && !toDiger) return toast('Kategorisi seçilmemiş işlemler var. Seçin veya “Diğer olarak kaydet” kutusunu işaretleyin.');
    if (sel.some(x => x.kind === 'transfer' && (!x.from || !x.to || x.from === x.to))) return toast('Bazı transferlerde gönderen veya alan hesap eksik.');
    const rules = { ...(S.set.catRules || {}) };
    let added = 0;
    for (const x of sel) {
      if (x.kind === 'gider' && !x.cat) { x.cat = 'diger'; x.sub = 'Diğer'; }
      const o = toTx(x, R.base, R.parsed); if (!o) continue;
      putTx(o); added++;
      if (x.picked && x.kind === 'gider' && x.guess !== x.cat + '|' + x.sub) { const k = E.ruleKey(x.r.desc); if (k.length >= 3) rules[k] = [x.cat, x.sub || '']; }
    }
    const h = R.parsed.head, acc = accOf(R.base.acc), keys = Object.keys(rules);
    if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete rules[k];
    const patch = { catRules: rules };
    if (R.updCard && R.updCardOn !== false && acc && acc.type === 'kk') {
      const a2 = { ...acc }; if (h.cut) a2.cutDay = +h.cut.slice(8); if (h.due) a2.dueDay = +h.due.slice(8); if (h.limit && h.limit > 0) a2.limit = h.limit; if (R.parsed.bank && !a2.bank) a2.bank = R.parsed.bank; put('acc', a2);
    }
    if (R.keep && R.file) { try { await DocStore.put(R.base.id, R.file); } catch { R.keep = false; } }
    const period = h.cut ? F.fmtDate(h.cut) : (() => { const ds = R.rows.map(x => x.r.date).sort(); return ds.length ? F.fmtDate(ds[0]) + ' – ' + F.fmtDate(ds[ds.length - 1]) : ''; })();
    put('doc', { ...R.base, file: R.keep ? 1 : 0, bank: R.parsed.bank || '', period, head: { cut: h.cut || null, due: h.due || null, stmt: h.stmt ?? null, min: h.min ?? null }, check: { ok: R.check.ok, msg: R.check.msg }, src: R.src,
      stats: { read: R.rows.length, added, dup: R.rows.filter(x => x.st !== 'yeni').length, skipped: R.rows.length - added - R.rows.filter(x => x.st !== 'yeni' && !x.inc).length, unsure: R.rows.filter(x => x.unsure).length, unread: R.parsed.unread.length } });
    setS(patch);
    UI.rev = null; toast(added + ' işlem eklendi.'); render();
  },
  docOpen: async e => {
    const d = S.doc.find(x => x.id === e.dataset.id), blob = d && await DocStore.get(d.id).catch(() => null);
    if (!blob) return toast('Belgenin aslı bu cihazda bulunamadı.');
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; if (!/pdf|image/.test(blob.type)) a.download = d.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  },
  docTx: e => { UI.tf = { q: '', docId: e.dataset.id }; UI.tpage = 0; location.hash = 'islemler'; render(); },
  docDel: async e => {
    const d = S.doc.find(x => x.id === e.dataset.id); if (!d) return;
    const txs = live('tx').filter(t => t.docId === d.id);
    dlg.innerHTML = `<div class="mh"><h3>Belgeyi sil</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="mb"><p class="full" style="margin:0">“${esc(d.name)}” silinsin mi?${txs.length ? ` Bu belgeden eklenen <b>${txs.length} işlem</b> var.` : ''}</p></div><div class="mf"><button class="btn" data-x>Vazgeç</button>${txs.length ? '<button class="btn" data-k="doc">Yalnızca belgeyi sil</button><button class="btn dngb" data-k="all">Belgeyi ve işlemlerini sil</button>' : '<button class="btn dngb" data-k="doc">Sil</button>'}</div>`;
    dlg.onclick = async ev => {
      if (ev.target.closest('[data-x]')) return dlg.close();
      const b = ev.target.closest('[data-k]'); if (!b) return;
      if (b.dataset.k === 'all') for (const t of txs) dropTx(t.id);
      await DocStore.del(d.id); drop('doc', d.id); dlg.close(); toast('Belge silindi.'); render();
    };
    dlg.showModal();
  },
  ruleList: () => {
    const r = S.set.catRules || {};
    dlg.innerHTML = `<div class="mh"><h3>Öğrenilen kategori kuralları</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="mb"><div class="full list">${Object.entries(r).map(([k, [c, s]]) => `<div class="it"><span class="fill">${esc(k)}</span><span class="s">${esc(catName(c))}${s ? ' / ' + esc(s) : ''}</span><button class="btn sm dng" data-del="${esc(k)}">Sil</button></div>`).join('') || '<p class="empty">Kural yok.</p>'}</div></div>`;
    dlg.onclick = ev => { if (ev.target.closest('[data-x]')) return dlg.close(); const k = ev.target.closest('[data-del]'); if (k) { const n = { ...(S.set.catRules || {}) }; delete n[k.dataset.del]; setS({ catRules: n }); ACT.ruleList(); render(); } };
    if (!dlg.open) dlg.showModal();
  },
});
// İşlemler sayfası: belgeye göre süzme
{
  const base = txFiltered;
  txFiltered = function () { const d = UI.tf.docId; const a = base(); return d ? a.filter(t => t.docId === d) : a; };
}

/* ===================== Maaş bordrosu ===================== */
async function payslipFromDoc(got, base, file) {
  const text = got.src === 'tablo' ? got.rows.map(r => r.filter(c => String(c).trim() !== '').join('  ')).join('\n') : got.text;
  const ps = E.payslip(text);
  if (file) { try { await DocStore.put(base.id, file); base.file = 1; } catch { } }
  const n = ps.found.length;
  put('doc', { ...base, period: ps.ym ? F.ymLabel(ps.ym) : '', src: got.src, stats: { read: n }, note: n ? n + ' bordro kalemi okundu.' : 'Bordro kalemleri okunamadı.' });
  if (!n) return alertBox('Bordro okunamadı', 'Belgede tanınan bir bordro kalemi (brüt, net, vergi, kesinti) bulunamadı. Belge arşivlendi; bordroyu Maaş ve bordro sayfasından elle girebilirsiniz.');
  const read = {};
  for (const [k, val] of Object.entries(ps.v)) read[k] = F.fmtNum(val);
  if (ps.ym) read.ym = ps.ym;
  read.title = (ps.ym ? F.ymLabel(ps.ym) + ' ' : '') + 'bordrosu';
  read.note = 'Belgeden okundu: ' + base.name + (got.src === 'ocr' ? ' (fotoğraftan; her kalemi kontrol edin)' : '');
  UI.docf = 'bordro'; location.hash = 'maas'; render();
  slipForm(null, read);
}
// Banka hareketindeki maaş: aynı ay için bordrodan veya elle girilmiş maaş geliri varsa ikinci kez sayılmaz
{
  const fp = finishParse;
  finishParse = function (parsed, got, base, file, keep) {
    fp(parsed, got, base, file, keep);
    if (!UI.rev) return;
    for (const x of UI.rev.rows) {
      if (x.kind !== 'gelir' || x.cat !== 'maas' || x.st !== 'yeni') continue;
      const ym = x.r.date.slice(0, 7), ex = live('tx').find(t => t.kind === 'gelir' && t.cat === 'maas' && F.ym(t.date) === ym);
      if (ex) { x.st = 'benzer'; x.inc = false; x.why = 'Bu ayın maaşı zaten kayıtlı (' + M(ex.amt) + (String(ex.id).startsWith('slip_') ? ', bordrodan' : '') + '). Aynı gelir iki kez sayılmaz.'; }
    }
    render();
  };
}
