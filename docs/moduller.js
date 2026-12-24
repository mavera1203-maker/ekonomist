/* Kişisel Finans — Aşama 3 (maaş ve bordro), Aşama 4 (yatırım), Aşama 5 (asistan, belge okuma, dışa aktarma).
 * app.js'deki ortak yardımcıları (S, UI, F, put, putTx, openForm, render…) kullanır. */
'use strict';

/* ===================== Ortak: Claude, belge, kütüphane ===================== */
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/';
const loaded = {};
const loadScript = src => loaded[src] || (loaded[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('Kütüphane yüklenemedi')); }; document.head.appendChild(s); }));
const cap = {};
async function useCap(name) {
  if (name in cap) return cap[name];
  try { cap[name] = window.claude && claude.use ? await claude.use(name) : null; } catch { cap[name] = null; }
  return cap[name];
}
const AI_ERR = {
  not_granted: 'Claude kullanımına izin verilmedi.', sampling_disabled: 'Claude bu hesapta kullanılamıyor.', rate_limited: 'Çok sık istek yapıldı veya kullanım sınırına ulaşıldı. Biraz sonra tekrar deneyin.',
  image_rejected: 'Dosya okunamadı. JPG, PNG veya PDF deneyin.', images_unavailable: 'Bu görünümde görsel gönderilemiyor.', invalid_json: 'Yanıt anlaşılamadı. Tekrar deneyin.',
  session_expired: 'Oturum süresi doldu; yeniden giriş yapın.', refused: 'Bu istek yanıtlanamadı.', cancelled: 'Durduruldu.', prompt_too_large: 'Gönderilecek veri çok büyük.',
};
const aiErr = e => AI_ERR[e && e.code] || 'Claude’a ulaşılamadı. Tekrar deneyin.';

// PDF -> metin ve sayfa görüntüleri; görsel -> kendisi
async function readDoc(file, maxPages = 3) {
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) return { text: '', images: [file] };
  await loadScript(CDN + 'pdf.js/3.11.174/pdf.min.js');
  await loadScript(CDN + 'pdf.js/3.11.174/pdf.worker.min.js');
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  let text = ''; const images = [];
  for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i++) {
    const pg = await pdf.getPage(i), tc = await pg.getTextContent();
    text += tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
    const vp = pg.getViewport({ scale: 2 }), c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height;
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    images.push(await new Promise(r => c.toBlob(r, 'image/png')));
  }
  return { text: text.trim(), images };
}
// Claude'a belge sor: PDF metni varsa metin, yoksa görsel
async function askDoc(file, prompt) {
  const sample = await useCap('sample'); if (!sample) throw { code: 'not_granted' };
  const d = await readDoc(file);
  if (d.text.replace(/\s/g, '').length > 300) return sample.json(prompt + '\n\nBELGE METNİ:\n' + d.text.slice(0, 60000), { modelTier: 'default' });
  const lim = await sample.limits().catch(() => null);
  if (!lim || !lim.images) throw { code: 'images_unavailable' };
  return sample.json(prompt + '\n\nBelge ekteki görsel(ler)dedir.', { images: d.images.slice(0, lim.images.maxCount || 3), modelTier: 'default' });
}
function pickFile(accept) {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none';
    i.onchange = () => { res(i.files[0] || null); i.remove(); };
    document.body.appendChild(i); i.click();
  });
}
async function uploadDoc(file) {
  const assets = await useCap('assets'); if (!assets) return null;
  try { const r = await assets.upload(file); return { id: r.id, name: file.name.slice(0, 120), type: r.contentType || file.type }; } catch (e) { toast(e && e.code === 'unsupported_type' ? e.message : 'Belge yüklenemedi.'); return null; }
}
const docLink = d => d && d.id ? `<a href="/_blob/${encodeURIComponent(d.id)}" target="_blank" rel="noopener">${esc(d.name || 'Belge')}</a>` : '';
const amtStr = s => { if (s === null || s === undefined || s === '') return null; const k = F.dec(String(s).replace(/\s/g, ''), 2); return Number.isNaN(k) ? null : k; };

/* ---------- Gelir/gider formunda belge ve fiş okuma ---------- */
function docBox(v, kind) {
  return `<div class="row">${v.doc ? 'Ek: ' + docLink(v.doc) + ' <button type="button" class="btn sm ghost" data-cb="undoc">Kaldır</button>' : ''}
    <button type="button" class="btn sm" data-cb="attach">${v.doc ? 'Belgeyi değiştir' : 'Belge / fotoğraf ekle'}</button>
    ${kind === 'gider' ? '<button type="button" class="btn sm" data-cb="ocr">Fişten oku</button>' : ''}<span class="note" id="ocrst">${esc(v._st || '')}</span></div>`;
}
function txCallbacks(kind) {
  const st = (v, m) => { v._st = m; FORM.sync(); };
  return {
    undoc: v => { v.doc = null; FORM.sync(); },
    attach: async v => {
      const f = await pickFile('image/*,application/pdf'); if (!f) return;
      st(v, 'Yükleniyor…'); const d = await uploadDoc(f); v.doc = d || v.doc; st(v, d ? '' : 'Belge eklenemedi (yalnızca düzenleme yetkisi olanlar ekleyebilir).');
    },
    ocr: async (v, set) => {
      const f = await pickFile('image/*,application/pdf'); if (!f) return;
      st(v, 'Fiş okunuyor… (yarım dakika sürebilir)');
      const cats = F.cats(S, 'gider').map(c => c.id + ' = ' + c.name + ' [' + c.subs.join(', ') + ']').join('\n');
      try {
        const r = await askDoc(f, `Bu bir Türkiye'de alınmış fiş, fatura veya ödeme belgesidir. Yalnızca belgede açıkça yazan bilgileri çıkar; okunamayan alanı null bırak, tahmin etme.
Yalnızca şu JSON nesnesini döndür:
{"isletme": string|null, "tarih": "YYYY-AA-GG"|null, "toplam": "1234.56"|null, "kalemler": [{"ad": string, "tutar": "12.50"}], "kategori": kategori kimliği|null, "alt_kategori": string|null}
Tutarları ondalık ayırıcısı nokta olan, binlik ayırıcısız metin olarak yaz. "toplam" ödenen genel toplamdır (KDV dahil).
Kategori ve alt kategoriyi yalnızca şu listeden seç:
${cats}`);
        const amt = amtStr(r && r.toplam);
        if (amt) set('amt', F.fmtNum(amt));
        if (r && /^\d{4}-\d{2}-\d{2}$/.test(r.tarih || '')) set('date', r.tarih);
        if (r && r.isletme) set('desc', String(r.isletme).slice(0, 80));
        if (r && r.kategori && F.cats(S, 'gider').some(c => c.id === r.kategori)) { set('cat', r.kategori); FORM.sync(); if (r.alt_kategori) set('sub', String(r.alt_kategori)); }
        if (r && Array.isArray(r.kalemler) && r.kalemler.length) set('note', r.kalemler.slice(0, 30).map(k => `${k.ad}: ${k.tutar}`).join('\n'));
        if (!v.doc) { const d = await uploadDoc(f); if (d) v.doc = d; }
        st(v, amt ? 'Fiş okundu. Bilgileri kontrol edip kaydedin; onaylamadan kayıt oluşmaz.' : 'Toplam tutar okunamadı; lütfen elle girin.');
      } catch (e) { st(v, aiErr(e)); }
    },
  };
}

/* ===================== AŞAMA 3: MAAŞ VE BORDRO ===================== */
const SLIP = {
  ozet: [['brut', 'Brüt maaş'], ['net', 'Net maaş (ele geçen)'], ['gvMatrah', 'Gelir vergisi matrahı'], ['kumMatrah', 'Kümülatif vergi matrahı'], ['dvMatrah', 'Damga vergisi matrahı']],
  kazanc: [['tabanAylik', 'Taban aylık'], ['kidemAylik', 'Kıdem aylığı'], ['yanOdeme', 'Yan ödeme'], ['ozelHizmet', 'Özel hizmet tazminatı'], ['gorevTazminati', 'Görev tazminatı'], ['ekOdeme', 'Ek ödeme'], ['aileYardimi', 'Aile yardımı'], ['cocukYardimi', 'Çocuk yardımı'], ['bolgeOdeme', 'Bölge / görev kaynaklı ödemeler'], ['digerTazminat', 'Diğer tazminatlar']],
  kesinti: [['gelirVergisi', 'Gelir vergisi'], ['damgaVergisi', 'Damga vergisi'], ['sgk', 'SGK / emekli keseneği'], ['gss', 'Genel sağlık sigortası'], ['emeklilik', 'Emeklilik, OYAK, BES vb.'], ['avans', 'Avans ve mahsuplar'], ['digerKesinti', 'Diğer kesintiler']],
  bilgi: [['gosterge', 'Gösterge'], ['ekGosterge', 'Ek gösterge']],
};
const slipCustom = () => S.set.slipCustom || { kazanc: [], kesinti: [] };
const itemKey = (t, l) => 'c_' + t.slice(0, 2) + '_' + l.toLocaleLowerCase('tr-TR').replace(/[^a-z0-9çğıöşü]+/g, '_').slice(0, 30);
const slipKeys = type => SLIP[type].concat((slipCustom()[type] || []).map(l => [itemKey(type, l), l]));
const slipSum = (s, type) => {
  let t = 0, any = false;
  for (const [k] of slipKeys(type)) if (typeof (s.v || {})[k] === 'number') { t += s.v[k]; any = true; }
  for (const c of s.custom || []) if (c.type === type) { t += c.amt; any = true; }
  return any ? t : null;
};
const slipLabel = s => F.ymLabel(s.ym) + (s.extraSlip ? ' (ek bordro)' : '');
const nv = (s, k) => F.slipNum(s, k);
const lines = (arr, type) => (arr || []).filter(c => c.type === type).map(c => c.label + ' = ' + F.fmtNum(c.amt)).join('\n');
const parseLines = (txt, type) => String(txt || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.*?)[=:;]\s*(-?[\d.,]+)\s*(?:₺|TL)?$/i); if (!m) return null; const a = F.parse(m[2]); return Number.isNaN(a) ? null : { label: m[1].trim().slice(0, 60), amt: a, type }; }).filter(Boolean);

function slipForm(slip = null, read = null) {
  const s = slip || {};
  const data = { ym: s.ym || F.ym(T()), title: s.title || '', extraSlip: !!s.extraSlip, ckaz: lines(s.custom, 'kazanc'), ckes: lines(s.custom, 'kesinti'), note: s.note || '', doc: s.doc || null };
  const money = ['ozet', 'kazanc', 'kesinti'];
  for (const g of money) for (const [k] of slipKeys(g)) data[k] = nv(s, k) !== null ? F.fmtNum(nv(s, k)).replace(/^/, nv(s, k) < 0 ? '-' : '') : '';
  for (const [k] of SLIP.bilgi) data[k] = (s.v || {})[k] ?? '';
  if (read) Object.assign(data, read);
  const salTx = ym => live('tx').filter(t => t.kind === 'gelir' && t.cat === 'maas' && F.ym(t.date) === ym && t.id !== 'slip_' + (slip && slip.id));
  data.post = !slip && !data.extraSlip; data.acc = (accs().find(a => a.type === 'vadesiz') || {}).id; data.pdate = '';
  const head = t => ({ t: 'info', key: 'h_' + t, html: `<b>${t}</b>` });
  const mf = ([k, l]) => ({ id: k, l, t: 'money', allowNeg: 1 });
  openForm({
    title: slip ? 'Bordroyu düzenle' : read ? 'Okunan bordroyu onaylayın' : 'Bordro ekle', data,
    fields: [
      read ? { t: 'info', key: 'r', html: '<div class="alert">Bu değerler belgeden otomatik okundu. Her satırı bordronuzla karşılaştırın; boş bırakılan kalemler bordroda bulunamadı demektir ve varsayılmaz. Siz kaydedene kadar hiçbir şey kaydedilmez.</div>' } : { t: 'info', key: 'r', html: 'Yalnızca bordronuzda yazan kalemleri girin; boş alanlar “yok” sayılır.' },
      { id: 'ym', l: 'Bordro dönemi (ay)', t: 'text', req: 1, ph: 'YYYY-AA', h: 'Örn. 2026-12' },
      { id: 'title', l: 'Açıklama', t: 'text', ph: 'Aralık maaşı' },
      { id: 'extraSlip', l: 'Ek bordro (aynı ay içinde ikinci ödeme: fark, ikramiye vb.)', t: 'check', full: 1 },
      head('Özet'), ...SLIP.ozet.map(mf),
      head('Kazançlar'), ...slipKeys('kazanc').map(mf), { id: 'ckaz', l: 'Diğer kazanç kalemleri (her satıra “Ad = tutar”)', t: 'textarea', full: 1 },
      head('Kesintiler'), ...slipKeys('kesinti').map(mf), { id: 'ckes', l: 'Diğer kesinti kalemleri (her satıra “Ad = tutar”)', t: 'textarea', full: 1 },
      head('Bilgi'), ...SLIP.bilgi.map(([k, l]) => ({ id: k, l, t: 'int' })),
      { t: 'info', key: 'chk', html: v => slipCheck(v) },
      { id: 'post', l: 'Net maaşı gelir olarak kaydet', t: 'check', full: 1, show: v => !slip && !salTx(v.ym).length },
      { id: 'upd', l: 'Bu aydaki maaş gelir kaydını bordro net tutarına eşitle', t: 'check', full: 1, show: v => !slip && salTx(v.ym).length > 0 },
      { t: 'info', key: 'ex', html: v => !slip && salTx(v.ym).length ? 'Bu ay için zaten maaş geliri var: ' + salTx(v.ym).map(t => M(t.amt) + ' (' + F.fmtDate(t.date) + ')').join(', ') + '. Çift gelir oluşmaması için yeni kayıt eklenmez.' : '' },
      { id: 'acc', l: 'Yatırıldığı hesap', t: 'select', o: () => accs().filter(a => a.type !== 'kk').map(a => [a.id, a.name]), show: v => v.post && !slip && !salTx(v.ym).length },
      { id: 'pdate', l: 'Maaşın yattığı tarih', t: 'date', show: v => v.post && !slip && !salTx(v.ym).length },
      { id: 'note', l: 'Not', t: 'textarea', full: 1 },
      { t: 'info', key: 'doc', html: v => v.doc ? 'Belge: ' + docLink(v.doc) : '' },
    ],
    check: v => {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.ym)) return 'Dönemi YYYY-AA biçiminde girin (örn. 2026-12).';
      if (!slip && !v.extraSlip && live('slip').some(x => x.ym === v.ym && !x.extraSlip)) return 'Bu ay için bordro zaten kayıtlı. Düzenleyin veya “Ek bordro” seçin.';
      if (v.post && !salTx(v.ym).length && !slip && !v.net) return 'Gelir kaydı için net maaşı girin.';
    },
    onDelete: slip ? () => { put('slip', { ...slip, del: Date.now() }); toast('Bordro silindi.', () => { const r = { ...slip }; delete r.del; put('slip', r); }); changed(); } : null,
    onSave: v => {
      const o = { ...(slip || {}), id: slip ? slip.id : v.ym + (v.extraSlip ? '_' + F.uid('e') : ''), ym: v.ym, title: v.title || '', extraSlip: !!v.extraSlip, v: {}, note: v.note || '', doc: v.doc || null, src: slip ? slip.src : read ? 'belge' : 'elle' };
      for (const g of money) for (const [k] of slipKeys(g)) { const a = amtStr(v[k]); if (v[k] !== '' && a === null) return '“' + k + '” geçersiz tutar.'; if (a !== null) o.v[k] = a; }
      for (const [k] of SLIP.bilgi) if (v[k] !== '' && v[k] !== null) o.v[k] = +v[k];
      o.custom = parseLines(v.ckaz, 'kazanc').concat(parseLines(v.ckes, 'kesinti'));
      put('slip', o);
      const st = salTx(v.ym);
      if (!slip && v.upd && st.length && o.v.net) { putTx({ ...st[0], amt: o.v.net, slipId: o.id }); }
      else if (!slip && v.post && !st.length && o.v.net) {
        const date = v.pdate || (v.ym === F.ym(T()) ? T() : F.ymEnd(v.ym));
        putTx({ id: 'slip_' + o.id, kind: 'gelir', cat: 'maas', amt: o.v.net, acc: v.acc, date, desc: (v.title || F.ymLabel(v.ym) + ' maaşı'), slipId: o.id, ts: Date.now() });
      }
      toast('Bordro kaydedildi.');
    },
  });
}
function slipCheck(v) {
  const g = k => amtStr(v[k]);
  const kaz = slipKeys('kazanc').reduce((a, [k]) => a + (g(k) || 0), 0) + parseLines(v.ckaz, 'kazanc').reduce((a, c) => a + c.amt, 0);
  const kes = slipKeys('kesinti').reduce((a, [k]) => a + (g(k) || 0), 0) + parseLines(v.ckes, 'kesinti').reduce((a, c) => a + c.amt, 0);
  const out = [];
  if (kaz) out.push('Kalemlerin toplamı: kazanç ' + M(kaz) + ', kesinti ' + M(kes) + ', fark ' + M(kaz - kes));
  if (g('brut') && kaz && g('brut') !== kaz) out.push('<span class="wrn">Kazanç kalemleri brüt maaştan ' + M(Math.abs(g('brut') - kaz)) + ' farklı.</span>');
  if (g('net') && kaz && kaz - kes !== g('net')) out.push('<span class="wrn">Kazanç − kesinti, net maaştan ' + M(Math.abs(kaz - kes - g('net'))) + ' farklı. Eksik kalem olabilir.</span>');
  if (g('net') && kaz && kaz - kes === g('net')) out.push('<span class="pos">Kalemler net maaşla tutarlı.</span>');
  return out.join('<br>');
}
async function slipRead() {
  const f = await pickFile('image/*,application/pdf'); if (!f) return;
  const ov = document.createElement('div'); ov.className = 'toast'; ov.textContent = 'Bordro okunuyor… Bu işlem bir dakika kadar sürebilir.'; document.body.appendChild(ov);
  const kaz = slipKeys('kazanc'), kes = slipKeys('kesinti');
  const keys = SLIP.ozet.concat(kaz, kes);
  try {
    const r = await askDoc(f, `Bu bir Türkiye'de kamu görevlisi (askerî personel olabilir) maaş bordrosudur.
KURAL: Yalnızca belgede açıkça yazan tutarları çıkar. Belgede bulunmayan kalemi null bırak; hesaplama yapma, tahmin etme, sıfır uydurma.
Yalnızca şu JSON nesnesini döndür:
{"donem": "YYYY-AA"|null, "aciklama": string|null, "alanlar": {${keys.map(([k, l]) => `"${k}": "${l}"`).join(', ')}}, "digerKazanc": [{"ad": string, "tutar": "123.45"}], "digerKesinti": [{"ad": string, "tutar": "123.45"}], "gosterge": number|null, "ekGosterge": number|null}
"alanlar" içinde her anahtarın değeri, o kalemin belgedeki tutarıdır ("1234.56" biçiminde, ondalık ayırıcı nokta, binlik ayırıcı yok) veya null. Yukarıdaki açıklamalar yalnızca anahtarların anlamıdır.
Kalem adı yukarıdakilerden hiçbirine uymuyorsa "digerKazanc" veya "digerKesinti" listesine belgedeki adıyla ekle.
"kumMatrah" yıl başından beri biriken (kümülatif) gelir vergisi matrahıdır; belgede yoksa null.`);
    const read = {}; const a = (r && r.alanlar) || {};
    for (const [k] of keys) { const x = amtStr(a[k]); read[k] = x === null ? '' : F.fmtNum(x).replace(/^/, x < 0 ? '-' : ''); }
    if (r && /^\d{4}-\d{2}$/.test(r.donem || '')) read.ym = r.donem;
    if (r && r.aciklama) read.title = String(r.aciklama).slice(0, 60);
    read.ckaz = (r.digerKazanc || []).map(x => { const v = amtStr(x.tutar); return v === null ? null : x.ad + ' = ' + F.fmtNum(v); }).filter(Boolean).join('\n');
    read.ckes = (r.digerKesinti || []).map(x => { const v = amtStr(x.tutar); return v === null ? null : x.ad + ' = ' + F.fmtNum(v); }).filter(Boolean).join('\n');
    if (r.gosterge) read.gosterge = r.gosterge; if (r.ekGosterge) read.ekGosterge = r.ekGosterge;
    read.doc = await uploadDoc(f);
    ov.remove(); slipForm(null, read);
  } catch (e) { ov.remove(); toast(aiErr(e)); }
}

UI.mtab = 'liste'; UI.ty = T().slice(0, 4);
P.maas = {
  t: 'Maaş ve Bordro',
  top: () => `<button class="btn" data-act="slipNew">Elle ekle</button><button class="btn pri" data-act="slipRead">Bordro yükle</button>`,
  html() {
    const tabs = [['liste', 'Bordrolar'], ['kars', 'Karşılaştırma'], ['vergi', 'Vergi analizi'], ['ayar', 'Tarife ve kalemler']];
    let h = `<div class="seg sub-tabs">${tabs.map(([k, l]) => `<button data-act="mtab" data-k="${k}" class="${UI.mtab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="grid">`;
    const sl = live('slip').slice().sort((a, b) => a.ym < b.ym ? 1 : -1);
    if (UI.mtab === 'liste') {
      h += sl.length ? card('Kayıtlı bordrolar', `<div class="scroll"><table class="stack"><thead><tr><th>Dönem</th><th class="r">Brüt</th><th class="r">Kesinti</th><th class="r">Net</th><th class="r">Gelir vergisi</th><th>Kaynak</th></tr></thead><tbody>${sl.map(s => `<tr data-act="slipEdit" data-id="${esc(s.id)}" style="cursor:pointer"><td>${esc(slipLabel(s))}</td><td class="r">${nv(s, 'brut') !== null ? M(nv(s, 'brut')) : '—'}</td><td class="r">${slipSum(s, 'kesinti') !== null ? M(slipSum(s, 'kesinti')) : '—'}</td><td class="r"><b>${nv(s, 'net') !== null ? M(nv(s, 'net')) : '—'}</b></td><td class="r">${nv(s, 'gelirVergisi') !== null ? M(nv(s, 'gelirVergisi')) : '—'}</td><td>${s.src === 'belge' ? 'Belgeden okundu' : 'Elle'}${s.doc ? ' · ' + docLink(s.doc) : ''}</td></tr>`).join('')}</tbody></table></div>`, 'c12')
        : card('Bordro yok', '<p>PDF, fotoğraf veya ekran görüntüsü olarak bordronuzu yükleyin. Okunan değerler size gösterilir; onaylamadan kaydedilmez. İsterseniz elle de girebilirsiniz.</p>', 'c12');
      const last = sl.filter(s => !s.extraSlip)[0];
      if (last) h += card(slipLabel(last) + ' bordrosu', slipDetail(last), 'c12');
    } else if (UI.mtab === 'kars') h += compareView(sl);
    else if (UI.mtab === 'vergi') h += taxView();
    else h += tariffView();
    return h + '</div>';
  },
  after() {
    if (UI.mtab !== 'kars') return;
    const sl = live('slip').filter(s => !s.extraSlip).sort((a, b) => a.ym < b.ym ? -1 : 1).slice(-24);
    if (!sl.length) return;
    const lab = sl.map(s => F.ymLabel(s.ym, 1));
    chart('cSlip', { type: 'line', data: { labels: lab, datasets: [{ label: 'Brüt', data: sl.map(s => tl(nv(s, 'brut') ?? 0)), borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), tension: .2 }, { label: 'Net', data: sl.map(s => tl(nv(s, 'net') ?? 0)), borderColor: cssColor('--pos'), backgroundColor: cssColor('--pos'), tension: .2 }] } });
    const ks = slipKeys('kesinti').filter(([k]) => sl.some(s => nv(s, k)));
    chart('cKes', { type: 'bar', data: { labels: lab, datasets: ks.map(([k, l], i) => ({ label: l, data: sl.map(s => tl(nv(s, k) ?? 0)), backgroundColor: PAL[i % PAL.length], stack: 'k' })) }, options: { scales: { x: { stacked: true }, y: { stacked: true } } } });
  },
};
function slipDetail(s) {
  const row = ([k, l]) => nv(s, k) !== null ? kv(l, M(nv(s, k))) : '';
  const cust = t => (s.custom || []).filter(c => c.type === t).map(c => kv(c.label, M(c.amt))).join('');
  const kz = slipSum(s, 'kazanc'), ks = slipSum(s, 'kesinti');
  return `<div class="split"><div><h2>Kazançlar</h2>${slipKeys('kazanc').map(row).join('')}${cust('kazanc')}${kz !== null ? kv('Toplam', M(kz)) : '<p class="note">Kazanç kalemi girilmemiş.</p>'}</div>
    <div><h2>Kesintiler</h2>${slipKeys('kesinti').map(row).join('')}${cust('kesinti')}${ks !== null ? kv('Toplam', M(ks)) : '<p class="note">Kesinti kalemi girilmemiş.</p>'}</div></div>
    <div class="split" style="margin-top:10px">${SLIP.ozet.map(row).join('')}${SLIP.bilgi.map(([k, l]) => s.v && s.v[k] ? kv(l, esc(s.v[k])) : '').join('')}${nv(s, 'brut') && ks !== null ? kv('Kesinti oranı', pctTxt(F.pct(ks, nv(s, 'brut')))) : ''}</div>`;
}
function compareView(sl) {
  const main = sl.filter(s => !s.extraSlip).slice().sort((a, b) => a.ym < b.ym ? -1 : 1);
  if (!main.length) return card('Karşılaştırma', '<p class="empty">Karşılaştırma için en az bir bordro gerekiyor.</p>', 'c12');
  const y = UI.ty, py = String(y - 1);
  const tot = (yr, f) => sl.filter(s => s.ym.startsWith(yr)).reduce((a, s) => a + (f(s) || 0), 0);
  const net = s => nv(s, 'net'), brut = s => nv(s, 'brut'), kes = s => slipSum(s, 'kesinti');
  const ys = [...new Set(sl.map(s => s.ym.slice(0, 4)))].sort().reverse();
  const yrMain = main.filter(s => s.ym.startsWith(y) && net(s) !== null);
  const mx = yrMain.length ? yrMain.reduce((a, b) => net(b) > net(a) ? b : a) : null, mn = yrMain.length ? yrMain.reduce((a, b) => net(b) < net(a) ? b : a) : null;
  const firstY = yrMain[0], lastY = yrMain[yrMain.length - 1], sameLy = lastY && main.find(s => s.ym === (+lastY.ym.slice(0, 4) - 1) + lastY.ym.slice(4));
  let h = `<div class="c12 row"><label for="tysel" class="note">Yıl</label><select id="tysel" class="btn sm">${(ys.includes(y) ? ys : [y, ...ys]).map(x => opt(x, x, y)).join('')}</select></div>
  <div class="kpis c12"><div><div class="lbl">${y} toplam net</div><div class="big pos">${M(tot(y, net))}</div><div class="s">${delta(tot(y, net), tot(py, net))} ${py}'e göre</div></div><div><div class="lbl">${y} toplam brüt</div><div class="big">${M(tot(y, brut))}</div><div class="s">${delta(tot(y, brut), tot(py, brut))}</div></div>
  <div><div class="lbl">${y} toplam kesinti</div><div class="big neg">${M(tot(y, kes))}</div><div class="s">Brütün ${pctTxt(F.pct(tot(y, kes), tot(y, brut)))}’i</div></div><div><div class="lbl">Maaş artışı</div><div class="big">${firstY && lastY && firstY !== lastY ? pctTxt(F.pct(net(lastY) - net(firstY), net(firstY))) : '—'}</div><div class="s">${sameLy ? 'Geçen yılın aynı ayına göre ' + pctTxt(F.pct(net(lastY) - net(sameLy), net(sameLy))) : 'yıl başından bu yana (net)'}</div></div>
  <div><div class="lbl">En yüksek net</div><div class="mid">${mx ? M(net(mx)) + ' · ' + F.ymLabel(mx.ym, 1) : '—'}</div></div><div><div class="lbl">En düşük net</div><div class="mid">${mn ? M(net(mn)) + ' · ' + F.ymLabel(mn.ym, 1) : '—'}</div></div><div><div class="lbl">${py} toplam net</div><div class="mid">${M(tot(py, net))}</div></div><div><div class="lbl">Bordro sayısı (${y})</div><div class="mid">${sl.filter(s => s.ym.startsWith(y)).length}</div></div></div>`;
  h += card('Brüt ve net maaş', '<div class="chart"><canvas id="cSlip"></canvas></div>', 'c6') + card('Kesintilerin dağılımı', '<div class="chart"><canvas id="cKes"></canvas></div>', 'c6');
  const kazK = slipKeys('kazanc').filter(([k]) => main.some(s => nv(s, k) !== null)), kesK = slipKeys('kesinti').filter(([k]) => main.some(s => nv(s, k) !== null));
  const cols = main.slice(-12);
  h += card('Aylara göre kalemler', `<div class="scroll"><table><thead><tr><th>Kalem</th>${cols.map(s => `<th class="r">${F.ymLabel(s.ym, 1)}</th>`).join('')}</tr></thead><tbody>
    ${[['brut', 'Brüt maaş']].concat(kazK, [['_kes', 'Toplam kesinti']], kesK, [['net', 'Net maaş'], ['_chg', 'Aylık değişim (net)'], ['_rate', 'Kesinti oranı']]).map(([k, l]) => `<tr><td>${k.startsWith('_') || k === 'net' || k === 'brut' ? '<b>' + esc(l) + '</b>' : esc(l)}</td>${cols.map((s, i) => {
      let v;
      if (k === '_kes') v = kes(s) !== null ? M(kes(s)) : '—';
      else if (k === '_chg') { const pr = main[main.indexOf(s) - 1]; v = pr && net(pr) && net(s) !== null ? delta(net(s), net(pr)) : '—'; }
      else if (k === '_rate') v = kes(s) !== null && brut(s) ? pctTxt(F.pct(kes(s), brut(s))) : '—';
      else v = nv(s, k) !== null ? M(nv(s, k)) : '—';
      return `<td class="r">${v}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`, 'c12');
  return h;
}
function taxView() {
  const y = UI.ty, ty = F.taxYear(S, y), cfg = ty.cfg;
  const ys = [...new Set(live('slip').map(s => s.ym.slice(0, 4)).concat(Object.keys(F.TAX_DEFAULT), Object.keys(S.set.tax || {}), [T().slice(0, 4)]))].sort().reverse();
  let h = `<div class="c12 row"><label for="tysel" class="note">Yıl</label><select id="tysel" class="btn sm">${ys.map(x => opt(x, x, y)).join('')}</select></div>`;
  h += `<div class="alert c12"><b>Tahmini hesaplama.</b> Hesap, bordronuzdaki gelir vergisi matrahı ve ${cfg ? 'seçili yılın tarifesi (' + esc(cfg.src || 'elle girildi') + (cfg.own ? ', sizin düzenlemeniz' : '') + ')' : 'tarife'} ile yapılır; asgari ücret istisnası uygulanır. Engellilik indirimi, özel istisnalar veya personel statüsüne özgü düzenlemeler bordroda matraha yansımışsa hesap doğru kalır; yansımamışsa fark görünür. Kesin vergi bilgisi için bordroyu esas alın.</div>`;
  if (!cfg) return h + card('Tarife yok', `<p>${y} yılı için vergi tarifesi tanımlı değil. “Tarife ve kalemler” sekmesinden ekleyin.</p>`, 'c12');
  const rows = ty.rows, withBase = rows.filter(r => r.base !== null);
  if (!rows.length) return h + card('Bordro yok', `<p class="empty">${y} yılına ait bordro yok.</p>`, 'c12');
  const p = ty.proj, b = p && p.bracket;
  h += `<div class="kpis c12"><div><div class="lbl">Kümülatif matrah</div><div class="big">${M(ty.cum)}</div></div><div><div class="lbl">Mevcut vergi dilimi</div><div class="big">%${b ? b.rate : '—'}</div></div>
    <div><div class="lbl">Sonraki dilime kalan</div><div class="big">${b && b.left !== null ? M(b.left) : 'Son dilim'}</div></div><div><div class="lbl">Tahmini dilim değişimi</div><div class="mid">${p && p.nextMonth ? F.MONTHS[p.nextMonth - 1] + ' ' + y : b && b.left === null ? '—' : 'Bu yıl içinde beklenmiyor'}</div><div class="s">ortalama aylık matrah ${p ? M(p.avg) : '—'}</div></div>
    <div><div class="lbl">Ödenen gelir vergisi</div><div class="mid">${p ? M(p.paid) : '—'}</div></div><div><div class="lbl">Yıl sonuna kadar tahmini</div><div class="mid">${p ? M(p.restTax) : '—'}</div></div><div><div class="lbl">Tahmini yıllık vergi yükü</div><div class="mid neg">${p ? M(p.yearTax) : '—'}</div></div><div><div class="lbl">Tahmini yıl sonu matrahı</div><div class="mid">${p ? M(p.endCum) : '—'}</div></div></div>`;
  h += card('Aylık vergi hesabı ve bordro karşılaştırması', `<div class="scroll"><table class="stack"><thead><tr><th>Ay</th><th class="r">Matrah</th><th class="r">Kümülatif</th><th class="r">Dilim</th><th class="r">Hesaplanan vergi</th><th class="r">AÜ istisnası</th><th class="r">Beklenen kesinti</th><th class="r">Bordrodaki</th><th class="r">Fark</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(slipLabel(r.s))}</td>${r.base === null ? '<td colspan="8" class="mut">Bordroda matrah yok; hesaplanamadı.</td>' : `<td class="r">${M(r.base)}</td><td class="r">${M(r.cumAfter)}${r.cumDiff ? ` <span class="tag w" title="Bordrodaki kümülatif matrah, kayıtlı bordroların toplamından farklı (yıl içinde eksik bordro olabilir).">bordro</span>` : ''}</td><td class="r">%${r.bracket ? r.bracket.rate : '—'}</td><td class="r">${M(r.calcGross)}</td><td class="r">${M(r.exempt)}</td><td class="r"><b>${M(r.calc)}</b></td><td class="r">${r.gv !== null ? M(r.gv) : '—'}</td><td class="r ${r.diff ? (Math.abs(r.diff) > 100 ? 'wrn' : '') : 'pos'}">${r.diff === null ? '—' : r.diff === 0 ? 'Tutarlı' : F.fmt(r.diff, 'TRY', { sign: 1 })}</td>`}</tr>`).join('')}</tbody></table></div>
    <p class="note">Fark = bordrodaki gelir vergisi − hesaplanan. 1 ₺’nin altındaki farklar yuvarlamadan kaynaklanır. Belirgin fark; bordroda ayrıca gösterilen indirimlerden, ek bordrolardan veya tarifenin farklı olmasından olabilir.</p>`, 'c12');
  const dvRows = rows.filter(r => nv(r.s, 'dvMatrah') !== null || nv(r.s, 'damgaVergisi') !== null);
  if (dvRows.length) h += card('Damga vergisi', `<div class="scroll"><table><thead><tr><th>Ay</th><th class="r">DV matrahı</th><th class="r">Hesaplanan (binde ${F.fmtDec(cfg.dv * 1000, 6).replace(/,?0+$/, '')}) − istisna</th><th class="r">Bordrodaki</th><th class="r">Fark</th></tr></thead><tbody>${dvRows.map(r => { const m = nv(r.s, 'dvMatrah'), calc = m !== null ? Math.max(0, F.mulDiv(m, cfg.dv, 1000000) - (r.s.extraSlip ? 0 : F.minWageExempt(cfg, r.m).dv)) : null, sl = nv(r.s, 'damgaVergisi'); return `<tr><td>${esc(slipLabel(r.s))}</td><td class="r">${m !== null ? M(m) : '—'}</td><td class="r">${calc !== null ? M(calc) : '—'}</td><td class="r">${sl !== null ? M(sl) : '—'}</td><td class="r">${calc !== null && sl !== null ? (sl === calc ? '<span class="pos">Tutarlı</span>' : F.fmt(sl - calc, 'TRY', { sign: 1 })) : '—'}</td></tr>`; }).join('')}</tbody></table></div>`, 'c12');
  h += card('Kesintilerin aylık değişimi', withBase.map((r, i) => kv(slipLabel(r.s), (r.gv !== null ? M(r.gv) : M(r.calc)) + (i ? ' ' + delta(r.gv ?? r.calc, withBase[i - 1].gv ?? withBase[i - 1].calc, 1) : ''))).join(''), 'c6');
  h += card(y + ' tarifesi', cfg.br.map(([up, rate], i) => kv((i ? M(cfg.br[i - 1][0]) : '0 ₺') + ' – ' + (up === null ? 'üzeri' : M(up)), '%' + rate)).join('') + kv('Brüt asgari ücret', M(cfg.aub)), 'c6');
  return h;
}
function tariffView() {
  const years = [...new Set(Object.keys(F.TAX_DEFAULT).concat(Object.keys(S.set.tax || {})))].sort().reverse();
  const c = slipCustom();
  return card('Vergi tarifeleri (yıllara göre)', `<p style="margin-top:0">Tarifeler sabit kodlanmaz; her yıl ayrı tutulur ve düzenlenebilir. Hazır değerler resmî tarifeden alınmıştır; güncellenmesi gerekirse düzenleyin.</p>${years.map(y => { const cf = F.taxCfg(S, y); return `<div class="it"><div class="fill"><div class="t">${y}${cf.own ? ' <span class="tag a">düzenlendi</span>' : ''}</div><div class="s">${cf.br.map(([u, r]) => '%' + r + (u ? ' ' + F.fmt(u, 'TRY', { noDec: 1 }) + "'ye kadar" : ' üzeri')).join(' · ')} · AÜ brüt ${M(cf.aub)}</div><div class="s">${esc(cf.src || '')}</div></div><button class="btn sm" data-act="taxEdit" data-y="${y}">Düzenle</button></div>`; }).join('')}
    <div class="row" style="margin-top:10px"><button class="btn sm" data-act="taxEdit" data-y="">+ Yıl ekle</button><button class="btn sm" data-act="taxAI">Güncel tarifeyi Claude ile ara</button></div>`, 'c12')
    + card('Özel bordro kalemleri', `<p style="margin-top:0">Statünüze özgü kazanç ve kesintileri (ör. OYAK, Mehmetçik Vakfı, lojman, nafaka, icra, harcırah) ekleyin; bordro formunda ayrı alan olarak görünürler.</p>
    <div class="mb" style="padding:0"><div class="fl"><label for="sck">Ek kazanç kalemleri (her satıra bir ad)</label><textarea id="sck">${esc((c.kazanc || []).join('\n'))}</textarea></div><div class="fl"><label for="scs">Ek kesinti kalemleri (her satıra bir ad)</label><textarea id="scs">${esc((c.kesinti || []).join('\n'))}</textarea></div></div><button class="btn sm pri" data-act="slipCustom" style="margin-top:8px">Kaydet</button>`, 'c12');
}
function taxForm(y, pre) {
  const cf = pre || (y ? F.taxCfg(S, y) : null);
  const d = cf ? { year: y, br: cf.br.map(([u, r]) => (u === null ? 'üzeri' : F.fmtNum(u)) + ' = ' + r).join('\n'), aub: F.fmtNum(cf.aub), sgk: String(cf.sgk || 15), dv: F.fmtDec(cf.dv * 1000, 6), src: cf.src || '' } : { year: String(+T().slice(0, 4) + 1), br: '', sgk: '15', dv: '7,59' };
  openForm({
    title: y ? y + ' vergi tarifesi' : 'Vergi tarifesi ekle', data: d,
    fields: [
      { id: 'year', l: 'Yıl', t: 'int', req: 1 },
      { id: 'br', l: 'Dilimler: her satıra “üst sınır = oran”, son satır “üzeri = oran”', t: 'textarea', req: 1, full: 1, ph: '190.000 = 15\n400.000 = 20\n1.500.000 = 27\n5.300.000 = 35\nüzeri = 40' },
      { id: 'aub', l: 'Brüt asgari ücret (istisna için)', t: 'money', req: 1 },
      { id: 'sgk', l: 'İşçi SGK + işsizlik oranı %', t: 'dec', req: 1 },
      { id: 'dv', l: 'Damga vergisi (binde)', t: 'dec', req: 1 },
      { id: 'src', l: 'Kaynak', t: 'text', full: 1, ph: 'Resmî Gazete tarihi / tebliğ' },
      pre ? { t: 'info', key: 'ai', html: '<div class="alert">Bu değerler web aramasıyla bulundu. Resmî kaynakla karşılaştırıp onaylayın.</div>' } : { t: 'info', key: 'ai', html: '' },
    ],
    onDelete: y && (S.set.tax || {})[y] ? () => { const t = { ...(S.set.tax || {}) }; delete t[y]; setS({ tax: t }); changed(); } : null,
    onSave: v => {
      const br = []; let last = 0;
      for (const l of v.br.split('\n').map(x => x.trim()).filter(Boolean)) {
        const m = l.match(/^(.+?)\s*=\s*%?\s*([\d.,]+)$/); if (!m) return 'Satır anlaşılamadı: ' + l;
        const rate = parseFloat(m[2].replace(',', '.')); if (!(rate >= 0 && rate <= 100)) return 'Oran geçersiz: ' + l;
        if (/üzeri|ve üstü|sonsuz/i.test(m[1])) { br.push([null, rate]); break; }
        const up = F.parse(m[1]); if (Number.isNaN(up) || up <= last) return 'Sınırlar artan olmalı: ' + l;
        br.push([up, rate]); last = up;
      }
      if (!br.length || br[br.length - 1][0] !== null) return 'Son satır “üzeri = oran” olmalı.';
      const t = { ...(S.set.tax || {}) };
      t[v.year] = { br, aub: money(v.aub), sgk: parseFloat(String(v.sgk).replace(',', '.')), dv: Math.round(F.dec(v.dv, 6) / 1000), src: v.src || 'Elle girildi', at: F.fmtDate(T()) };
      setS({ tax: t }); toast(v.year + ' tarifesi kaydedildi; hesaplar güncellendi.');
    },
  });
}
async function taxAI() {
  const sample = await useCap('sample'); if (!sample) return toast('Claude bu görünümde kullanılamıyor.');
  const lim = await sample.limits().catch(() => null); if (!lim || !lim.webSearch) return toast('Web araması bu görünümde kullanılamıyor; tarifeyi elle girin.');
  const y = await new Promise(r => openForm({ title: 'Hangi yıl?', data: { y: T().slice(0, 4) }, fields: [{ id: 'y', l: 'Yıl', t: 'int', req: 1 }], ok: 'Ara', onSave: v => { r(v.y); } }));
  toast('Resmî kaynaklarda aranıyor… (bir dakika sürebilir)');
  try {
    const r = await sample.json(`Türkiye ${y} yılı ücret gelirleri için gelir vergisi tarifesini (GVK md. 103), ${y} brüt asgari ücreti ve ücretlerde damga vergisi oranını resmî kaynaklardan (Resmî Gazete, GİB, Hazine ve Maliye Bakanlığı) bul. Bulamadığın değeri null yaz, tahmin etme.
Yalnızca şu JSON'u döndür: {"dilimler": [{"ust_sinir": "190000.00"|null, "oran": 15}], "asgari_brut": "33030.00"|null, "damga_binde": 7.59|null, "kaynak": "kısa kaynak adı ve tarihi", "url": "https://..."}
Son dilimde ust_sinir null olmalı.`, { webSearch: true, modelTier: 'default' });
    if (!r || !Array.isArray(r.dilimler) || !r.dilimler.length) return toast('Tarife bulunamadı; elle girin.');
    const br = r.dilimler.map(d => [d.ust_sinir === null ? null : amtStr(d.ust_sinir), +d.oran]);
    if (br.some(([u, o], i) => (u === null && i !== br.length - 1) || !(o >= 0)) ) return toast('Bulunan tarife tutarsız; elle girin.');
    taxForm(String(y), { br, aub: amtStr(r.asgari_brut) || 0, sgk: 15, dv: r.damga_binde ? Math.round(r.damga_binde * 1000) : 7590, src: (r.kaynak || 'Web araması') + (r.url && /^https:\/\//.test(r.url) ? ' · ' + r.url : '') });
  } catch (e) { toast(aiErr(e)); }
}

/* ===================== AŞAMA 4: YATIRIM ===================== */
const INVC = { mevduat: 'Mevduat', altin: 'Altın', doviz: 'Döviz', borsa: 'Hisse ve fon', bes: 'BES', diger: 'Diğer' };
const INVS = {
  altin: ['Gram altın', 'Çeyrek altın', 'Yarım altın', 'Cumhuriyet altını', 'Ata altın', 'Bilezik / takı', 'Diğer altın'],
  doviz: ['ABD doları', 'Euro', 'İngiliz sterlini', 'İsviçre frangı', 'Diğer para birimi'],
  borsa: ['Hisse senedi', 'BIST fonu', 'Yatırım fonu', 'ETF'],
  mevduat: ['Vadeli mevduat', 'Katılım hesabı', 'Diğer mevduat'],
  bes: ['BES fonu', 'Otomatik katılım (OKS)'],
  diger: ['Kripto varlık', 'Tahvil / bono', 'Gümüş', 'Diğer'],
};
const RATEKEY = { 'Gram altın': 'XAU', 'ABD doları': 'USD', 'Euro': 'EUR', 'İngiliz sterlini': 'GBP' };
const qtyFmt = q => F.fmtDec(q, 6);
const priceFmt = p => p === null || p === undefined ? '—' : F.fmtDec(F.mulDiv(p, 1, 10000), 2).replace(/^(\d[\d.]*)$/, '$1') + ' ₺';
const assetOf = id => S.asset.find(a => a.id === id);
function assetForm(a = null) {
  openForm({
    title: a ? 'Varlığı düzenle' : 'Yatırım varlığı ekle', data: a ? { ...a } : { cls: 'altin', sub: 'Gram altın', unit: 'gram' },
    fields: [
      { id: 'cls', l: 'Yatırım türü', t: 'select', o: Object.entries(INVC), req: 1 },
      { id: 'sub', l: 'Alt tür', t: 'select', o: v => (INVS[v.cls] || []).map(x => [x, x]), req: 1 },
      { id: 'name', l: 'Varlık adı', t: 'text', req: 1, ph: 'Örn. Gram altın, THYAO, AFT fonu' },
      { id: 'symbol', l: 'Sembol / kod', t: 'text', ph: 'Örn. THYAO, USD, BTC' },
      { id: 'unit', l: 'Birim', t: 'text', ph: 'adet, gram, lot, pay' },
      { id: 'note', l: 'Not', t: 'textarea', full: 1 },
    ],
    onInput: (v, set, id) => { if (id === 'sub' && !v.name) set('name', v.sub); if (id === 'cls') { FORM.sync(); set('unit', v.cls === 'altin' ? (v.sub === 'Gram altın' ? 'gram' : 'adet') : v.cls === 'borsa' ? 'adet' : 'birim'); } },
    onDelete: a ? async () => { if (live('tx').some(t => t.assetId === a.id)) { toast('Bu varlığın işlemleri var; önce işlemleri silin.'); return; } put('asset', { ...a, del: Date.now() }); changed(); } : null,
    onSave: v => put('asset', { ...(a || {}), id: a ? a.id : F.uid('v'), cls: v.cls, sub: v.sub, name: v.name.trim(), symbol: (v.symbol || '').trim().toUpperCase(), unit: v.unit || '', note: v.note || '', hist: a ? a.hist || [] : [], price: a ? a.price : null }),
  });
}
function tradeForm(asset = null, t = null, side = 'al') {
  if (!live('asset').length && !t) { toast('Önce bir yatırım varlığı ekleyin.'); return assetForm(); }
  const old = t ? { ...t } : null;
  const d = t ? { side: t.kind === 'yatirim_sat' ? 'sat' : 'al', assetId: t.assetId, date: t.date, qty: qtyFmt(t.qty), price: F.fmtDec(t.unit || 0, 6), fee: t.fee ? F.fmtNum(t.fee) : '', acc: t.acc || '', desc: t.desc || '' }
    : { side, assetId: asset ? asset.id : live('asset')[0].id, date: T(), acc: (accs().find(a => a.type === 'vadesiz') || {}).id };
  const calc = v => { const q = F.dec(v.qty, 6), p = F.dec(v.price, 6), fee = v.fee ? money(v.fee) : 0; if (Number.isNaN(q) || Number.isNaN(p)) return null; const gross = F.val(q, p); return { q, p, fee, gross, amt: v.side === 'al' ? gross + (fee || 0) : gross - (fee || 0) }; };
  openForm({
    title: t ? 'Yatırım işlemini düzenle' : 'Yatırım işlemi', data: d,
    fields: [
      { id: 'side', l: 'İşlem', t: 'select', o: [['al', 'Alış'], ['sat', 'Satış']], req: 1 },
      { id: 'assetId', l: 'Varlık', t: 'select', o: () => live('asset').map(a => [a.id, a.name]), req: 1 },
      { id: 'date', l: 'Tarih', t: 'date', req: 1 },
      { id: 'qty', l: 'Miktar', t: 'dec', req: 1, ph: 'Örn. 10 veya 2,5' },
      { id: 'price', l: 'Birim fiyat (₺)', t: 'dec', req: 1 },
      { id: 'fee', l: 'Komisyon ve masraflar', t: 'money' },
      { id: 'acc', l: 'Nakit hesabı', t: 'select', o: () => [['', '— Hesaptan değil (eldeki varlığın devri) —']].concat(accs().filter(a => a.type !== 'kk').map(a => [a.id, a.name])) },
      { id: 'desc', l: 'Açıklama', t: 'text', full: 1 },
      { t: 'info', key: 'c', html: v => { const c = calc(v); if (!c) return ''; const a = assetOf(v.assetId), pos = a ? F.position(S, a) : null; return `Toplam ${v.side === 'al' ? 'ödenen' : 'eline geçen'}: <b>${M(c.amt)}</b>${v.side === 'sat' && pos ? ` · eldeki miktar ${qtyFmt(pos.qty)} · ortalama maliyet ${pos.qty ? priceFmt(F.mulDiv(pos.cost, 10000000000, pos.qty)) : '—'}` : ''}<br>Yatırım alımı gider sayılmaz: nakit yatırıma dönüşür. Satışta tutar hesaba geçer; kâr/zarar yatırım bölümünde ayrı gösterilir.`; } },
    ],
    onDelete: t ? () => delTx(t) : null,
    check: v => { const c = calc(v); if (!c || c.q <= 0 || c.p <= 0) return 'Miktar ve fiyatı girin.'; if (v.side === 'sat') { const a = assetOf(v.assetId), pos = F.position({ ...S, tx: S.tx.filter(x => !t || x.id !== t.id) }, a); if (c.q > pos.qty) return 'Satış miktarı eldeki miktardan (' + qtyFmt(pos.qty) + ') fazla olamaz.'; } },
    onSave: v => {
      const c = calc(v), a = assetOf(v.assetId);
      const o = { ...(t || {}), id: t ? t.id : F.uid('t'), kind: v.side === 'al' ? 'yatirim_al' : 'yatirim_sat', assetId: a.id, date: v.date, qty: c.q, unit: c.p, fee: c.fee || 0, amt: c.amt, acc: v.acc || '', desc: v.desc || (a.name + (v.side === 'al' ? ' alış' : ' satış')), ts: t ? t.ts : Date.now() };
      putTx(o, old);
      if (!a.hist || !a.hist.length || (a.hist[a.hist.length - 1].d <= v.date)) put('asset', { ...a, price: c.p, priceAt: v.date, priceSrc: 'İşlem fiyatı', hist: (a.hist || []).filter(h => h.d !== v.date).concat({ d: v.date, p: c.p, s: 'işlem' }).sort((x, y) => x.d < y.d ? -1 : 1).slice(-400) });
      toast(v.side === 'al' ? 'Alış kaydedildi.' : 'Satış kaydedildi.');
    },
  });
}
function priceForm(a) {
  const rk = RATEKEY[a.sub], rate = rk && rates()[rk];
  openForm({
    title: 'Fiyat güncelle: ' + a.name, data: { price: a.price ? F.fmtDec(a.price, 6) : '', date: T(), src: '' },
    fields: [{ id: 'price', l: 'Güncel birim fiyat (₺)', t: 'dec', req: 1 }, { id: 'date', l: 'Fiyat tarihi', t: 'date', req: 1 }, { id: 'src', l: 'Fiyat kaynağı', t: 'text', ph: 'Örn. banka uygulaması, Kapalıçarşı' },
      { t: 'info', key: 'i', html: (rate ? `Ayarlardaki kur: ${F.fmtDec(rate, 6)} ₺ <button type="button" class="btn sm" data-cb="rate">Bunu kullan</button><br>` : '') + 'Fiyat güncellemesi alış maliyetini değiştirmez; yalnızca güncel değeri ve gerçekleşmemiş kâr/zararı etkiler.' }],
    cb: { rate: (v, set) => set('price', F.fmtDec(rate, 6)) },
    onSave: v => { const p = F.dec(v.price, 6); if (!(p > 0)) return 'Fiyat geçersiz.'; savePrice(a, p, v.date, v.src || 'Elle girildi'); },
  });
}
function savePrice(a, p, d, src) {
  const hist = (a.hist || []).filter(h => h.d !== d).concat({ d, p, s: src }).sort((x, y) => x.d < y.d ? -1 : 1).slice(-400);
  const latest = hist[hist.length - 1];
  put('asset', { ...a, hist, price: latest.p, priceAt: latest.d, priceSrc: latest.s, priceTs: Date.now() });
}
async function pricesAI(onlyRates) {
  const sample = await useCap('sample'); if (!sample) return toast('Claude bu görünümde kullanılamıyor.');
  const lim = await sample.limits().catch(() => null); if (!lim || !lim.webSearch) return toast('Web araması bu görünümde kullanılamıyor; fiyatları elle girin.');
  const items = (onlyRates ? [] : live('asset').filter(a => F.position(S, a).qty > 0).map(a => ({ id: a.id, ad: a.name, tur: a.sub, sembol: a.symbol || '', birim: a.unit || '' })))
    .concat([['USD', 'ABD doları / TL'], ['EUR', 'Euro / TL'], ['GBP', 'İngiliz sterlini / TL'], ['XAU', 'Gram altın / TL (satış)']].map(([k, n]) => ({ id: 'kur_' + k, ad: n, tur: 'kur' })));
  const box = document.createElement('div'); box.className = 'toast'; box.textContent = 'Güncel fiyatlar aranıyor… (bir dakika sürebilir)'; document.body.appendChild(box);
  try {
    const r = await sample.json(`Aşağıdaki varlıkların Türkiye'de bugünkü (${F.fmtDate(T())}) en güncel birim fiyatını Türk lirası olarak güvenilir kaynaklardan (Borsa İstanbul, TCMB, bankalar, Kapalıçarşı, TEFAS, büyük finans siteleri) bul. Hisse için son işlem fiyatı, fon için son pay fiyatı, döviz ve altın için satış fiyatı ver. Bulamadığın varlığın fiyatını null yaz; tahmin etme.
Varlıklar: ${JSON.stringify(items)}
Yalnızca şu JSON dizisini döndür: [{"id": "...", "fiyat": "1234.5678"|null, "kaynak": "kaynak adı", "url": "https://...", "zaman": "fiyatın tarih/saati"}]`, { webSearch: true, modelTier: 'default' });
    box.remove();
    const res = (Array.isArray(r) ? r : []).map(x => ({ ...x, it: items.find(i => i.id === x.id), p: x && x.fiyat !== null ? F.dec(String(x.fiyat), 6) : NaN })).filter(x => x.it && x.p > 0);
    if (!res.length) return toast('Fiyat bulunamadı; elle girin.');
    const cur = x => x.id.startsWith('kur_') ? rates()[x.id.slice(4)] : (assetOf(x.id) || {}).price;
    openForm({
      title: 'Bulunan fiyatları onaylayın', ok: 'Seçilenleri kaydet',
      fields: [{ t: 'info', key: 'i', html: '<div class="alert">Fiyatlar web aramasıyla bulundu. Kaynağını kontrol edin; yalnızca işaretlediğiniz fiyatlar kaydedilir.</div>' }, ...res.map(x => ({ id: 'ok_' + x.id, t: 'check', val: true, full: 1, l: `${x.it.ad}: ${F.fmtDec(x.p, 6)} ₺ (şimdiki ${cur(x) ? F.fmtDec(cur(x), 6) : '—'}) · ${String(x.kaynak || '').slice(0, 60)} ${String(x.zaman || '').slice(0, 40)}` })),
        { t: 'info', key: 'u', html: res.filter(x => /^https:\/\//.test(x.url || '')).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.it.ad)} kaynağı</a>`).join(' · ') }],
      onSave: v => {
        const rt = { ...rates() }; let n = 0;
        for (const x of res) { if (!v['ok_' + x.id]) continue; n++; const src = 'Claude web araması: ' + String(x.kaynak || '').slice(0, 60); if (x.id.startsWith('kur_')) rt[x.id.slice(4)] = x.p; else savePrice(assetOf(x.id), x.p, T(), src); }
        if (res.some(x => x.id.startsWith('kur_') && v['ok_' + x.id])) setS({ rates: rt, ratesAt: new Date().toLocaleString('tr-TR') + ' (web araması)' });
        toast(n + ' fiyat güncellendi.');
      },
    });
  } catch (e) { box.remove(); toast(aiErr(e)); }
}
function divForm(a) {
  txForm('gelir', null, { cat: a.cls === 'borsa' ? 'faiz' : 'yatgetiri', desc: a.name + ' getirisi' });
  const orig = FORM.cfg.onSave; FORM.cfg.onSave = async v => { const r = await orig(v); const last = S.tx[S.tx.length - 1]; if (r === undefined && last && last.kind === 'gelir') putTx({ ...last, assetId: a.id }); return r; };
}

UI.itab = 'portfoy';
P.yatirimlar = {
  t: 'Yatırımlar',
  top: () => `<button class="btn" data-act="assetNew">+ Varlık</button><button class="btn pri" data-act="trade">+ Alış / satış</button>`,
  html() {
    const t = T(), pf = F.portfolio(S, t), ps = pf.ps.filter(p => !p.a.contract && (p.qty > 0 || p.realized));
    let h = '<div class="grid">';
    const totPL = pf.unrealized + pf.realized;
    h += `<div class="kpis c12"><div><div class="lbl">Güncel portföy değeri</div><div class="big inv">${M(pf.value)}</div></div><div><div class="lbl">Maliyet (eldeki)</div><div class="big">${M(pf.cost)}</div></div><div><div class="lbl">Gerçekleşmemiş kâr/zarar</div><div class="big ${sgn(pf.unrealized)}">${F.fmt(pf.unrealized, 'TRY', { sign: 1 })}</div><div class="s">${pctTxt(pf.upct)}</div></div><div><div class="lbl">Gerçekleşmiş kâr/zarar</div><div class="big ${sgn(pf.realized)}">${F.fmt(pf.realized, 'TRY', { sign: 1 })}</div></div>
      <div><div class="lbl">Toplam yatırılan (alışlar)</div><div class="mid">${M(pf.buys)}</div></div><div><div class="lbl">Toplam kâr/zarar</div><div class="mid ${sgn(totPL)}">${F.fmt(totPL, 'TRY', { sign: 1 })}</div></div><div><div class="lbl">Temettü / faiz gelirleri</div><div class="mid">${M(pf.income)}</div></div><div><div class="lbl">Komisyon ve masraflar</div><div class="mid">${M(pf.fees)}</div></div></div>`;
    if (!live('asset').length) return h + card('Portföy boş', '<p>Altın, döviz, hisse, fon veya diğer yatırımlarınızı ekleyin. Alım, nakdin yatırıma dönüşmesi olarak işlenir; gider yazılmaz.</p><button class="btn pri" data-act="assetNew">Varlık ekle</button>', 'c12') + '</div>';
    const stale = ps.filter(p => p.qty > 0 && (!p.a.priceAt || F.diffDays(p.a.priceAt, t) > 7));
    h += `<div class="c12 row"><button class="btn sm" data-act="pricesAI">Fiyatları Claude ile güncelle (web)</button><span class="note fill">${stale.length ? stale.length + ' varlığın fiyatı 7 günden eski.' : 'Fiyatlar son 7 gün içinde girildi.'} Fiyatlar canlı değildir; her fiyatın altında son güncelleme tarihi yazar. Fiyatı tıklayarak elle girebilirsiniz. Bu bölüm alım-satım tavsiyesi vermez.</span></div>`;
    h += card('Varlıklar', `<div class="scroll"><table class="stack"><thead><tr><th>Varlık</th><th class="r">Miktar</th><th class="r">Ort. maliyet</th><th class="r">Güncel fiyat</th><th class="r">Değer</th><th class="r">Kâr/zarar</th><th class="r">Pay</th><th></th></tr></thead><tbody>${ps.map(p => `<tr><td><b>${esc(p.a.name)}</b><div class="s mut">${esc(INVC[p.a.cls] || p.a.cls)} · ${esc(p.a.sub)}${p.a.symbol ? ' · ' + esc(p.a.symbol) : ''}${p.first ? ' · ilk alış ' + F.fmtDate(p.first) : ''}</div></td><td class="r">${qtyFmt(p.qty)} ${esc(p.a.unit || '')}</td><td class="r">${p.qty ? priceFmt(F.mulDiv(p.cost, 10000000000, p.qty)) : '—'}</td><td class="r"><button class="btn sm ghost" data-act="price" data-id="${esc(p.a.id)}">${p.a.price ? priceFmt(p.a.price) : 'Fiyat gir'}</button><div class="s mut">${p.a.priceAt ? F.fmtDate(p.a.priceAt) + ' · ' + esc(String(p.a.priceSrc || '').slice(0, 40)) : 'fiyat yok: maliyetten'}</div></td><td class="r"><b>${M(p.value)}</b></td><td class="r ${sgn(p.unrealized)}">${F.fmt(p.unrealized, 'TRY', { sign: 1 })}<div class="s">${pctTxt(p.upct)}${p.realized ? ' · gerç. ' + F.fmt(p.realized, 'TRY', { sign: 1 }) : ''}</div></td><td class="r">${pctTxt(F.pct(p.value, pf.value))}</td><td><button class="btn sm" data-act="trade" data-id="${esc(p.a.id)}">Al</button> <button class="btn sm" data-act="tradeSell" data-id="${esc(p.a.id)}">Sat</button> <button class="btn sm ghost" data-act="assetEdit" data-id="${esc(p.a.id)}">⋯</button></td></tr>`).join('')}</tbody></table></div>`, 'c12');
    const byCls = {}; for (const p of ps) { const o = byCls[p.a.cls] || (byCls[p.a.cls] = { value: 0, cost: 0, realized: 0 }); o.value += p.value; o.cost += p.cost; o.realized += p.realized; }
    h += card('Varlık dağılımı', '<div class="chart s"><canvas id="cInvD"></canvas></div>', 'c4');
    h += card('Türlere göre performans', Object.entries(byCls).map(([c, o]) => kv(INVC[c], `${M(o.value)} · <span class="${sgn(o.value - o.cost)}">${pctTxt(F.pct(o.value - o.cost, o.cost))}</span>`)).join(''), 'c4');
    const ranked = ps.filter(p => p.qty > 0 && p.cost > 0).sort((a, b) => b.upct - a.upct);
    h += card('En iyi ve en kötü', ranked.length ? kv('En iyi: ' + ranked[0].a.name, `<span class="${sgn(ranked[0].upct)}">${pctTxt(ranked[0].upct)}</span>`) + (ranked.length > 1 ? kv('En kötü: ' + ranked[ranked.length - 1].a.name, `<span class="${sgn(ranked[ranked.length - 1].upct)}">${pctTxt(ranked[ranked.length - 1].upct)}</span>`) : '') : '<p class="empty">Veri yok.</p>', 'c4');
    const y = t.slice(0, 4), yr = F.invReturn(S, y + '-01-01', t);
    h += card('Aylık getiri (son 12 ay)', '<div class="chart"><canvas id="cInvR"></canvas></div>' + `<p class="note">Getiri = değer değişimi − net para girişi + temettü/faiz. ${y} yılı getirisi: <b class="${sgn(yr.gain)}">${F.fmt(yr.gain, 'TRY', { sign: 1 })} (${pctTxt(yr.pct)})</b>. Geçmiş getiri gelecek getirinin garantisi değildir.</p>`, 'c8');
    h += card('Portföy değeri', '<div class="chart s"><canvas id="cInvV"></canvas></div>', 'c4');
    h += card('Yatırım işlemleri', txList(live('tx').filter(x => x.assetId)), 'c12');
    return h + '</div>';
  },
  after() {
    const t = T(), pf = F.portfolio(S, t); if (!pf.ps.length) return;
    const cls = {}; for (const p of pf.ps) cls[p.a.cls] = (cls[p.a.cls] || 0) + p.value;
    const inv = cssColor('--inv'), pal = [inv, '#a78bfa', '#5b21b6', '#c4b5fd'];
    chart('cInvD', { type: 'doughnut', data: { labels: Object.keys(cls).map(c => INVC[c]), datasets: [{ data: Object.values(cls).map(tl), backgroundColor: pal, borderWidth: 0 }] }, options: { cutout: '60%', plugins: { legend: { position: 'bottom' } } } });
    const cm = F.ym(t), months = []; for (let i = 11; i >= 0; i--) months.push(F.ymAdd(cm, -i));
    const rs = months.map(m => F.invReturn(S, m + '-01', m === cm ? t : F.ymEnd(m)));
    chart('cInvR', { type: 'bar', data: { labels: months.map(m => F.ymLabel(m, 1)), datasets: [{ label: 'Getiri', data: rs.map(r => tl(r.gain)), backgroundColor: rs.map(r => r.gain >= 0 ? cssColor('--pos') : cssColor('--neg')), borderRadius: 3 }] } });
    chart('cInvV', { type: 'line', data: { labels: months.map(m => F.ymLabel(m, 1)), datasets: [{ label: 'Değer', data: months.map(m => tl(F.portfolio(S, m === cm ? t : F.ymEnd(m)).value)), borderColor: inv, backgroundColor: inv, tension: .25 }, { label: 'Maliyet', data: months.map(m => tl(F.portfolio(S, m === cm ? t : F.ymEnd(m)).cost)), borderColor: cssColor('--mut'), borderDash: [4, 4], pointRadius: 0 }] } });
  },
};
EXTRA_DASH.yat = () => { const pf = F.portfolio(S, T()); return pf.ps.length ? card('Yatırım portföyü', `<div class="big inv">${M(pf.value)}</div>${kv('Maliyet', M(pf.cost))}${kv('Gerçekleşmemiş', `<span class="${sgn(pf.unrealized)}">${F.fmt(pf.unrealized, 'TRY', { sign: 1 })} (${pctTxt(pf.upct)})</span>`)}${kv('Gerçekleşmiş', F.fmt(pf.realized, 'TRY', { sign: 1 }))}<p class="note">Harcanabilir bakiyeye dahil değildir; net varlığa dahildir.</p>`, 'c6', '<a href="#yatirimlar">Detay</a>') : ''; };
EXTRA_DASH.maas = () => { const s = live('slip').filter(x => !x.extraSlip).sort((a, b) => a.ym < b.ym ? 1 : -1)[0]; if (!s) return ''; const ty = F.taxYear(S, s.ym.slice(0, 4)), b = ty.proj && ty.proj.bracket; return card('Son bordro', `${kv(F.ymLabel(s.ym), nv(s, 'net') !== null ? M(nv(s, 'net')) : '—')}${kv('Kümülatif matrah', M(ty.cum))}${b ? kv('Vergi dilimi', '%' + b.rate) + (b.left !== null ? kv('Sonraki dilime kalan', M(b.left)) : '') : ''}`, 'c6', '<a href="#maas">Detay</a>'); };
DASH.splice(DASH.length - 3, 0, ['yat', 'Yatırım portföyü'], ['maas', 'Son bordro ve vergi dilimi']);

/* ===================== AŞAMA 5: ASİSTAN ===================== */
const CHAT = { turns: [], busy: false, ctl: null, err: '' };
function context() {
  const t = T(), cm = F.ym(t), s = F.summary(S, t), r2 = k => F.fmt(k);
  const m = F.monthly(S, 24, cm).filter(x => x.inc || x.exp).map(x => ({ ay: x.ym, gelir: r2(x.inc), gider: r2(x.exp), net: r2(x.net), tasarruf_orani: x.inc ? x.rate + '%' : null, kategoriler: Object.fromEntries(Object.entries(x.byCat).map(([c, o]) => [catName(c), { toplam: r2(o.total), alt: Object.fromEntries(Object.entries(o.subs).map(([a, b]) => [a, r2(b)])) }])), gelir_kategorileri: Object.fromEntries(Object.entries(x.incCat).map(([c, v]) => [catName(c), r2(v)])) }));
  const extra = cardDues().map(p => ({ date: p.due, name: p.name, amt: -p.amt, src: 'Kart ekstresi' }));
  const fc = [30, 90].map(d => { const f = F.forecast(S, t, d, extra); return { gun: d, bugunku_harcanabilir: r2(f.start), kesin_gelir: r2(f.cin), kesin_odemeler: r2(f.cout), tahmini_degisken_harcama: r2(f.est), kesinlerden_sonra: r2(f.endCert), tahmini_kalan: r2(f.endEst) }; });
  const nm = F.ymAdd(cm, 1), fn = F.forecast(S, t, F.diffDays(t, F.ymEnd(nm)), extra);
  const pf = F.portfolio(S, t), y = t.slice(0, 4), ty = F.taxYear(S, y), yr = F.invReturn(S, y + '-01-01', t);
  const tx = live('tx').filter(x => x.date > F.addDays(t, -400)).sort((a, b) => a.date < b.date ? -1 : 1).slice(-2500).map(x => [x.date, KIND[x.kind], r2(x.kind === 'duzeltme' ? x.amt : x.amt), x.cat ? catName(x.cat) + (x.sub ? '/' + x.sub : '') : '', (x.desc || '').slice(0, 40), accName(x.acc) + (x.to ? '→' + accName(x.to) : '')].join(' | '));
  return {
    bugun: t, para_birimi: 'TL',
    ozet: { toplam_varlik: r2(s.assets), toplam_borc: r2(s.liabilities), net_varlik: r2(s.net), harcanabilir_nakit: r2(s.liquid), kart_borclari: r2(s.cards), krediler: r2(s.loans), yatirim_degeri: r2(s.inv) },
    hesaplar: s.per.map(p => ({ ad: p.a.name, tur: F.ACCT[p.a.type], bakiye: F.fmt(p.bal, p.a.cur), tl: r2(p.tl) })),
    aylik: m,
    duzenli_kayitlar: live('rule').filter(r => r.active).map(r => ({ ad: r.name, tur: r.kind, tutar: r2(r.amt), siklik: F.FREQ[r.freq], sonraki: r.next })),
    yaklasan_odemeler: allPays().filter(p => p.due <= F.addDays(t, 90)).map(p => ({ ad: p.name, tutar: r2(p.amt), son_tarih: p.due })),
    nakit_akisi_tahmini: fc, gelecek_ay_sonu_tahmini: { ay: nm, kesin: r2(fn.endCert), tahmini: r2(fn.endEst) },
    butce_bu_ay: F.budget(S, cm).map(b => ({ kategori: catName(b.b.cat) + (b.b.sub ? '/' + b.b.sub : ''), sinir: r2(b.b.limit), harcanan: r2(b.spent), kullanim: b.pct + '%' })),
    borclar: live('debt').map(d => ({ ad: d.name, kalan: r2(F.debtRemaining(S, d)), taksit: r2(d.installment || 0), aylik_faiz: d.rate ? F.fmtDec(d.rate) + '%' : null })),
    kredi_kartlari: accs().filter(a => a.type === 'kk').map(a => { const c = F.card(S, a, t); return { ad: a.name, limit: r2(c.limit), toplam_borc: r2(c.total), donem_borcu: r2(c.stmtLeft), son_odeme: c.due }; }),
    hedefler: live('goal').map(g => { const e = F.goalEta(g, t); return { ad: g.name, hedef: r2(g.target), biriken: r2(e.saved), ilerleme: e.pct + '%', aylik_hiz: r2(e.rate), tahmini_ulasma: e.eta, hedef_tarihi: g.date || null }; }),
    yatirim: { deger: r2(pf.value), maliyet: r2(pf.cost), gerceklesmemis: r2(pf.unrealized), gerceklesmis: r2(pf.realized), bu_yil_getiri: r2(yr.gain) + ' (' + yr.pct + '%)', varliklar: pf.ps.filter(p => p.qty).map(p => ({ ad: p.a.name, deger: r2(p.value), maliyet: r2(p.cost), kar_zarar_yuzde: p.upct + '%', fiyat_tarihi: p.a.priceAt || null })) },
    bordrolar: live('slip').sort((a, b) => a.ym < b.ym ? -1 : 1).slice(-24).map(s => ({ ay: s.ym, ek: !!s.extraSlip, brut: nv(s, 'brut') !== null ? r2(nv(s, 'brut')) : null, net: nv(s, 'net') !== null ? r2(nv(s, 'net')) : null, toplam_kesinti: slipSum(s, 'kesinti') !== null ? r2(slipSum(s, 'kesinti')) : null, gelir_vergisi: nv(s, 'gelirVergisi') !== null ? r2(nv(s, 'gelirVergisi')) : null, matrah: nv(s, 'gvMatrah') !== null ? r2(nv(s, 'gvMatrah')) : null })),
    vergi_bu_yil: ty.proj ? { kumulatif_matrah: r2(ty.cum), dilim: ty.proj.bracket && ty.proj.bracket.rate + '%', sonraki_dilime_kalan: ty.proj.bracket && ty.proj.bracket.left !== null ? r2(ty.proj.bracket.left) : null, tahmini_yillik_vergi: r2(ty.proj.yearTax), not: 'tahmini' } : null,
    islemler_son_13_ay: 'tarih | tür | tutar | kategori | açıklama | hesap\n' + tx.join('\n'),
  };
}
const RULES = `Sen bu kişinin kişisel finans uygulamasındaki asistansın. Türkçe, kısa ve net yanıt ver.
KURALLAR:
1. Yalnızca aşağıdaki VERİ'ye dayan. Veride olmayan bir şeyi biliyormuş gibi yapma; eksikse "kayıtlarda bu bilgi yok" de ve neyin girilmesi gerektiğini söyle.
2. Hesap yaparken tutarları veriden al, nasıl hesapladığını bir cümleyle göster. Kesin olmayan sonuçları "tahmini" diye işaretle.
3. Gerçekleşmiş veriler ile öneri/yorumu ayır: önce "Kayıtlara göre:" başlığıyla rakamları, sonra gerekiyorsa "Öneri:" başlığıyla yorumunu yaz.
4. Yatırımda kesin kazanç, garanti veya al/sat tavsiyesi verme; geçmiş getirinin geleceği garanti etmediğini belirt.
5. Para biçimi: 1.234,56 ₺. Tarih biçimi: GG.AA.YYYY. Markdown tablo kullanma; kısa maddeler kullanabilirsin.
6. Transferler, kart ekstresi ödemeleri, kredi ana parası ve yatırım alımları gider değildir; veride gider olarak yalnızca "gider" ve borç faizleri sayılır.`;
P.asistan = {
  t: 'Finans Asistanı',
  top: () => CHAT.turns.length ? '<button class="btn sm" data-act="chatClear">Yeni sohbet</button>' : '',
  html() {
    const sug = ['Bu ay param en çok nereye gitti?', 'Geçen aya göre ne kadar fazla harcadım?', 'Son 6 ayda ne kadar biriktirdim?', 'Araç için bu yıl toplam ne kadar harcadım?', 'Maaşımın yüzde kaçı giderlere gidiyor?', 'Önümüzdeki ay bütün ödemelerden sonra ne kadar param kalır?', 'Hangi kategoride harcamalarımı azaltabilirim?', 'Yıllık toplam yatırım getirim ne kadar?', 'Maaşımın ne kadarı vergi ve kesintilere gidiyor?', 'Bu hızla birikim hedefime ne zaman ulaşırım?'];
    return `<div class="grid"><section class="card c12"><p class="note" style="margin-top:0">Asistan yalnızca bu uygulamadaki kayıtlarınızı kullanır. Sorduğunuzda özet veriler ve son 13 ayın işlemleri, kendi Claude hesabınız üzerinden Claude’a gönderilir. Yanıtlar finansal tavsiye değildir.</p>
      <div id="chat" class="list" aria-live="polite">${CHAT.turns.map((m, i) => `<div class="it" style="display:block;${m.role === 'user' ? 'background:var(--sf2);border-radius:10px;padding:10px 12px;border:0;margin:8px 0' : ''}"><div class="s">${m.role === 'user' ? 'Siz' : 'Asistan'}</div><div class="msg" data-i="${i}" style="white-space:pre-wrap">${esc(m.content)}</div></div>`).join('')}</div>
      <p class="err" id="chatErr">${esc(CHAT.err)}</p>
      ${CHAT.turns.length ? '' : `<div class="chips" style="margin-bottom:12px">${sug.map(q => `<button class="tag" style="cursor:pointer;font-size:14px;padding:6px 12px" data-act="ask" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`}
      <form id="chatF" class="row"><input id="chatQ" class="fill" style="min-height:44px;border:1px solid var(--ln);border-radius:10px;background:var(--bg);padding:0 12px;font-size:16px" placeholder="Sorunuzu yazın" autocomplete="off" ${CHAT.busy ? 'disabled' : ''}><button class="btn pri" ${CHAT.busy ? 'hidden' : ''}>Sor</button><button type="button" class="btn" data-act="chatStop" ${CHAT.busy ? '' : 'hidden'}>Durdur</button></form></section></div>`;
  },
};
async function ask(q) {
  q = String(q || '').trim(); if (!q || CHAT.busy) return;
  const sample = await useCap('sample'); if (!sample) { CHAT.err = 'Asistan bu görünümde kullanılamıyor (claude.ai içinde açın).'; render(); return; }
  CHAT.err = ''; CHAT.turns.push({ role: 'user', content: q }, { role: 'assistant', content: 'Düşünüyor…' }); CHAT.busy = true; render();
  const ctl = CHAT.ctl = new AbortController();
  const data = JSON.stringify(context());
  const turns = [{ role: 'user', content: RULES + '\n\nVERİ (JSON):\n' + data.slice(0, 230000) }].concat(CHAT.turns.slice(0, -1).slice(-12));
  const last = CHAT.turns[CHAT.turns.length - 1];
  const paint = () => { const el = document.querySelector(`.msg[data-i="${CHAT.turns.length - 1}"]`); if (el) el.textContent = last.content; };
  try {
    const r = await sample(turns, { cache: false, signal: ctl.signal, onText: ({ text }) => { last.content = text; paint(); } });
    last.content = r.text + (r.truncated ? '\n\n(Yanıt kısaltıldı.)' : '');
  } catch (e) { last.content = e.text || ''; if (!last.content) CHAT.turns.splice(-2, 2); if (e.code !== 'cancelled') CHAT.err = aiErr(e); }
  CHAT.busy = false; render();
  const qi = $('#chatQ'); if (qi && UI.route === 'asistan') qi.focus();
}
document.addEventListener('submit', e => { if (e.target.id === 'chatF') { e.preventDefault(); ask($('#chatQ').value); } });
NAV.splice(NAV.findIndex(n => n[0] === 'raporlar') + 1, 0, ['asistan', 'Finans Asistanı']);

/* ===================== Dışa aktarma: PDF ve Excel ===================== */
function repCells() {
  const { head, rows } = REPORT;
  return rows.map(r => r.map((v, i) => typeof v === 'number' ? (/Pay|Tasarruf|%/.test(head[i]) ? pctTxt(v) : M(v)) : String(v ?? '')));
}
const ab2b64 = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
let FONTS = null;
async function pdfReport() {
  if (!REPORT.rows.length) return toast('Dışa aktarılacak veri yok.');
  toast('PDF hazırlanıyor…');
  try {
    await loadScript(CDN + 'jspdf/2.5.1/jspdf.umd.min.js'); await loadScript(CDN + 'jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
    if (!FONTS) FONTS = await Promise.all(['fonts/DejaVuSans.ttf', 'fonts/DejaVuSans-Bold.ttf'].map(async u => ab2b64(await (await fetch(u)).arrayBuffer())));
    const { jsPDF } = window.jspdf, doc = new jsPDF({ orientation: REPORT.head.length > 5 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    doc.addFileToVFS('DV.ttf', FONTS[0]); doc.addFont('DV.ttf', 'DV', 'normal'); doc.addFileToVFS('DVB.ttf', FONTS[1]); doc.addFont('DVB.ttf', 'DV', 'bold'); doc.setFont('DV', 'bold');
    const fl = F.flows(S, REPORT.from, REPORT.to);
    doc.setFontSize(16); doc.text(REPORT.name, 40, 48); doc.setFont('DV', 'normal'); doc.setFontSize(10);
    doc.text(`${F.fmtDate(REPORT.from)} – ${F.fmtDate(REPORT.to)} · oluşturma ${F.fmtDate(T())}`, 40, 66);
    doc.text(`Gelir ${M(fl.inc)}   Gider ${M(fl.exp)}   Net ${M(fl.net)}   Tasarruf oranı ${fl.inc ? pctTxt(fl.rate) : '—'}`, 40, 84);
    doc.autoTable({ startY: 100, head: [REPORT.head], body: repCells(), styles: { font: 'DV', fontSize: 9, cellPadding: 4 }, headStyles: { font: 'DV', fontStyle: 'bold', fillColor: [30, 58, 138] }, columnStyles: Object.fromEntries(REPORT.head.map((h, i) => [i, { halign: i ? 'right' : 'left' }])), margin: { left: 40, right: 40 } });
    const pages = doc.getNumberOfPages(); for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.text(appName() + ' · sayfa ' + i + '/' + pages, 40, doc.internal.pageSize.getHeight() - 20); }
    const blob = doc.output('blob');
    if (!(await download(fileBase() + '.pdf', blob, 'application/pdf'))) toast('PDF indirilemedi. Bilgisayarda veya tarayıcıda açmayı deneyin.');
  } catch (e) { console.error(e); toast('PDF oluşturulamadı: ' + (e.message || 'hata')); }
}
const fileBase = () => (REPORT.name || 'rapor').toLocaleLowerCase('tr-TR').replace(/[^a-z0-9çğıöşü]+/g, '-') + '_' + REPORT.from + '_' + REPORT.to;
async function xlsxBook(sheets, name) {
  try {
    await loadScript(CDN + 'xlsx/0.18.5/xlsx.full.min.js');
    const wb = XLSX.utils.book_new();
    for (const [title, head, rows, moneyCols] of sheets) {
      const ws = XLSX.utils.aoa_to_sheet([head].concat(rows.map(r => r.map((v, i) => typeof v === 'number' && moneyCols(i) ? v / 100 : v))));
      const rg = XLSX.utils.decode_range(ws['!ref']);
      for (let R = 1; R <= rg.e.r; R++) for (let C = 0; C <= rg.e.c; C++) { const c = ws[XLSX.utils.encode_cell({ r: R, c: C })]; if (c && c.t === 'n' && moneyCols(C)) c.z = '#,##0.00 "₺"'; }
      ws['!cols'] = head.map((h, i) => ({ wch: i ? 16 : 28 }));
      XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31));
    }
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    if (!(await download(name + '.xlsx', new Blob([out]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))) toast('Excel indirilemedi.');
  } catch (e) { console.error(e); toast('Excel oluşturulamadı.'); }
}
const txRows = (from, to) => live('tx').filter(t => (!from || t.date >= from) && (!to || t.date <= to)).sort((a, b) => a.date < b.date ? -1 : 1).map(t => [F.fmtDate(t.date), KIND[t.kind], txTitle(t), t.cat ? catName(t.cat) : '', t.sub || '', accName(t.acc), t.to ? accName(t.to) : '', (['gider', 'borc_odeme', 'yatirim_al'].includes(t.kind) ? -1 : 1) * t.amt, t.note || '']);
const TXH = ['Tarih', 'Tür', 'Açıklama', 'Kategori', 'Alt kategori', 'Hesap', 'Karşı hesap', 'Tutar', 'Not'];
function xlsxReport() {
  if (!REPORT.rows.length) return toast('Dışa aktarılacak veri yok.');
  const { head } = REPORT;
  xlsxBook([[REPORT.name, head, REPORT.rows, i => i > 0 && !/Pay|Tasarruf/.test(head[i])], ['İşlemler', TXH, txRows(REPORT.from, REPORT.to), i => i === 7]], fileBase());
}
function xlsxAll() {
  xlsxBook([
    ['İşlemler', TXH, txRows(), i => i === 7],
    ['Hesaplar', ['Hesap', 'Tür', 'Banka', 'Para birimi', 'Bakiye'], accs(true).map(a => [a.name, F.ACCT[a.type], a.bank || '', a.cur, F.balances(S)[a.id] || 0]), i => i === 4],
    ['Ödemeler', ['Ödeme', 'Kategori', 'Son tarih', 'Sıklık', 'Tutar', 'Durum'], live('pay').map(p => [p.name, p.pcat, F.fmtDate(p.due), p.freq === 'tek' ? 'Tek' : F.FREQ[p.freq], p.amt, p.active ? 'Bekliyor' : 'Ödendi']), i => i === 4],
    ['Borçlar', ['Borç', 'Tür', 'Başlangıç', 'Kalan', 'Taksit'], live('debt').map(d => [d.name, DEBT[d.type], d.amount, F.debtRemaining(S, d), d.installment || 0]), i => i >= 2],
    ['Bordrolar', ['Dönem', 'Brüt', 'Toplam kesinti', 'Net', 'GV matrahı', 'Gelir vergisi', 'Damga vergisi'], live('slip').map(s => [s.ym, nv(s, 'brut'), slipSum(s, 'kesinti'), nv(s, 'net'), nv(s, 'gvMatrah'), nv(s, 'gelirVergisi'), nv(s, 'damgaVergisi')].map(x => x === null ? '' : x)), i => i > 0],
    ['Yatırımlar', ['Varlık', 'Tür', 'Miktar', 'Maliyet', 'Değer', 'Gerçekleşmemiş', 'Gerçekleşmiş'], F.portfolio(S, T()).ps.map(p => [p.a.name, INVC[p.a.cls], p.qty / 1e6, p.cost, p.value, p.unrealized, p.realized]), i => i >= 3],
  ], 'kisisel-finans-tum-kayitlar_' + T());
}

/* ===================== Örnek veri (Aşama 3-4) ===================== */
function sampleMore() {
  const t = T(), cm = F.ym(t), X = { sample: 1 }, pre = 'ornek_';
  for (let i = 11; i >= 0; i--) {
    const ym = F.ymAdd(cm, -i); if (ym + '-15' > t) continue;
    const raise = (+ym.slice(5) >= 7 && ym.slice(0, 4) === cm.slice(0, 4)) ? 1.11 : 1;
    const v = { tabanAylik: 1450000, kidemAylik: 52000, yanOdeme: 980000, ozelHizmet: 3100000, gorevTazminati: 1650000, ekOdeme: 1200000, aileYardimi: 182000, cocukYardimi: 64000 };
    for (const k in v) v[k] = Math.round(v[k] * raise);
    const brut = Object.values(v).reduce((a, b) => a + b, 0);
    const sgk = Math.round(brut * 0.16), gvMatrah = brut - sgk - v.aileYardimi - v.cocukYardimi;
    const s0 = { set: S.set, slip: live('slip').filter(x => x.ym.startsWith(ym.slice(0, 4)) && x.ym < ym && !x.extraSlip) };
    const cum = F.taxYear(s0, ym.slice(0, 4)).cum, cfg = F.taxCfg(S, ym.slice(0, 4));
    const m = +ym.slice(5), gv = cfg ? Math.max(0, F.taxOn(cum + gvMatrah, cfg.br) - F.taxOn(cum, cfg.br) - F.minWageExempt(cfg, m).gv) : 0;
    const dv = cfg ? Math.max(0, F.mulDiv(brut, cfg.dv, 1000000) - F.minWageExempt(cfg, m).dv) : 0;
    const oyak = Math.round(brut * 0.1);
    const kes = { gelirVergisi: gv, damgaVergisi: dv, sgk, emeklilik: oyak };
    const net = brut - gv - dv - sgk - oyak;
    put('slip', { id: ym, ym, title: F.ymLabel(ym) + ' maaşı', v: { ...v, ...kes, brut, net, gvMatrah, kumMatrah: cum + gvMatrah, dvMatrah: brut, gosterge: 1500, ekGosterge: 3600 }, custom: [], src: 'elle', ...X });
  }
  const A = (id, o) => put('asset', { id: pre + id, ...o, ...X });
  const d0 = F.ymAdd(cm, -8) + '-10', d1 = F.ymAdd(cm, -3) + '-12';
  A('au', { cls: 'altin', sub: 'Gram altın', name: 'Gram altın', unit: 'gram', hist: [{ d: d0, p: F.dec('4.150', 6), s: 'işlem' }, { d: d1, p: F.dec('5.300', 6), s: 'işlem' }, { d: t, p: F.dec('5.750', 6), s: 'örnek' }], price: F.dec('5.750', 6), priceAt: t, priceSrc: 'Örnek fiyat' });
  A('usd', { cls: 'doviz', sub: 'ABD doları', name: 'ABD doları', symbol: 'USD', unit: 'birim', hist: [{ d: d0, p: F.dec('39,8', 6), s: 'işlem' }, { d: t, p: F.dec('42,5', 6), s: 'örnek' }], price: F.dec('42,5', 6), priceAt: t, priceSrc: 'Örnek fiyat' });
  A('fon', { cls: 'borsa', sub: 'Yatırım fonu', name: 'Hisse senedi fonu', symbol: 'ORNK', unit: 'pay', hist: [{ d: d0, p: F.dec('1,85', 6), s: 'işlem' }, { d: t, p: F.dec('2,21', 6), s: 'örnek' }], price: F.dec('2,21', 6), priceAt: t, priceSrc: 'Örnek fiyat' });
  const tr = (id, o) => putTx({ id: pre + id, ts: 0, ...o, ...X });
  tr('y1', { kind: 'yatirim_al', assetId: pre + 'au', acc: pre + 'vad', qty: F.dec('10', 6), unit: F.dec('4.150', 6), fee: 0, amt: F.parse('41.500'), date: d0, desc: 'Gram altın alış' });
  tr('y2', { kind: 'yatirim_al', assetId: pre + 'au', acc: pre + 'vad', qty: F.dec('5', 6), unit: F.dec('5.300', 6), fee: 0, amt: F.parse('26.500'), date: d1, desc: 'Gram altın alış' });
  tr('y3', { kind: 'yatirim_al', assetId: pre + 'usd', acc: '', qty: F.dec('1.000', 6), unit: F.dec('39,8', 6), fee: 0, amt: F.parse('39.800'), date: d0, desc: 'Eldeki dolar (devir)' });
  tr('y4', { kind: 'yatirim_al', assetId: pre + 'fon', acc: pre + 'isb', qty: F.dec('10.000', 6), unit: F.dec('1,85', 6), fee: F.parse('25'), amt: F.parse('18.525'), date: d0, desc: 'Fon alış' });
  tr('y5', { kind: 'yatirim_sat', assetId: pre + 'au', acc: pre + 'vad', qty: F.dec('3', 6), unit: F.dec('5.750', 6), fee: 0, amt: F.parse('17.250'), date: F.addDays(t, -5) < d1 ? d1 : F.addDays(t, -5), desc: 'Gram altın satış' });
}
const _sample = ACT.sample;
ACT.sample = async el => { await _sample(el); if (live('acc').some(a => a.sample)) { sampleMore(); changed(); } };

/* ===================== Olaylar ===================== */
Object.assign(ACT, {
  slipNew: () => slipForm(), slipRead: () => slipRead(), slipEdit: e => slipForm(S.slip.find(s => s.id === e.dataset.id)),
  mtab: e => { UI.mtab = e.dataset.k; render(); },
  taxEdit: e => taxForm(e.dataset.y), taxAI: () => taxAI(),
  slipCustom: () => { const g = id => [...new Set($(id).value.split('\n').map(x => x.trim()).filter(Boolean))].slice(0, 30); setS({ slipCustom: { kazanc: g('#sck'), kesinti: g('#scs') } }); toast('Kalemler kaydedildi.'); changed(); },
  assetNew: () => assetForm(), assetEdit: e => assetForm(assetOf(e.dataset.id)),
  trade: e => tradeForm(e.dataset.id ? assetOf(e.dataset.id) : null), tradeSell: e => tradeForm(assetOf(e.dataset.id), null, 'sat'),
  price: e => priceForm(assetOf(e.dataset.id)), pricesAI: () => pricesAI(false), ratesAI: () => pricesAI(true),
  ask: e => ask(e.dataset.q), chatStop: () => CHAT.ctl && CHAT.ctl.abort(), chatClear: () => { CHAT.turns = []; CHAT.err = ''; render(); },
  pdf: () => pdfReport(), xlsx: () => xlsxReport(), xlsxAll: () => xlsxAll(),
});
document.addEventListener('change', e => { if (e.target.id === 'tysel') { UI.ty = e.target.value; render(); } });

/* Ayarlar'a ekler */
const _ayar = P.ayarlar.html;
P.ayarlar.html = () => _ayar().replace('<button class="btn sm pri" data-act="saveRates">Kurları kaydet</button>', '<button class="btn sm pri" data-act="saveRates">Kurları kaydet</button><button class="btn sm" data-act="ratesAI">Claude ile güncelle (web)</button>')
  .replace('<button class="btn sm" data-act="copyBackup">Yedeği kopyala</button>', '<button class="btn sm" data-act="copyBackup">Yedeği kopyala</button><button class="btn sm" data-act="xlsxAll">Tüm kayıtlar (Excel)</button>');

/* Yeniden yayında ekran durumunu koru ve başlat */
const hot = window.claude && window.claude.hot;
/* anlık durum kaydı premium.js içinde */
/* başlatma premium.js sonunda */
