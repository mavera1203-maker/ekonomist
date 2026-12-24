/* Kişisel Finans — hesaplama çekirdeği.
 * Bütün para tutarları kuruş cinsinden tam sayıdır (1 ₺ = 100). Kayan noktalı
 * para işlemi yapılmaz; çarpma/bölme BigInt ile yarım-yukarı yuvarlanır.
 * Tarihler 'YYYY-MM-DD' metinleridir (yerel takvim günü). */
(function (root) {
  'use strict';
  const F = {};

  /* ---------- Para ---------- */
  // a*b/c, yarım-yukarı yuvarlama, BigInt ile (taşma ve kayan nokta yok)
  F.mulDiv = (a, b, c) => {
    const A = BigInt(a), B = BigInt(b), C = BigInt(c);
    let p = A * B, neg = (p < 0n) !== (C < 0n);
    p = p < 0n ? -p : p; const c2 = C < 0n ? -C : C;
    let q = p / c2; if ((p % c2) * 2n >= c2) q += 1n;
    return Number(neg ? -q : q);
  };
  // Ondalık metni ölçekli tam sayıya çevir: dec("12,5", 6) -> 12500000
  F.dec = (s, scale) => {
    if (s === null || s === undefined || s === '') return NaN;
    if (typeof s === 'number') s = String(s);
    s = String(s).trim().replace(/[₺%\s]/g, '').replace(/TL$/i, '');
    let neg = false;
    if (s[0] === '-') { neg = true; s = s.slice(1); } else if (s[0] === '+') s = s.slice(1);
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else {
      const dots = (s.match(/\./g) || []).length;
      if (dots > 1 || /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    }
    if (!/^\d+(\.\d+)?$/.test(s) && !/^\.\d+$/.test(s)) return NaN;
    let [i, d = ''] = s.split('.');
    i = i || '0';
    const extra = d.slice(scale); d = (d + '0'.repeat(scale)).slice(0, scale);
    let v = BigInt(i) * 10n ** BigInt(scale) + BigInt(d || '0');
    if (extra && extra[0] >= '5') v += 1n;
    v = Number(v);
    return neg ? -v : v;
  };
  F.parse = s => F.dec(s, 2); // TL metni -> kuruş
  F.SCALE = 1000000; // oran/fiyat ölçeği (6 hane)

  const group = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  F.SYM = { TRY: '₺', USD: '$', EUR: '€', GBP: '£', XAU: 'gr' };
  F.fmt = (k, cur = 'TRY', opt = {}) => {
    if (k === null || k === undefined || Number.isNaN(k)) return '—';
    const neg = k < 0, a = Math.abs(k);
    let s = group(Math.floor(a / 100)) + (opt.noDec ? '' : ',' + String(a % 100).padStart(2, '0'));
    s = (neg ? '-' : opt.sign && k > 0 ? '+' : '') + s;
    const sym = F.SYM[cur] || cur;
    return cur === 'TRY' ? s + ' ₺' : cur === 'XAU' ? s + ' gr' : s + ' ' + sym;
  };
  F.fmtNum = (k) => group(Math.floor(Math.abs(k) / 100)) + ',' + String(Math.abs(k) % 100).padStart(2, '0');
  // ölçekli değeri metne: fmtDec(12500000, 6) -> "12,5"
  F.fmtDec = (v, scale = 6) => {
    if (v === null || v === undefined || Number.isNaN(v)) return '';
    const neg = v < 0, a = Math.abs(v), p = 10 ** scale;
    const i = Math.floor(a / p); let d = String(a % p).padStart(scale, '0').replace(/0+$/, '');
    return (neg ? '-' : '') + group(i) + (d ? ',' + d : '');
  };
  // yüzde: pct(25, 100) -> 25.0 (gösterim amaçlı, 1 ondalık)
  F.pct = (a, b) => (b ? F.mulDiv(a, 1000, b) / 10 : 0);
  F.fmtPct = (p) => (Number.isFinite(p) ? (p < 0 ? '−%' : '%') + (Math.round(Math.abs(p) * 10) / 10).toLocaleString('tr-TR') : '—');

  /* ---------- Tarih ---------- */
  const p2 = n => String(n).padStart(2, '0');
  F.iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  F.today = () => F.iso(new Date());
  const toUTC = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const fromUTC = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
  F.addDays = (s, n) => fromUTC(toUTC(s) + n * 86400000);
  F.diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000); // b - a
  F.dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12
  F.addMonths = (s, n, anchor) => {
    let [y, m, d] = s.split('-').map(Number);
    m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    return y + '-' + p2(m) + '-' + p2(Math.min(anchor || d, F.dim(y, m)));
  };
  F.fmtDate = s => (s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : '');
  F.parseDate = s => { // GG.AA.YYYY veya YYYY-MM-DD
    s = String(s || '').trim();
    let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (m) return m[3] + '-' + p2(m[2]) + '-' + p2(m[1]);
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? s : '';
  };
  F.ym = s => s.slice(0, 7);
  F.ymAdd = (ym, n) => F.addMonths(ym + '-01', n).slice(0, 7);
  F.ymEnd = ym => ym + '-' + p2(F.dim(+ym.slice(0, 4), +ym.slice(5, 7)));
  F.MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  F.ymLabel = (ym, short) => { const n = F.MONTHS[+ym.slice(5, 7) - 1]; return (short ? n.slice(0, 3) : n) + ' ' + ym.slice(0, 4); };
  F.weekStart = s => { const dow = (new Date(toUTC(s)).getUTCDay() + 6) % 7; return F.addDays(s, -dow); };

  F.FREQ = { gunluk: 'Günlük', haftalik: 'Haftalık', aylik: 'Aylık', '3aylik': '3 aylık', '6aylik': '6 aylık', yillik: 'Yıllık', ozel: 'Özel aralık' };
  F.freqName = (freq, every) => freq === 'ozel' ? (every || 30) + ' günde bir' : (F.FREQ[freq] || 'Tek seferlik');
  F.next = (s, freq, anchor, every) => {
    switch (freq) {
      case 'ozel': return F.addDays(s, Math.max(1, every || 30));
      case 'gunluk': return F.addDays(s, 1);
      case 'haftalik': return F.addDays(s, 7);
      case 'aylik': return F.addMonths(s, 1, anchor);
      case '3aylik': return F.addMonths(s, 3, anchor);
      case '6aylik': return F.addMonths(s, 6, anchor);
      case 'yillik': return F.addMonths(s, 12, anchor);
      default: return null;
    }
  };

  /* ---------- Kategoriler ---------- */
  F.EXP = [
    ['ev', 'Ev ve yaşam', 1, ['Kira', 'Elektrik', 'Su', 'Doğalgaz', 'İnternet', 'Telefon', 'Aidat', 'Ev eşyaları', 'Mobilya', 'Tamirat', 'Temizlik', 'Diğer ev giderleri']],
    ['arac', 'Araç ve ulaşım', 1, ['Akaryakıt', 'Araç bakımı', 'Servis', 'Yedek parça', 'Sigorta', 'Kasko', 'MTV', 'Muayene', 'Lastik', 'Otopark', 'Otoyol ve köprü', 'Araç yıkama', 'Toplu taşıma', 'Diğer araç giderleri']],
    ['market', 'Market ve gıda', 1, ['Market', 'Manav', 'Kasap', 'Fırın', 'Restoran', 'Kahve', 'Paket servis']],
    ['aile', 'Aile ve çocuk', 1, ['Çocuk ihtiyaçları', 'Oyuncak', 'Giyim', 'Eğitim', 'Sağlık', 'Aile alışverişleri', 'Eş için harcamalar', 'Aile etkinlikleri']],
    ['giyim', 'Giyim ve kişisel bakım', 0, ['Kıyafet', 'Ayakkabı', 'Saat ve aksesuar', 'Berber', 'Kozmetik', 'Kişisel bakım']],
    ['saglik', 'Sağlık ve spor', 1, ['İlaç', 'Hastane', 'Muayene', 'Spor salonu', 'Spor ekipmanları', 'Takviyeler', 'Diğer sağlık giderleri']],
    ['egitim', 'Eğitim ve gelişim', 0, ['Dil eğitimi', 'Kitap', 'Dergi', 'Kurs', 'Sertifika', 'Eğitim materyalleri']],
    ['eglence', 'Eğlence ve sosyal yaşam', 0, ['Sinema', 'Oyun', 'Dijital abonelikler', 'Tatil', 'Otel', 'Seyahat', 'Restoran', 'Sosyal aktiviteler']],
    ['finans', 'Finansal giderler', 1, ['Kredi faizi', 'Kredi kartı faizi', 'Banka komisyonu', 'Havale ve EFT', 'Sigorta', 'Vergi', 'Diğer finansal giderler']],
    ['teknoloji', 'Teknoloji', 0, ['Elektronik', 'Telefon ve aksesuar', 'Bilgisayar', 'Yazılım ve uygulama']],
    ['diger', 'Diğer', 0, ['Hediyeler', 'Bağış', 'Beklenmedik giderler', 'Diğer']],
  ].map(([id, name, ess, subs]) => ({ id, type: 'gider', name, ess: !!ess, subs, sys: 1 }));
  F.INC = [
    ['maas', 'Maaş'], ['ekodeme', 'Ek ödeme'], ['gorev', 'Görev tazminatı'], ['mesai', 'Fazla mesai'], ['kira', 'Kira geliri'],
    ['ekis', 'Ek iş gelirleri'], ['faiz', 'Faiz ve temettü'], ['yatgetiri', 'Yatırım getirileri'], ['iade', 'İade ve geri ödemeler'], ['digergelir', 'Diğer gelirler'],
  ].map(([id, name]) => ({ id, type: 'gelir', name, subs: [], sys: 1 }));
  // Ödeme kategorisi -> gider kategorisi/alt kategorisi
  F.PAYCAT = {
    'Kira': ['ev', 'Kira'], 'Elektrik': ['ev', 'Elektrik'], 'Su': ['ev', 'Su'], 'Doğalgaz': ['ev', 'Doğalgaz'], 'İnternet': ['ev', 'İnternet'],
    'Telefon': ['ev', 'Telefon'], 'Aidat': ['ev', 'Aidat'], 'Kredi taksiti': [null, null], 'Kredi kartı son ödeme': [null, null], 'Kasko': ['arac', 'Kasko'],
    'Araç sigortası': ['arac', 'Sigorta'], 'MTV': ['arac', 'MTV'], 'Muayene': ['arac', 'Muayene'], 'Abonelikler': ['eglence', 'Dijital abonelikler'],
    'Eğitim ödemeleri': ['egitim', 'Kurs'], 'Diğer': ['diger', 'Diğer'],
  };
  F.cats = (state, type) => {
    const set = state.set || {}, hidden = set.hiddenCats || [], subx = set.subExtra || {}, subh = set.subHidden || {};
    const base = (type === 'gelir' ? F.INC : F.EXP).filter(c => !hidden.includes(c.id))
      .map(c => ({ ...c, subs: c.subs.filter(s => !(subh[c.id] || []).includes(s)).concat(subx[c.id] || []) }));
    const own = (state.cat || []).filter(c => !c.del && c.type === type)
      .map(c => ({ ...c, subs: (c.subs || []).concat(subx[c.id] || []).filter(s => !(subh[c.id] || []).includes(s)) }));
    return base.concat(own);
  };
  F.catName = (state, id) => {
    const c = F.EXP.concat(F.INC, state.cat || []).find(c => c.id === id);
    return c ? c.name : (id || 'Kategorisiz');
  };
  F.catEss = (state, id) => {
    const ov = (state.set && state.set.essOverride) || {};
    if (id in ov) return !!ov[id];
    const c = F.EXP.concat(state.cat || []).find(c => c.id === id); return c ? !!c.ess : false;
  };

  /* ---------- Hesaplar ve defter ---------- */
  F.ACCT = { vadesiz: 'Banka hesabı (vadesiz)', birikim: 'Birikim hesabı', vadeli: 'Vadeli mevduat', doviz: 'Döviz', altin: 'Altın', yatirim: 'Yatırım hesabı', nakit: 'Nakit / cüzdan', kk: 'Kredi kartı', diger: 'Diğer' };
  F.live = arr => (arr || []).filter(x => !x.del);

  // Bir işlemin hesaplara etkisi: [[hesapId, kuruş(hesap para biriminde)]]
  F.effects = t => {
    switch (t.kind) {
      case 'gelir': return [[t.acc, t.amt]];
      case 'gider': return [[t.acc, -t.amt]];
      case 'transfer': return [[t.acc, -t.amt], [t.to, t.amt2 ?? t.amt]];
      case 'duzeltme': return [[t.acc, t.amt]]; // işaretli
      case 'borc_al': return t.acc ? [[t.acc, t.amt]] : [];
      case 'borc_odeme': return [[t.acc, -t.amt]];
      case 'yatirim_al': return t.acc ? [[t.acc, -t.amt]] : [];
      case 'yatirim_sat': return t.acc ? [[t.acc, t.amt]] : [];
      case 'alacak_ver': return t.acc ? [[t.acc, -t.amt]] : [];
      case 'alacak_tahsil': return [[t.acc, t.amt]];
      default: return [];
    }
  };
  // Gerçekleşmiş gider tutarı (tüketim). Transfer, kart ödemesi, ana para ve yatırım gider değildir.
  F.expOf = t => t.kind === 'gider' ? (t.tl ?? t.amt) : t.kind === 'borc_odeme' ? (t.interest || 0) + (t.tax || 0) : 0;
  F.incOf = t => t.kind === 'gelir' ? (t.tl ?? t.amt) : 0;
  F.expCat = t => t.kind === 'borc_odeme' ? ['finans', t.card ? 'Kredi kartı faizi' : 'Kredi faizi'] : [t.cat, t.sub];

  F.balances = (state, upto) => {
    const b = {};
    for (const a of F.live(state.acc)) b[a.id] = (!upto || !a.opened || a.opened <= upto) ? (a.open || 0) : 0;
    for (const t of F.live(state.tx)) {
      if (upto && t.date > upto) continue;
      for (const [id, d] of F.effects(t)) if (id in b) b[id] += d;
    }
    return b;
  };
  // Kur: settings.rates[CUR] = ölçekli (1e6) TL karşılığı
  F.toTRY = (k, cur, rates) => {
    if (!cur || cur === 'TRY') return k;
    const r = rates && rates[cur];
    return r ? F.mulDiv(k, r, F.SCALE) : null;
  };

  F.debtRemaining = (state, d, upto) => {
    if (upto && d.start && d.start > upto) return 0;
    let r = d.amount || 0;
    for (const t of F.live(state.tx)) {
      if (t.debtId !== d.id || (upto && t.date > upto)) continue;
      if (t.kind === 'borc_odeme') r -= t.principal || 0;
      if (t.kind === 'alacak_tahsil') r -= t.amt;
    }
    return Math.max(0, r);
  };
  F.debtPaidCount = (state, d) => (d.paidBefore || 0) + F.live(state.tx).filter(t => t.kind === 'borc_odeme' && t.debtId === d.id && !t.extra).length;

  // Taksiti faiz/vergi/ana para olarak ayır. rate: aylık faiz % (1e6 ölçekli), tax: faiz üzerinden vergi % (KKDF+BSMV)
  F.split = (remaining, rate, taxPct, installment) => {
    const interest = rate ? F.mulDiv(remaining, rate, 100 * F.SCALE) : 0;
    const tax = taxPct ? F.mulDiv(interest, taxPct, 100 * F.SCALE) : 0;
    let principal = installment - interest - tax;
    if (principal > remaining) principal = remaining;
    if (principal < 0) principal = 0;
    return { interest, tax, principal, total: principal + interest + tax };
  };

  F.summary = (state, upto) => {
    const rates = (state.set || {}).rates || {};
    const bal = F.balances(state, upto);
    let assets = 0, cards = 0, liquid = 0, missing = [];
    const per = [];
    for (const a of F.live(state.acc)) {
      if (a.archived && !bal[a.id]) continue;
      const v = F.toTRY(bal[a.id], a.cur, rates);
      if (v === null) { missing.push(a.cur); continue; }
      per.push({ a, bal: bal[a.id], tl: v });
      if (a.type === 'kk') { if (v < 0) cards += -v; else assets += v; }
      else { assets += v; if (['vadesiz', 'nakit', 'doviz'].includes(a.type) && !a.notLiquid) liquid += v; }
    }
    let loans = 0, recv = 0;
    for (const d of F.live(state.debt)) { if (d.dir === 'alacak') recv += F.debtRemaining(state, d, upto); else loans += F.debtRemaining(state, d, upto); }
    const inv = F.portfolio ? F.portfolio(state, upto).value : 0;
    assets += inv + recv;
    const liabilities = cards + loans;
    return { assets, liabilities, net: assets - liabilities, cards, loans, recv, liquid, inv, per, total: per.reduce((a, x) => a + x.tl, 0), missing: [...new Set(missing)] };
  };

  /* ---------- Akışlar ---------- */
  F.flows = (state, from, to, filter) => {
    let inc = 0, exp = 0; const byCat = {}, incCat = {}, fixed = { f: 0, v: 0 }, ess = { e: 0, d: 0 };
    for (const t of F.live(state.tx)) {
      if (t.date < from || t.date > to) continue;
      if (filter && !filter(t)) continue;
      const i = F.incOf(t), e = F.expOf(t);
      if (i) { inc += i; incCat[t.cat] = (incCat[t.cat] || 0) + i; }
      if (e) {
        exp += e; const [c, s] = F.expCat(t);
        const o = byCat[c] || (byCat[c] = { total: 0, subs: {} });
        o.total += e; o.subs[s || '—'] = (o.subs[s || '—'] || 0) + e;
        if (t.rule || t.payId || t.kind === 'borc_odeme') fixed.f += e; else fixed.v += e;
        if (F.catEss(state, c)) ess.e += e; else ess.d += e;
      }
    }
    return { inc, exp, net: inc - exp, rate: F.pct(inc - exp, inc), byCat, incCat, fixed, ess };
  };
  F.monthly = (state, n, endYm, filter) => {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const ym = F.ymAdd(endYm, -i);
      out.push({ ym, ...F.flows(state, ym + '-01', F.ymEnd(ym), filter) });
    }
    return out;
  };
  // Günlük/haftalık/aylık/yıllık kovalar
  F.buckets = (state, gran, from, to) => {
    const key = d => gran === 'gun' ? d : gran === 'hafta' ? F.weekStart(d) : gran === 'ay' ? F.ym(d) : d.slice(0, 4);
    const map = {};
    let d = from, g = 0; while (d <= to && g++ < 4000) { const k = key(d); map[k] = map[k] || { k, inc: 0, exp: 0 }; d = F.addDays(d, 1); }
    for (const t of F.live(state.tx)) {
      if (t.date < from || t.date > to) continue;
      const k = key(t.date); if (!map[k]) continue;
      map[k].inc += F.incOf(t); map[k].exp += F.expOf(t);
    }
    return Object.values(map).sort((a, b) => a.k < b.k ? -1 : 1);
  };

  /* ---------- Tekrarlayan kayıtlar ---------- */
  // Vadesi gelmiş tekrarlayan kayıtları üretir. Kimlikler belirlenimci: r_<kural>_<tarih>
  F.dueRecurring = (state, today) => {
    const have = new Set((state.tx || []).map(t => t.id));
    const newTx = [], upd = [];
    for (const r of F.live(state.rule)) {
      if (!r.active || !r.next) continue;
      let next = r.next, guard = 0, changed = false;
      while (next <= today && (!r.end || next <= r.end) && guard++ < 400) {
        const id = 'r_' + r.id + '_' + next;
        if (!have.has(id)) {
          newTx.push({ id, kind: r.kind, amt: r.amt, acc: r.acc, cat: r.cat, sub: r.sub || '', date: next, desc: r.name, rule: r.id, method: r.method || '' });
          have.add(id);
        }
        next = F.next(next, r.freq, r.day, r.every); changed = true;
      }
      if (changed) upd.push({ ...r, next });
    }
    return { newTx, upd };
  };

  /* ---------- Ödemeler ---------- */
  F.occurrences = (state, from, to) => {
    const out = [];
    for (const p of F.live(state.pay)) {
      if (!p.active || !p.due) continue;
      let d = p.due, g = 0;
      while (d && d <= to && g++ < 500) {
        if (d >= from) out.push({ pay: p, date: d, amt: p.amt });
        if (!p.freq || p.freq === 'tek') break;
        d = F.next(d, p.freq, p.day, p.every);
      }
    }
    return out.sort((a, b) => a.date < b.date ? -1 : 1);
  };
  F.DEF_REMIND = [7, 3, 1, 0];
  F.reminders = (state, today) => {
    const out = [];
    for (const p of F.live(state.pay)) {
      if (!p.active || !p.due) continue;
      const days = F.diffDays(today, p.due), rem = p.remind && p.remind.length ? p.remind : F.DEF_REMIND;
      if (days < 0) out.push({ pay: p, days, level: 'gecikmis', text: Math.abs(days) + ' gün gecikti' });
      else if (days === 0 && rem.includes(0)) out.push({ pay: p, days, level: 'bugun', text: 'Bugün son gün' });
      else if (days > 0 && days <= Math.max(...rem)) out.push({ pay: p, days, level: rem.includes(days) ? 'hatirlat' : 'yaklasan', text: days + ' gün kaldı' });
    }
    return out.sort((a, b) => a.days - b.days);
  };

  /* ---------- Kredi kartı ---------- */
  F.cutBefore = (today, day) => { // bugün veya önceki en son kesim tarihi
    const [y, m] = today.split('-').map(Number);
    const thisCut = y + '-' + p2(m) + '-' + p2(Math.min(day, F.dim(y, m)));
    return thisCut <= today ? thisCut : F.addMonths(y + '-' + p2(m) + '-01', -1, day);
  };
  F.cutOnOrAfter = (date, day) => {
    const [y, m] = date.split('-').map(Number);
    const c = y + '-' + p2(m) + '-' + p2(Math.min(day, F.dim(y, m)));
    return c >= date ? c : F.addMonths(y + '-' + p2(m) + '-01', 1, day);
  };
  // Taksitli kart harcamaları: her taksit, alışverişten sonraki ilk ekstreden başlayarak aylık yansır
  F.cardInst = (state, a, today) => {
    const items = [], fut = {};
    if (!a.cutDay) return { items, unbilled: () => 0, future: [], left: 0 };
    for (const t of F.live(state.tx)) {
      if (t.kind !== 'gider' || t.acc !== a.id || !(t.inst > 1) || t.date > today) continue;
      const n = Math.min(60, t.inst | 0), per = Math.floor(t.amt / n), first = F.cutOnOrAfter(t.date, a.cutDay);
      const parts = [];
      for (let k = 0; k < n; k++) parts.push({ cut: F.addMonths(first.slice(0, 8) + '01', k, a.cutDay), amt: k === 0 ? t.amt - per * (n - 1) : per });
      items.push({ t, n, parts });
    }
    const unbilled = cut => items.reduce((s, it) => s + (it.stmt ? 0 : it.parts.filter(p => p.cut > cut).reduce((x, p) => x + p.amt, 0)), 0);
    const last = F.cutBefore(today, a.cutDay);
    // Ekstreden okunan taksit satırları (örn. 3/6): her grubun en son taksitinden sonra kalanlar gelecek ekstrelere yansır
    const grp = {};
    for (const t of F.live(state.tx)) {
      if (t.acc !== a.id || !t.instInfo || t.date > today || t.instInfo.n >= t.instInfo.of) continue;
      const k = String(t.desc || '').toLocaleLowerCase('tr-TR').replace(/\d+\s*\/\s*\d+|taksit|tks|[^a-zçğıöşü ]/g, ' ').replace(/\s+/g, ' ').trim() + '|' + t.instInfo.of + '|' + t.amt;
      if (!grp[k] || grp[k].instInfo.n < t.instInfo.n || (grp[k].instInfo.n === t.instInfo.n && grp[k].date < t.date)) grp[k] = t;
    }
    for (const t of Object.values(grp)) {
      const c0 = t.cut || F.cutOnOrAfter(t.date, a.cutDay), parts = [];
      for (let k = 1; k <= t.instInfo.of - t.instInfo.n; k++) parts.push({ cut: F.addMonths(c0.slice(0, 8) + '01', k, a.cutDay), amt: t.amt });
      items.push({ t, n: t.instInfo.of, parts, stmt: 1, billedFixed: t.instInfo.n });
    }
    for (const it of items) for (const p of it.parts) if (p.cut > last) fut[p.cut] = (fut[p.cut] || 0) + p.amt;
    const future = Object.keys(fut).sort().map(c => ({ cut: c, amt: fut[c] }));
    for (const it of items) { it.billed = it.stmt ? it.billedFixed + it.parts.filter(p => p.cut <= last).length : it.parts.filter(p => p.cut <= last).length; it.left = it.parts.filter(p => p.cut > last).reduce((x, p) => x + p.amt, 0); }
    return { items, unbilled, future, left: future.reduce((s, x) => s + x.amt, 0) };
  };
  F.card = (state, a, today) => {
    const bal = F.balances(state, today)[a.id] || 0;
    const total = Math.max(0, -bal);
    const cut = a.cutDay ? F.cutBefore(today, a.cutDay) : null;
    let stmt = 0, paidSince = 0, spendSince = 0, due = null;
    if (cut) {
      stmt = Math.max(0, -(F.balances(state, cut)[a.id] || 0) - F.cardInst(state, a, today).unbilled(cut));
      for (const t of F.live(state.tx)) {
        if (t.date <= cut || t.date > today) continue;
        if (t.kind === 'transfer' && t.to === a.id) paidSince += t.amt2 ?? t.amt;
        if (t.kind === 'borc_odeme' && t.cardId === a.id) paidSince += t.principal || 0;
        if (t.kind === 'gider' && t.acc === a.id) spendSince += t.amt;
      }
      const dd = a.dueDay || a.cutDay;
      due = dd > a.cutDay ? F.addMonths(cut, 0, dd) : F.addMonths(cut, 1, dd);
    }
    const stmtLeft = Math.max(0, stmt - paidSince);
    const minRate = a.minRate ?? F.dec(a.limit > 5000000 ? '40' : '20', 6);
    const min = Math.min(stmt, F.mulDiv(stmt, minRate, 100 * F.SCALE));
    const ins = F.cardInst(state, a, today);
    return { total, limit: a.limit || 0, avail: (a.limit || 0) - total, cut, due, stmt, instLeft: ins.left, instFuture: ins.future, instItems: ins.items, stmtLeft, spendSince, paidSince, min, minLeft: Math.max(0, min - paidSince) };
  };

  /* ---------- Bütçe ve uyarılar ---------- */
  F.budget = (state, ym) => {
    const fl = F.flows(state, ym + '-01', F.ymEnd(ym));
    const warn = (state.set && state.set.budWarn) || 80;
    return F.live(state.bud).filter(b => b.limit > 0).map(b => {
      const spent = b.sub ? ((fl.byCat[b.cat] || { subs: {} }).subs[b.sub] || 0) : (fl.byCat[b.cat] || { total: 0 }).total;
      const pct = F.pct(spent, b.limit);
      return { b, spent, left: b.limit - spent, pct, status: pct > 100 ? 'asildi' : pct >= warn ? 'yakin' : 'iyi' };
    });
  };

  /* ---------- Bütçe dönemi, devreden ve eşikler ---------- */
  F.budPeriod = (state, ym) => {
    const d = Math.min(28, Math.max(1, +((state.set || {}).budDay || 1)));
    if (d === 1) return [ym + '-01', F.ymEnd(ym)];
    return [ym + '-' + p2(d), F.addDays(F.ymAdd(ym, 1) + '-' + p2(d), -1)];
  };
  F.budStatus = p => p > 100 ? 'asildi' : p >= 90 ? 'yakin' : p >= 70 ? 'dikkat' : 'iyi';
  F.budSpent = (state, b, from, to) => {
    const fl = F.flows(state, from, to);
    if (b.total) return fl.exp;
    return b.sub ? ((fl.byCat[b.cat] || { subs: {} }).subs[b.sub] || 0) : (fl.byCat[b.cat] || { total: 0 }).total;
  };
  // Devreden: bütçenin başladığı aydan bu yana önceki ayların kalanı (artı veya eksi) eklenir
  F.budget2 = (state, ym) => {
    const set = state.set || {};
    const list = F.live(state.bud).filter(b => b.limit > 0);
    const tot = set.budTotal ? [{ id: '_toplam', total: 1, limit: set.budTotal, roll: !!set.budTotalRoll, from: set.budTotalFrom }] : [];
    return tot.concat(list).map(b => {
      let carry = 0;
      if (b.roll) {
        let m = b.from || ym, g = 0;
        while (m < ym && g++ < 24) { const [f, t] = F.budPeriod(state, m); carry += b.limit - F.budSpent(state, b, f, t); m = F.ymAdd(m, 1); }
      }
      const [from, to] = F.budPeriod(state, ym), spent = F.budSpent(state, b, from, to), avail = b.limit + carry;
      const pct = avail > 0 ? F.pct(spent, avail) : (spent ? 999 : 0);
      return { b, spent, carry, avail, left: avail - spent, pct, status: F.budStatus(pct), from, to };
    });
  };
  F.anomalies = (state, ym) => {
    const cur = F.flows(state, ym + '-01', F.ymEnd(ym)).byCat, prev = F.monthly(state, 3, F.ymAdd(ym, -1));
    const out = [];
    for (const c in cur) {
      const vals = prev.map(m => (m.byCat[c] || { total: 0 }).total).filter(v => v > 0);
      if (vals.length < 2) continue;
      const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
      if (cur[c].total > F.mulDiv(avg, 13, 10) && cur[c].total - avg >= 50000) out.push({ cat: c, spent: cur[c].total, avg, pct: F.pct(cur[c].total - avg, avg) });
    }
    return out.sort((a, b) => b.pct - a.pct);
  };
  F.findDuplicate = (state, t, list) => (list || F.live(state.tx)).find(x => x.id !== t.id && x.kind === t.kind && x.amt === t.amt && x.date === t.date && x.acc === t.acc && (x.to || '') === (t.to || '') && (x.cat || '') === (t.cat || '') && (!t.time || !x.time || x.time === t.time));
  const norm = s => String(s || '').toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  F.suggestCat = (state, desc, kind) => {
    const n = norm(desc); if (n.length < 2) return null;
    const txs = F.live(state.tx).filter(t => t.kind === kind && t.desc).sort((a, b) => a.date < b.date ? 1 : -1);
    let hit = txs.find(t => norm(t.desc) === n) || txs.find(t => norm(t.desc).startsWith(n) || n.startsWith(norm(t.desc).split(' ')[0]));
    return hit ? { cat: hit.cat, sub: hit.sub || '' } : null;
  };

  /* ---------- Nakit akışı tahmini ---------- */
  F.avgVariableDaily = (state, today, days = 90) => {
    const from = F.addDays(today, -days); let s = 0;
    for (const t of F.live(state.tx)) {
      if (t.date <= from || t.date > today || t.kind !== 'gider' || t.rule || t.payId) continue;
      s += t.tl ?? t.amt;
    }
    const first = F.live(state.tx).reduce((m, t) => t.date < m ? t.date : m, today);
    const span = Math.max(1, Math.min(days, F.diffDays(first, today) + 1));
    return Math.round(s / span);
  };
  F.forecast = (state, today, days, extra = []) => {
    const end = F.addDays(today, days), s = F.summary(state, today);
    const ev = [];
    // tekrarlayan kurallar (maaş vb.)
    for (const r of F.live(state.rule)) {
      if (!r.active || !r.next) continue;
      let d = r.next, g = 0;
      while (d && d <= end && (!r.end || d <= r.end) && g++ < 500) {
        if (d > today) ev.push({ date: d, name: r.name, amt: r.kind === 'gelir' ? r.amt : -r.amt, src: 'Düzenli ' + (r.kind === 'gelir' ? 'gelir' : 'gider') });
        d = F.next(d, r.freq, r.day, r.every);
      }
    }
    for (const o of F.occurrences(state, F.addDays(today, -400), end)) {
      const overdue = o.date < today;
      ev.push({ date: overdue ? today : o.date, name: o.pay.name + (overdue ? ' (gecikmiş)' : ''), amt: -o.amt, src: 'Ödeme' });
    }
    for (const e of extra) if (e.date <= end) ev.push({ ...e, date: e.date < today ? today : e.date });
    ev.sort((a, b) => a.date < b.date ? -1 : 1);
    const cin = ev.filter(e => e.amt > 0).reduce((a, e) => a + e.amt, 0), cout = ev.filter(e => e.amt < 0).reduce((a, e) => a - e.amt, 0);
    const daily = F.avgVariableDaily(state, today), est = daily * days;
    return { start: s.liquid, cin, cout, est, daily, endCert: s.liquid + cin - cout, endEst: s.liquid + cin - cout - est, events: ev, end };
  };

  /* ---------- Hedefler ---------- */
  F.goalSaved = g => (g.start || 0) + (g.hist || []).reduce((a, h) => a + h.amt, 0);
  F.goalEta = (g, today) => {
    const saved = F.goalSaved(g), left = g.target - saved;
    if (left <= 0) return { saved, left: 0, pct: 100, months: 0, eta: today, rate: 0 };
    const from = F.addMonths(today, -6), recent = (g.hist || []).filter(h => h.date > from);
    let rate = 0;
    if (recent.length) {
      const first = recent.reduce((m, h) => h.date < m ? h.date : m, today);
      const months = Math.max(1, Math.ceil(F.diffDays(first, today) / 30.44));
      rate = Math.round(recent.reduce((a, h) => a + h.amt, 0) / months);
    } else rate = g.monthly || 0;
    const months = rate > 0 ? Math.ceil(left / rate) : null;
    const need = g.date ? Math.ceil(left / Math.max(1, Math.ceil(F.diffDays(today, g.date) / 30.44))) : null;
    return { saved, left, pct: F.pct(saved, g.target), rate, months, eta: months !== null ? F.addMonths(today, months) : null, need };
  };
  F.emergency = (state, today, months = 6) => {
    const end = F.ym(today), m = F.monthly(state, 6, F.ymAdd(end, -1)).filter(x => x.exp > 0);
    if (!m.length) return { monthly: 0, target: 0 };
    const avg = Math.round(m.reduce((a, x) => a + x.ess.e, 0) / m.length);
    return { monthly: avg, target: avg * months, n: m.length };
  };

  /* ---------- Seri ---------- */
  F.netSeries = (state, n, today) => {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const ym = F.ymAdd(F.ym(today), -i), d = i === 0 ? today : F.ymEnd(ym);
      const s = F.summary(state, d);
      out.push({ ym, assets: s.assets, liabilities: s.liabilities, net: s.net, liquid: s.liquid });
    }
    return out;
  };
  F.accSeries = (state, accId, n, today) => {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const ym = F.ymAdd(F.ym(today), -i), d = i === 0 ? today : F.ymEnd(ym);
      out.push({ ym, bal: F.balances(state, d)[accId] || 0 });
    }
    return out;
  };


  /* ---------- Vergi (Aşama 3) ---------- */
  // Yıllara göre ücret gelirleri tarifesi. br: [[dilim üst sınırı (kuruş) | null, oran %]]
  // Kaynak: Gelir Vergisi Kanunu md. 103 (ücret tarifesi), Resmî Gazete; PwC Türkiye vergi portalı.
  F.TAX_DEFAULT = {
    2024: { br: [[11000000, 15], [23000000, 20], [87000000, 27], [300000000, 35], [null, 40]], aub: 2000250, sgk: 15, dv: 7590, src: 'GVK md.103, 2024 ücret tarifesi' },
    2025: { br: [[15800000, 15], [33000000, 20], [120000000, 27], [430000000, 35], [null, 40]], aub: 2600550, sgk: 15, dv: 7590, src: 'GVK md.103, 2025 ücret tarifesi' },
    2026: { br: [[19000000, 15], [40000000, 20], [150000000, 27], [530000000, 35], [null, 40]], aub: 3303000, sgk: 15, dv: 7590, src: 'Resmî Gazete 31.12.2025 (339 Seri No. GV Genel Tebliği), 2026 ücret tarifesi' },
  };
  // dv: damga vergisi oranı, milyonda (binde 7,59 = 7590 / 1e6)
  F.taxCfg = (state, year) => {
    const own = ((state.set || {}).tax || {})[year];
    if (own) return { ...own, own: true };
    const d = F.TAX_DEFAULT[year];
    return d ? { ...d, own: false } : null;
  };
  // Kümülatif matraha göre toplam vergi
  F.taxOn = (base, br) => {
    let tax = 0, low = 0;
    for (const [up, rate] of br) {
      if (base <= low) break;
      const top = up === null ? base : Math.min(base, up);
      tax += F.mulDiv(top - low, rate, 100);
      if (up === null || base <= up) break;
      low = up;
    }
    return tax;
  };
  F.bracketOf = (base, br) => {
    let low = 0;
    for (let i = 0; i < br.length; i++) { const [up, rate] = br[i]; if (up === null || base < up) return { i, rate, low, up, left: up === null ? null : up - base }; low = up; }
    return null;
  };
  // Asgari ücret istisnası (ayın sırası m: 1-12): AÜ matrahının kümülatif vergisinin farkı
  F.minWageExempt = (cfg, m) => {
    if (!cfg || !cfg.aub) return { gv: 0, dv: 0 };
    const base = cfg.aub - F.mulDiv(cfg.aub, cfg.sgk || 15, 100);
    return { gv: F.taxOn(base * m, cfg.br) - F.taxOn(base * (m - 1), cfg.br), dv: F.mulDiv(cfg.aub, cfg.dv || 7590, 1000000) };
  };
  // Bordro analizi: bir yılın bordrolarını aya göre sıralar, kümülatif matrahı ve beklenen vergiyi hesaplar
  F.slipNum = (s, k) => (s.v && typeof s.v[k] === 'number') ? s.v[k] : null;
  F.taxYear = (state, year) => {
    const cfg = F.taxCfg(state, year);
    const slips = F.live(state.slip).filter(s => s.ym && s.ym.startsWith(year)).sort((a, b) => a.ym < b.ym ? -1 : a.ym > b.ym ? 1 : (a.id < b.id ? -1 : 1));
    let cum = 0; const rows = [];
    for (const s of slips) {
      const base = F.slipNum(s, 'gvMatrah');
      const m = +s.ym.slice(5, 7);
      const r = { s, m, base, cumBefore: cum, gv: F.slipNum(s, 'gelirVergisi'), dvSlip: F.slipNum(s, 'damgaVergisi') };
      if (base !== null && cfg) {
        const ex = s.extraSlip ? { gv: 0, dv: 0 } : F.minWageExempt(cfg, m);
        const gross = F.taxOn(cum + base, cfg.br) - F.taxOn(cum, cfg.br);
        r.calcGross = gross; r.exempt = ex.gv; r.calc = Math.max(0, gross - ex.gv);
        r.diff = r.gv !== null ? r.gv - r.calc : null;
        const slipCum = F.slipNum(s, 'kumMatrah');
        cum += base;
        r.cumAfter = slipCum !== null ? slipCum : cum;
        if (slipCum !== null) { r.cumDiff = slipCum - cum; cum = slipCum; }
        r.bracket = F.bracketOf(cum, cfg.br);
      }
      rows.push(r);
    }
    const withBase = rows.filter(r => r.base !== null);
    const avg = withBase.length ? Math.round(withBase.reduce((a, r) => a + r.base, 0) / withBase.length) : 0;
    const lastM = withBase.length ? withBase[withBase.length - 1].m : 0;
    let proj = null;
    if (cfg && withBase.length) {
      const b = F.bracketOf(cum, cfg.br);
      let mm = null;
      if (b && b.left !== null && avg > 0) { const n = Math.ceil(b.left / avg); if (lastM + n <= 12) mm = lastM + n; }
      const remain = 12 - lastM, endCum = cum + avg * remain;
      const paid = withBase.reduce((a, r) => a + (r.gv ?? r.calc ?? 0), 0);
      let restTax = 0; for (let i = 1; i <= remain; i++) { const m = lastM + i; restTax += Math.max(0, (F.taxOn(cum + avg * i, cfg.br) - F.taxOn(cum + avg * (i - 1), cfg.br)) - F.minWageExempt(cfg, m).gv); }
      proj = { bracket: b, nextMonth: mm, endCum, paid, restTax, yearTax: paid + restTax, avg };
    }
    return { cfg, rows, cum, proj };
  };

  /* ---------- Yatırım (Aşama 4) ---------- */
  // Miktar ve birim fiyat 1e6 ölçekli (fiyat TL cinsinden); değer = miktar × fiyat -> kuruş
  F.val = (qty, price) => F.mulDiv(qty, price, 10000000000);
  F.priceAt = (a, upto) => {
    if (!upto || !a.hist || !a.hist.length) return a.price || 0;
    let p = null; for (const h of a.hist) if (h.d <= upto) p = h.p;
    return p;
  };
  // BES sözleşmesi: alım-satım yerine dönemsel döküm değerleriyle izlenir
  F.besVest = (start, today) => { if (!start) return null; const y = F.diffDays(start, today) / 365.25; return y >= 10 ? 60 : y >= 6 ? 35 : y >= 3 ? 15 : 0; };
  F.besPos = (a, upto) => {
    let h = { d: a.valAt || '', val: a.val || 0, contrib: a.contrib || 0, stateC: a.stateC || 0 };
    if (upto && a.hist && a.hist.length) { h = null; for (const x of a.hist) if (x.d <= upto) h = x; if (!h) h = { val: 0, contrib: 0, stateC: 0 }; }
    const vest = a.vest ?? 0, stateV = Math.round((h.stateC || 0) * vest / 100);
    const value = (h.val || 0) + stateV, cost = h.contrib || 0;
    return { a, qty: value ? 1 : 0, cost, value, priced: true, price: null, realized: 0, unrealized: (h.val || 0) - cost, upct: F.pct((h.val || 0) - cost, cost), fees: 0, buys: cost, sells: 0, income: 0, first: a.start || null, bes: { ...h, vest, stateV } };
  };
  F.position = (state, a, upto) => {
    if (a.contract) return F.besPos(a, upto);
    let qty = 0, cost = 0, realized = 0, fees = 0, buys = 0, sells = 0, income = 0, first = null;
    const tx = F.live(state.tx).filter(t => t.assetId === a.id && (!upto || t.date <= upto)).sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : (x.ts || 0) - (y.ts || 0));
    for (const t of tx) {
      if (t.kind === 'yatirim_al') { qty += t.qty; cost += t.amt; fees += t.fee || 0; buys += t.amt; if (!first) first = t.date; }
      else if (t.kind === 'yatirim_sat') {
        const q = Math.min(t.qty, qty); const c = qty ? F.mulDiv(cost, q, qty) : 0;
        realized += t.amt - c; cost -= c; qty -= q; fees += t.fee || 0; sells += t.amt;
      } else if (t.kind === 'gelir') income += t.tl ?? t.amt;
    }
    let price = F.priceAt(a, upto);
    const priced = price !== null && price !== undefined;
    const value = priced ? F.val(qty, price) : cost; // fiyat yoksa maliyetten
    return { a, qty, cost, value, priced, price, realized, unrealized: value - cost, upct: F.pct(value - cost, cost), fees, buys, sells, income, first };
  };
  F.portfolio = (state, upto) => {
    const ps = F.live(state.asset).map(a => F.position(state, a, upto));
    const sum = k => ps.reduce((s, p) => s + p[k], 0);
    const value = sum('value'), cost = sum('cost');
    return { ps, value, cost, unrealized: value - cost, realized: sum('realized'), fees: sum('fees'), income: sum('income'), buys: sum('buys'), sells: sum('sells'), upct: F.pct(value - cost, cost) };
  };
  // Dönem getirisi (değer değişimi - net para girişi) / (başlangıç değeri + alımlar)
  F.invReturn = (state, from, to) => {
    const v0 = F.portfolio(state, F.addDays(from, -1)).value, v1 = F.portfolio(state, to).value;
    let buy = 0, sell = 0, inc = 0;
    for (const t of F.live(state.tx)) {
      if (t.date < from || t.date > to) continue;
      if (t.kind === 'yatirim_al') buy += t.amt; else if (t.kind === 'yatirim_sat') sell += t.amt; else if (t.kind === 'gelir' && t.assetId) inc += t.tl ?? t.amt;
    }
    const gain = v1 - v0 - buy + sell + inc;
    return { v0, v1, buy, sell, inc, gain, pct: F.pct(gain, v0 + buy) };
  };

  /* ---------- Finansal analiz (gerçek kayıtlardan) ---------- */
  // Tamamlanmış son n ay (içinde bulunulan ay hariç)
  F.doneMonths = (today, n) => { const out = []; for (let i = n; i >= 1; i--) out.push(F.ymAdd(F.ym(today), -i)); return out; };
  F.firstTx = state => F.live(state.tx).reduce((m, t) => (!m || t.date < m ? t.date : m), null);
  // Kategori eğilimi: son 3 tamamlanmış ay ile önceki 3 ay
  F.catTrends = (state, today, k = 3) => {
    const first = F.firstTx(state); if (!first) return [];
    const ms = F.doneMonths(today, 2 * k), a = ms.slice(0, k), b = ms.slice(k);
    if (F.ymEnd(a[0]) < first) return [];
    const tot = list => { const o = {}; for (const m of list) { const fl = F.flows(state, m + '-01', F.ymEnd(m)); for (const [c, v] of Object.entries(fl.byCat)) o[c] = (o[c] || 0) + v.total; } return o; };
    const A = tot(a), B = tot(b);
    return [...new Set([...Object.keys(A), ...Object.keys(B)])].map(c => {
      const prev = Math.round((A[c] || 0) / k), cur = Math.round((B[c] || 0) / k);
      return { cat: c, prev, cur, diff: cur - prev, pct: prev ? F.pct(cur - prev, prev) : null };
    }).sort((x, y) => y.diff - x.diff);
  };
  const normDesc = d => String(d || '').toLocaleLowerCase('tr-TR').replace(/[0-9*#.,:/\\-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  // Tekrarlayan harcamalar: aynı açıklama, en az 3 farklı ayda, tutarı birbirine yakın
  F.recurring = (state, today, months = 6) => {
    const from = F.ymAdd(F.ym(today), -months) + '-01', g = {};
    for (const t of F.live(state.tx)) {
      if (t.kind !== 'gider' || t.date < from || t.date > today) continue;
      const k = normDesc(t.desc); if (!k || k.length < 3) continue;
      (g[k] = g[k] || []).push(t);
    }
    const out = [];
    for (const [k, list] of Object.entries(g)) {
      const ms = new Set(list.map(t => t.date.slice(0, 7))); if (ms.size < 3) continue;
      const amts = list.map(t => t.tl ?? t.amt).sort((a, b) => a - b), med = amts[amts.length >> 1];
      if (amts.filter(a => Math.abs(a - med) <= med * 0.15).length < 3) continue;
      const last = list.reduce((m, t) => (t.date > m.date ? t : m));
      out.push({ key: k, name: last.desc, cat: last.cat, months: ms.size, avg: Math.round(amts.reduce((a, b) => a + b, 0) / amts.length), yearly: med * 12, last: last.date });
    }
    return out.sort((a, b) => b.avg - a.avg);
  };
  // Ortalama aylık gelir, gider ve tasarruf (tamamlanmış aylardan)
  F.averages = (state, today, n = 6) => {
    const first = F.firstTx(state); if (!first) return null;
    const ms = F.doneMonths(today, n).filter(m => F.ymEnd(m) >= first);
    if (!ms.length) return null;
    const fl = ms.map(m => ({ ym: m, ...F.flows(state, m + '-01', F.ymEnd(m)) }));
    const avg = k => Math.round(fl.reduce((a, x) => a + x[k], 0) / fl.length);
    const inc = avg('inc'), exp = avg('exp');
    return { n: fl.length, months: fl, inc, exp, net: inc - exp, rate: F.pct(inc - exp, inc) };
  };
  // Önümüzdeki aylar için basit tahmin: ortalama gelir ve gider sürerse
  F.outlook = (state, today, months = 3) => {
    const av = F.averages(state, today, 6); if (!av) return null;
    const s = F.summary(state, today), out = []; let bal = s.liquid;
    for (let i = 1; i <= months; i++) { bal += av.net; out.push({ ym: F.ymAdd(F.ym(today), i), inc: av.inc, exp: av.exp, net: av.net, bal }); }
    return { basis: av, start: s.liquid, months: out };
  };

  F.uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  if (typeof module !== 'undefined' && module.exports) module.exports = F; else root.F = F;
})(this);
