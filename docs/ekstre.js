/* Bütçem · belge ayrıştırıcı (tarayıcıda ve Node'da çalışır, ekran kodu içermez).
   Kredi kartı ekstresi, banka hesap hareketi ve tablo (CSV/Excel) satırlarını kayda dönüştürür.
   Belgede olmayan hiçbir bilgi üretilmez: okunamayan alan boş kalır ve "emin olunamadı" olarak işaretlenir. */
(function (root) {
  'use strict';
  const E = {};
  const p2 = n => String(n).padStart(2, '0');
  const TRMAP = { 'İ': 'I', 'I': 'I', 'ı': 'I', 'i': 'I', 'Ş': 'S', 'ş': 'S', 'Ğ': 'G', 'ğ': 'G', 'Ü': 'U', 'ü': 'U', 'Ö': 'O', 'ö': 'O', 'Ç': 'C', 'ç': 'C', 'Â': 'A', 'â': 'A', 'Î': 'I', 'î': 'I', 'Û': 'U', 'û': 'U' };
  // Uzunluğu koruyan sadeleştirme: büyük harf, Türkçe harfler ASCII
  E.norm = s => { let o = ''; for (const c of String(s || '')) o += TRMAP[c] || (c.length === 1 ? c.toUpperCase().slice(0, 1) : c); return o; };
  E.key = s => E.norm(s).replace(/[0-9*#.,:;/\\\-_'"()]+/g, ' ').replace(/\s+/g, ' ').trim();

  /* ---------- Maskeleme ---------- */
  E.mask = s => String(s || '')
    .replace(/\bTR\s?\d{2}(?:\s?[\dA-Z]{4}){4,5}\s?[\dA-Z]{0,4}\b/gi, m => { const c = m.replace(/\s/g, ''); return c.slice(0, 4) + ' **** **** ' + c.slice(-4); })
    .replace(/\b(\d{4})[ -]?(\d{2}|\*{2})[\d*]{2}[ -]?[\d*]{4}[ -]?(\d{4})\b/g, '**** **** **** $3')
    .replace(/\b\d{11}\b/g, '***********');

  /* ---------- Tarih ve tutar ---------- */
  const RD = /(?<![\d.])(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?![\d])/;
  E.date = s => {
    if (s instanceof Date && !isNaN(s)) return s.getFullYear() + '-' + p2(s.getMonth() + 1) + '-' + p2(s.getDate());
    if (typeof s === 'number' && s > 20000 && s < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + s * 864e5); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
    const str = String(s || '').trim();
    let m = str.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = str.match(RD); if (!m) return null;
    let [, d, mo, y] = m; d = +d; mo = +mo; y = +y; if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
    return y + '-' + p2(mo) + '-' + p2(d);
  };
  // Tutar: 1.234,56 · 1234,56 · -1.234,56 · 1.234,56- · 1.234,56 TL · (1.234,56) · 1234.56 (nokta ondalık)
  const RA = /(\(?)([-+−]?)\s?(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2})(?!\d)\s?(TL|TRY|₺)?\s?([-+]|\(-\)|\(\+\)|\bB\b|\bA\b)?(\)?)/g;
  E.amounts = s => {
    const out = []; let m; RA.lastIndex = 0;
    while ((m = RA.exec(s))) {
      const raw = m[3]; let n;
      if (/,\d{2}$/.test(raw)) n = +(raw.replace(/\./g, '').replace(',', '.')); else n = +raw.replace(/,/g, '');
      const neg = m[2] === '-' || m[2] === '−' || m[5] === '-' || m[5] === '(-)' || (m[1] === '(' && m[6] === ')');
      const credit = m[2] === '+' || m[5] === '+' || m[5] === '(+)' || m[5] === 'A';
      out.push({ k: Math.round(n * 100), neg, credit, debit: m[5] === 'B', at: m.index, end: m.index + m[0].length });
    }
    return out;
  };
  E.num = v => {
    if (typeof v === 'number') return Number.isFinite(v) ? { k: Math.round(Math.abs(v) * 100), neg: v < 0 } : null;
    const s = String(v ?? '').trim(); if (!s) return null;
    const a = E.amounts(s); if (a.length) return a[0];
    if (/^[-+]?\d+(\.\d+)?$/.test(s)) { const n = +s; return { k: Math.round(Math.abs(n) * 100), neg: n < 0 }; }
    return null;
  };

  /* ---------- Banka tanıma ---------- */
  E.BANKS = [
    ['Garanti BBVA', /GARANTI|BONUS ?CARD|BONUS KART|MILES&SMILES/], ['Yapı Kredi', /YAPI ?KREDI|WORLD ?CARD|WORLDCARD|ADIOS/], ['İş Bankası', /IS ?BANK|TURKIYE IS BANKASI|MAXIMUM|MAXIMILES/],
    ['Akbank', /AKBANK|AXESS|WINGS/], ['Ziraat Bankası', /ZIRAAT|BANKKART/], ['Halkbank', /HALKBANK|HALK BANKASI|PARAF/], ['VakıfBank', /VAKIFBANK|VAKIFLAR BANKASI|VAKIF ?KART/],
    ['QNB', /QNB|FINANSBANK|CARDFINANS/], ['DenizBank', /DENIZBANK/], ['TEB', /\bTEB\b|TURK EKONOMI BANKASI/], ['ING', /\bING\b/], ['Enpara', /ENPARA/],
    ['Kuveyt Türk', /KUVEYT ?TURK/], ['Albaraka', /ALBARAKA/], ['Türkiye Finans', /TURKIYE FINANS|HAPPY ?CARD/], ['HSBC', /HSBC|ADVANTAGE/], ['Şekerbank', /SEKERBANK/],
    ['Fibabanka', /FIBABANKA/], ['Odeabank', /ODEABANK/], ['Vakıf Katılım', /VAKIF KATILIM/], ['Ziraat Katılım', /ZIRAAT KATILIM/], ['Emlak Katılım', /EMLAK KATILIM/],
  ];
  E.bank = text => { const n = E.norm(text).slice(0, 6000); for (const [name, re] of E.BANKS) if (re.test(n)) return name; return ''; };

  /* ---------- Ekstre başlık alanları ---------- */
  const near = (n, src, re, kind) => {
    const g = new RegExp(re.source, 'g'); let m;
    while ((m = g.exec(n))) { if (!/ONCEKI\s*$|ONCEKI DONEM(DEN)?\s*(DEVREDEN\s*)?$/.test(n.slice(Math.max(0, m.index - 22), m.index)) || /ONCEKI/.test(re.source)) break; }
    if (!m) return null;
    const tail = src.slice(m.index + m[0].length, m.index + m[0].length + 60);
    if (kind === 'date') { const d = tail.match(RD); return d ? E.date(d[0]) : null; }
    const a = E.amounts(tail); return a.length ? a[0].k * (a[0].neg ? -1 : 1) : null;
  };
  E.header = text => {
    const n = E.norm(text);
    return {
      cut: near(n, text, /(HESAP KESIM TARIHI|EKSTRE KESIM TARIHI|KESIM TARIHI|EKSTRE TARIHI|HESAP OZETI TARIHI|DONEM SONU)/, 'date'),
      due: near(n, text, /SON ODEME TARIHI/, 'date'),
      stmt: near(n, text, /(DONEM BORCU|EKSTRE BORCU|HESAP OZETI BORCU|ODENMESI GEREKEN TUTAR|TOPLAM BORCUNUZ|GUNCEL DONEM BORCU|DONEM BORC TUTARI)/, 'amt'),
      min: near(n, text, /(ASGARI ODEME TUTARI|ASGARI ODEME)/, 'amt'),
      prev: near(n, text, /(ONCEKI DONEM(DEN)? (DEVREDEN )?BORC(U)?|ONCEKI EKSTRE BORCU|DEVREDEN BORC|ONCEKI DONEM BAKIYE(SI)?)/, 'amt'),
      limit: near(n, text, /(KART LIMITI|TOPLAM LIMIT|KREDI LIMITI|HESAP LIMITI)/, 'amt'),
      open: near(n, text, /(DEVIR BAKIYE(SI)?|ACILIS BAKIYE(SI)?|ONCEKI BAKIYE)/, 'amt'),
      close: near(n, text, /(KAPANIS BAKIYE(SI)?|SON BAKIYE|DONEM SONU BAKIYE(SI)?)/, 'amt'),
    };
  };

  /* ---------- Metinden işlem satırları ---------- */
  const SKIP_LINE = /(SON ODEME TARIHI|HESAP KESIM|KESIM TARIHI|EKSTRE TARIHI|ASGARI ODEME|DONEM BORCU|ONCEKI DONEM|TOPLAM LIMIT|KART LIMITI|DEVREDEN|SAYFA \d|TOPLAM\s*$|^TOPLAM\b|BAKIYE\s*$)/;
  const INST = /(?:\b(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:TAKSIT|TKS|TAK)?\b|TAKSIT\s*(\d{1,2})\s*\/\s*(\d{1,2})|(\d{1,2})\.\s*TAKSIT\s*\(?\s*(\d{1,2})\s*\)?)/;
  E.parseText = (text, docType) => {
    const src = String(text || '').replace(/\r/g, ''), lines = src.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const rows = [], unread = [];
    let last = null;
    for (const line of lines) {
      const n = E.norm(line), dm = line.match(RD);
      if (!dm || dm.index > 3) {
        // tarihsiz kısa satır: önceki işlemin açıklamasının devamı olabilir
        if (last && line.length < 40 && !E.amounts(line).length && !SKIP_LINE.test(n) && !last.cont) { last.desc = (last.desc + ' ' + line).trim(); last.cont = 1; }
        continue;
      }
      const date = E.date(dm[0]); if (!date) continue;
      if (docType === 'banka' && /DEVIR|ACILIS BAKIYE|ONCEKI BAKIYE|DEVREDEN BAKIYE/.test(n)) { const a0 = E.amounts(line); if (a0.length) rows.push({ date, desc: 'Devir', k: 0, bal: a0[a0.length - 1].k * (a0[a0.length - 1].neg ? -1 : 1), open: 1 }); continue; }
      if (SKIP_LINE.test(n)) continue;
      let rest = line.slice(dm.index + dm[0].length).trim();
      const dm2 = rest.match(RD); if (dm2 && dm2.index === 0) rest = rest.slice(dm2[0].length).trim();
      const am = E.amounts(rest);
      if (!am.length) { unread.push(line); last = null; continue; }
      let amt, bal = null;
      if (docType === 'banka' && am.length >= 2) { amt = am[am.length - 2]; bal = am[am.length - 1]; }
      else amt = am[am.length - 1];
      let desc = rest.slice(0, am[0].at).trim();
      const nd = E.norm(desc), im = nd.match(INST);
      let inst = null;
      if (im) { const a = +(im[1] || im[3] || im[5]), b = +(im[2] || im[4] || im[6]); if (a >= 1 && b >= 2 && a <= b && b <= 48) inst = { n: a, of: b }; }
      desc = desc.replace(/\s{2,}/g, ' ').replace(/[|]+/g, ' ').trim();
      const r = { date, desc: E.mask(desc), k: amt.k, neg: amt.neg, credit: amt.credit, debit: amt.debit, bal: bal ? bal.k * (bal.neg ? -1 : 1) : null, inst, line: E.mask(line) };
      rows.push(r); last = r;
    }
    rows.forEach(r => delete r.cont);
    if (docType === 'banka') { E.signFromBalance(rows); fixSigns(rows); }
    const open = rows.find(r => r.open);
    const head = E.header(src); if (open && head.open == null) head.open = open.bal;
    return { bank: E.bank(src), head, rows: rows.filter(r => !r.open), unread };
  };

  // Banka: yönü bakiyeden bulunamayan satırlarda, belgede eksi işaretli satırlar varsa işaretsizler giriştir
  function fixSigns(rows) {
    if (!rows.some(r => r.neg)) return;
    for (const r of rows) if (!r.dirFromBal && !r.neg && !r.open && !r.debit) r.credit = true;
  }
  /* ---------- Tablodan (CSV / Excel) işlem satırları ---------- */
  const HDR = {
    date: /^(ISLEM TARIHI|TARIH|ISLEM TAR|TRANSACTION DATE|DATE|VALOR|VALOR TARIHI)$/, date2: /TARIH|DATE/,
    desc: /(ACIKLAMA|ISLEM ACIKLAMASI|ISYERI|ISLEM|DESCRIPTION|MERCHANT|DETAY)/,
    amt: /^(TUTAR|ISLEM TUTARI|TUTAR TL|TUTAR \(TL\)|AMOUNT|MIKTAR)$/, amt2: /TUTAR|AMOUNT/,
    debit: /^(BORC|CIKAN|GIDEN|BORC TUTARI|DEBIT)$/, credit: /^(ALACAK|GIREN|GELEN|ALACAK TUTARI|CREDIT)$/,
    bal: /(BAKIYE|BALANCE)/, inst: /TAKSIT/,
  };
  E.mapColumns = rows => {
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const h = (rows[i] || []).map(c => E.norm(String(c ?? '')).replace(/\s+/g, ' ').trim());
      const find = (re, used) => h.findIndex((x, j) => x && re.test(x) && !used.includes(j));
      const used = [];
      let date = find(HDR.date, used); if (date < 0) date = find(HDR.date2, used); if (date < 0) continue; used.push(date);
      let debit = find(HDR.debit, used); if (debit >= 0) used.push(debit);
      let credit = find(HDR.credit, used); if (credit >= 0) used.push(credit);
      let amt = find(HDR.amt, used); if (amt < 0 && debit < 0) amt = find(HDR.amt2, used); if (amt >= 0) used.push(amt);
      const bal = find(HDR.bal, used); if (bal >= 0) used.push(bal);
      const inst = find(HDR.inst, used); if (inst >= 0) used.push(inst);
      const desc = find(HDR.desc, used);
      if (desc >= 0 && (amt >= 0 || debit >= 0 || credit >= 0)) return { head: i, date, desc, amt, debit, credit, bal, inst };
    }
    return null;
  };
  E.parseTable = (rows, map) => {
    const out = [], unread = [];
    if (!map) return { rows: out, unread, map: null };
    for (let i = map.head + 1; i < rows.length; i++) {
      const r = rows[i] || []; if (!r.some(c => String(c ?? '').trim())) continue;
      const date = E.date(r[map.date]);
      const descRaw = String(r[map.desc] ?? '').trim();
      if (!date) { if (descRaw && !/TOPLAM|BAKIYE/i.test(E.norm(descRaw))) unread.push(r.join(' | ')); continue; }
      let k = null, neg = false;
      if (map.amt >= 0 && String(r[map.amt] ?? '').trim() !== '') { const a = E.num(r[map.amt]); if (a) { k = a.k; neg = a.neg || !!a.credit; } }
      else {
        const d = map.debit >= 0 ? E.num(r[map.debit]) : null, c = map.credit >= 0 ? E.num(r[map.credit]) : null;
        if (d && d.k) { k = d.k; neg = false; } else if (c && c.k) { k = c.k; neg = false; r.__c = 1; }
      }
      if (k === null) { unread.push(r.join(' | ')); continue; }
      const b = map.bal >= 0 ? E.num(r[map.bal]) : null;
      let inst = null; const iv = map.inst >= 0 ? String(r[map.inst] ?? '') : descRaw;
      const im = E.norm(iv).match(INST) || E.norm(iv).match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
      if (im) { const a = +(im[1] || im[3] || im[5]), bb = +(im[2] || im[4] || im[6]); if (a >= 1 && bb >= 2 && a <= bb) inst = { n: a, of: bb }; }
      out.push({ date, desc: E.mask(descRaw), k, neg, credit: !!r.__c, debit: false, dirFromBal: map.amt < 0 ? 1 : 0, bal: b ? b.k * (b.neg ? -1 : 1) : null, inst, line: E.mask(r.join(' | ')) });
    }
    if (map.amt >= 0) fixSigns(out);
    return { rows: out, unread, map };
  };

  /* ---------- Kategori tahmini ---------- */
  // [anahtar kelime düzenli ifadesi, kategori, alt kategori]
  E.CATMAP = [
    [/NETFLIX|SPOTIFY|YOUTUBE|DISNEY|BLUTV|BLU TV|EXXEN|\bGAIN\b|AMAZON PRIME|PRIME VIDEO|APPLE\.COM|ICLOUD|GOOGLE ?(STORAGE|ONE|PLAY)|PLAYSTATION|STEAM|XBOX|MICROSOFT|OPENAI|CHATGPT|TOD TV|TABII|STORYTEL|AUDIBLE/, 'eglence', 'Dijital abonelikler'],
    [/SHELL|OPET|\bBP\b|PETROL OFISI|\bPO\b|TOTAL ?ENERGIES|TOTALENERGIES|AYTEMIZ|LUKOIL|AKARYAKIT|ALPET|KADOIL|TP PETROL|GO PETROL|MOIL|SUNPET|\bAKPET\b/, 'arac', 'Akaryakıt'],
    [/OTOPARK|ISPARK|PARK ?ET/, 'arac', 'Otopark'], [/\bHGS\b|\bOGS\b|OTOYOL|KOPRU|KGM|AVRASYA TUNEL/, 'arac', 'Otoyol ve köprü'],
    [/TUVTURK|ARAC MUAYENE/, 'arac', 'Muayene'], [/LASTIK/, 'arac', 'Lastik'], [/OTO YIKAMA|CAR WASH/, 'arac', 'Araç yıkama'], [/OTO SERVIS|OTOMOTIV|YEDEK PARCA|BOSCH CAR/, 'arac', 'Araç bakımı'],
    [/ISTANBULKART|BELBIM|METRO ISTANBUL|IZBAN|BITAKSI|\bUBER\b|\bTAKSI\b|\bMARTI\b|\bIETT\b|ANKARAKART|KENTKART/, 'arac', 'Toplu taşıma'],
    [/MIGROS|CARREFOUR|\bA ?101\b|\bBIM\b|\bSOK\b|SOK MARKET|MACROCENTER|METRO GROSS|METRO MARKET|\bFILE\b|ONUR MARKET|HAKMAR|TARIM KREDI|KIM MARKET|GETIR|ISTEGELSIN|BIZIM TOPTAN|MARKET|SUPERMARKET|HIPERMARKET|ATAKOY MARKET|MOPAS|BAKKAL|SHOK/, 'market', 'Market'],
    [/MANAV/, 'market', 'Manav'], [/KASAP|ET MANGAL/, 'market', 'Kasap'], [/FIRIN|UNLU MAMUL|PASTANE|SIMIT/, 'market', 'Fırın'],
    [/STARBUCKS|KAHVE|COFFEE|CAFFE|CAFE NERO|GLORIA JEANS|ESPRESSO|KAFE|\bCAFE\b/, 'market', 'Kahve'],
    [/YEMEKSEPETI|TRENDYOL ?YEMEK|GETIR ?YEMEK|MIGROS ?YEMEK/, 'market', 'Paket servis'],
    [/RESTORAN|RESTAURANT|LOKANTA|BURGER|PIZZA|DOMINO|MCDONALD|\bKFC\b|POPEYES|KEBAP|DONER|PIDE|KOFTE|BALIK|OCAKBASI|MANTI|EV YEMEK|YEMEK/, 'market', 'Restoran'],
    [/LC ?WAIKIKI|\bLCW\b|DEFACTO|KOTON|\bMAVI\b|\bZARA\b|H&M|\bH M\b|BERSHKA|PULL ?& ?BEAR|STRADIVARIUS|MANGO|BOYNER|\bFLO\b|NIKE|ADIDAS|PUMA|SKECHERS|COLINS|IPEKYOL|NETWORK|DERIMOD|INCI|KIGILI|DAMAT|TWEEN|AVVA|ALTINYILDIZ|SARAR|VAKKO|BEYMEN|MARKS|DECATHLON|INTERSPORT|SPORTIVE|HOTIC|GIYIM|TEKSTIL|AYAKKABI/, 'giyim', 'Kıyafet'],
    [/GRATIS|WATSONS|ROSSMANN|SEPHORA|EVE SHOP|KOZMETIK|FLORMAR|GOLDEN ROSE/, 'giyim', 'Kozmetik'], [/BERBER|KUAFOR|GUZELLIK SALONU/, 'giyim', 'Berber'],
    [/MEDIA ?MARKT|TEKNOSA|VATAN BILGISAYAR|VATAN|APPLE STORE|SAMSUNG|XIAOMI|HUAWEI|MONSTER|CASPER|ITOPYA|INCEHESAP|TEKNOLOJI|ELEKTRONIK|BILGISAYAR/, 'teknoloji', 'Elektronik'],
    [/ECZANE|ECZ\b|ECZA/, 'saglik', 'İlaç'], [/HASTANE|ACIBADEM|MEMORIAL|MEDICAL ?PARK|MEDICANA|\bLIV\b|FLORENCE|TIP MERKEZI|POLIKLINIK|KLINIK|LABORATUVAR|DIS HEKIM|AGIZ VE DIS|OPTIK/, 'saglik', 'Hastane'],
    [/MACFIT|SPOR SALONU|\bGYM\b|FITNESS|PILATES|YOGA/, 'saglik', 'Spor salonu'],
    [/\bD ?& ?R\b|IDEFIX|KITAP|KIRTASIYE|NEZIH|REMZI|PANDORA KITAP/, 'egitim', 'Kitap'], [/OKUL|KOLEJ|UNIVERSITE|DERSHANE|ETUT|KURS|UDEMY|COURSERA|AKADEMI|EGITIM/, 'egitim', 'Kurs'],
    [/TURK HAVA|\bTHY\b|PEGASUS|\bAJET\b|SUNEXPRESS|ANADOLUJET|HAVALIMANI|HAVAYOLU|OBILET|ENUYGUN|BILETALL|\bTCDD\b|OTOBUS BILET|METRO TURIZM|KAMIL KOC|PAMUKKALE TUR/, 'eglence', 'Seyahat'],
    [/OTEL|HOTEL|BOOKING|AIRBNB|TATILSEPETI|JOLLY|ETS ?TUR|SETUR|TATILBUDUR|RESORT/, 'eglence', 'Otel'],
    [/SINEMA|CINEMAXIMUM|PARIBU CINEMA|CINEMAPINK|BILETIX|PASSO|KONSER|TIYATRO|MUZE/, 'eglence', 'Sinema'],
    [/KOCTAS|IKEA|BAUHAUS|TEKZEN|ENGLISH HOME|MADAME COCO|KARACA|PASABAHCE|EVIDEA|BELLONA|ISTIKBAL|DOGTAS|MOBILYA|ZUCCHINI|HOMEND/, 'ev', 'Ev eşyaları'],
    [/JOKER|EBEBEK|TOYZZ|MOTHERCARE|CHICCO|BEBEK|E-BEBEK|OYUNCAK|LEGO/, 'aile', 'Çocuk ihtiyaçları'],
    [/TURKCELL|VODAFONE|TURK TELEKOM|\bTT MOBIL\b|BIMCELL|PTTCELL/, 'ev', 'Telefon'], [/TTNET|SUPERONLINE|TURKNET|MILLENICOM|KABLONET|D-SMART|DIGITURK|INTERNET/, 'ev', 'İnternet'],
    [/ENERJISA|CK ENERJI|BEDAS|AYEDAS|UEDAS|ELEKTRIK|BASKENT EDAS|TOROSLAR|GEDIZ|AYDEM|SEPAS/, 'ev', 'Elektrik'], [/IGDAS|DOGALGAZ|BASKENTGAZ|IZMIRGAZ|ESGAZ|AKSAGAZ|ENERYA|\bGAZ\b/, 'ev', 'Doğalgaz'],
    [/\bISKI\b|\bASKI\b|IZSU|BUSKI|SU IDARESI|\bSU\b/, 'ev', 'Su'], [/AIDAT|SITE YONETIM|APT YONETIM/, 'ev', 'Aidat'],
    [/KASKO/, 'arac', 'Kasko'], [/SIGORTA|ALLIANZ|\bAXA\b|MAPFRE|SOMPO|\bHDI\b|NEOVA|GROUPAMA|ZURICH|QUICK SIGORTA|TURKIYE SIGORTA|ANADOLU HAYAT|EMEKLILIK/, 'finans', 'Sigorta'],
    [/TRENDYOL|HEPSIBURADA|AMAZON|N11|CICEKSEPETI|PTTAVM|ALIEXPRESS|TEMU/, 'diger', 'Diğer', 1],
  ];
  const FEE = [
    [/KKDF|BSMV/, 'finans', 'Vergi'], [/GECIKME FAIZI|AKDI FAIZ|FAIZ TUTARI|ALISVERIS FAIZI|NAKIT AVANS FAIZI|\bFAIZ\b|FAIZI/, 'finans', 'Kredi kartı faizi'],
    [/KART AIDATI|YILLIK UYELIK|UYELIK UCRETI|KART UCRETI|HESAP ISLETIM|ISLETIM UCRETI|KOMISYON|MASRAF|\bUCRET\b|UCRETI|SERVIS UCRETI/, 'finans', 'Banka komisyonu'],
    [/HAVALE UCRETI|EFT UCRETI|FAST UCRETI/, 'finans', 'Havale ve EFT'],
  ];
  const PAY = /(ODEMENIZ|ODEME ICIN TESEKKUR|HESAPTAN ODEME|OTOMATIK ODEME|KART ODEME|KK ODEME|BORC ODEME|ODEME -|\bODEME\b|TAHSILAT|INTERNET ODEME|MOBIL ODEME|ATM ODEME|SUBEDEN ODEME)/;
  const REFUND = /(IADE|IPTAL|REFUND|GERI ODEME|CASHBACK|PUAN IADE|IADESI)/;
  const CARDPAY_BANK = /(KREDI KARTI|KREDI KART|\bKK\b|KART BORC|KART ODEME|KARTINA ODEME|EKSTRE ODEME)/;
  const SALARY = /(MAAS|MAAS ODEMESI|UCRET ODEMESI|PERSONEL ODEME|BORDRO)/;
  const CASH = /(ATM|NAKIT CEKIM|PARA CEKME|NAKIT AVANS)/;
  const OWN = /(VIRMAN|HESAPLAR ARASI|KENDI HESAB|HESABIMA|BIRIKIM HESABINA|VADELI HESABA|VADELIYE)/;
  const XFER = /(\bEFT\b|HAVALE|\bFAST\b|GONDERILEN|GELEN TRANSFER|PARA TRANSFERI)/;
  const INTEREST_IN = /(MEVDUAT FAIZ|FAIZ GELIRI|FAIZ TAHAKKUK|KAZANDIRAN HESAP|NEMA)/;
  E.guessCat = (desc, rules) => {
    const k = E.key(desc), n = E.norm(desc);
    if (rules) { for (const rk of Object.keys(rules)) if (rk && k.startsWith(rk)) return { cat: rules[rk][0], sub: rules[rk][1], how: 'kural' }; }
    for (const [re, cat, sub, weak] of E.CATMAP) if (re.test(n)) return { cat, sub, how: weak ? 'zayif' : 'anahtar' };
    return null;
  };
  E.ruleKey = desc => E.key(desc).split(' ').filter(w => w.length > 1).slice(0, 2).join(' ');

  // Satırı kayıt türüne çevir. docType: kk | banka
  E.classify = (r, docType, rules) => {
    const n = E.norm(r.desc), out = { kind: 'gider', type: 'harcama', cat: '', sub: '', unsure: false, why: '' };
    const inflow = docType === 'kk' ? (r.neg || r.credit) : !!r.credit;
    if (docType === 'kk') {
      if (inflow) {
        if (REFUND.test(n)) return { ...out, kind: 'gelir', type: 'iade', cat: 'iade', unsure: true, why: 'İade: gelir olarak eklenir, isterseniz kaldırın.' };
        if (PAY.test(n) || !REFUND.test(n)) return { ...out, kind: 'transfer', type: 'odeme', why: 'Kart borcu ödemesi: gider sayılmaz.' };
      }
      for (const [re, cat, sub] of FEE) if (re.test(n)) return { ...out, type: 'ucret', cat, sub };
      if (CASH.test(n)) return { ...out, kind: 'transfer', type: 'nakit', unsure: true, why: 'Nakit avans: nakit hesabına transfer olarak eklenir.' };
    } else {
      // banka: negatif / borç = çıkış, pozitif / alacak = giriş
      const out_ = !inflow;
      if (!out_) {
        if (SALARY.test(n)) return { ...out, kind: 'gelir', type: 'maas', cat: 'maas' };
        if (INTEREST_IN.test(n)) return { ...out, kind: 'gelir', type: 'faiz', cat: 'faiz' };
        if (REFUND.test(n)) return { ...out, kind: 'gelir', type: 'iade', cat: 'iade' };
        if (OWN.test(n)) return { ...out, kind: 'transfer', type: 'transfer_in', unsure: true, why: 'Kendi hesaplarınız arası: gelir sayılmaz.' };
        return { ...out, kind: 'gelir', type: 'gelir', cat: 'digergelir', unsure: true, why: 'Gelen para: gelir mi, kendi hesabınızdan transfer mi?' };
      }
      if (CARDPAY_BANK.test(n)) return { ...out, kind: 'transfer', type: 'kartodeme', why: 'Kredi kartı ödemesi: gider sayılmaz.' };
      if (CASH.test(n)) return { ...out, kind: 'transfer', type: 'nakit', why: 'Nakit çekim: nakit hesabına transfer.' };
      if (OWN.test(n)) return { ...out, kind: 'transfer', type: 'transfer', unsure: true, why: 'Kendi hesaplarınız arası: gider sayılmaz.' };
      for (const [re, cat, sub] of FEE) if (re.test(n)) return { ...out, type: 'ucret', cat, sub };
      const g = E.guessCat(r.desc, rules);
      if (g && g.how !== 'zayif') return { ...out, cat: g.cat, sub: g.sub };
      if (XFER.test(n)) return { ...out, unsure: true, why: 'Giden EFT/havale: harcama mı, kendi hesabınıza transfer mi?' };
    }
    const g = E.guessCat(r.desc, rules);
    if (g) return { ...out, cat: g.cat, sub: g.sub, unsure: g.how === 'zayif', why: g.how === 'zayif' ? 'Pazar yeri: ürün türü belgede yok, kategoriyi seçin.' : '' };
    return { ...out, unsure: true, why: 'Tanınmayan işlem: kategoriyi seçin.' };
  };

  /* ---------- Toplam kontrolü ---------- */
  E.check = (parsed, docType) => {
    const rows = parsed.rows, h = parsed.head || {};
    let spend = 0, credit = 0;
    for (const r of rows) { if (docType === 'kk' ? (r.neg || r.credit) : r.credit) credit += r.k; else spend += r.k; }
    if (docType === 'kk') {
      if (h.stmt != null && h.prev != null) {
        const exp = h.prev + spend - credit, diff = Math.abs(exp - h.stmt);
        return { ok: diff <= 100, spend, credit, expected: h.stmt, got: exp, msg: diff <= 100 ? 'Önceki dönem borcu + harcamalar − ödemeler, ekstredeki dönem borcuyla tutuyor.' : 'Okunan işlemler ekstre toplamıyla tutmuyor: fark ' + (diff / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 }) + ' ₺. Eksik veya hatalı okunan satır olabilir.' };
      }
      if (h.stmt != null) return { ok: null, spend, credit, expected: h.stmt, got: spend - credit, msg: 'Önceki dönem borcu okunamadığı için tam kontrol yapılamadı. Okunan harcamalar − ödemeler: ' + ((spend - credit) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 }) + ' ₺, ekstre borcu: ' + (h.stmt / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 }) + ' ₺.' };
      return { ok: null, spend, credit, msg: 'Belgede ekstre toplamı bulunamadı; toplam kontrolü yapılamadı.' };
    }
    const withBal = rows.filter(r => r.bal != null);
    if (withBal.length >= 2) {
      let bad = 0;
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1], b = rows[i]; if (a.bal == null || b.bal == null) continue;
        const s = b.credit ? 1 : -1; // banka tablosunda işaretsiz satırlar sonradan bakiye farkıyla düzeltilir
        const d1 = a.bal + s * b.k, d2 = a.bal - s * b.k;
        if (Math.abs(d1 - b.bal) > 1 && Math.abs(d2 - b.bal) > 1) bad++;
      }
      return { ok: bad === 0, spend, credit, msg: bad ? bad + ' satırda bakiye, önceki bakiye ± tutar ile tutmuyor. Bu satırları kontrol edin.' : 'Her satırda bakiye, önceki bakiye ± tutar ile tutuyor.' };
    }
    return { ok: null, spend, credit, msg: 'Belgede bakiye sütunu olmadığı için toplam kontrolü yapılamadı.' };
  };
  // Banka metninde yön işareti yoksa bakiye farkından bul (belgedeki bakiyelere dayanır, tahmin değildir)
  E.signFromBalance = rows => {
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i]; if (a.bal == null || b.bal == null || b.neg || b.credit) continue;
      if (Math.abs(a.bal + b.k - b.bal) <= 1) { b.credit = true; b.dirFromBal = 1; } else if (Math.abs(a.bal - b.k - b.bal) <= 1) { b.dirFromBal = 1; }
    }
    return rows;
  };

  /* ---------- Maaş bordrosu ---------- */
  const AYLAR = ['OCAK', 'SUBAT', 'MART', 'NISAN', 'MAYIS', 'HAZIRAN', 'TEMMUZ', 'AGUSTOS', 'EYLUL', 'EKIM', 'KASIM', 'ARALIK'];
  E.SLIPRE = [
    ['net', /(NET ODENEN|NET ODENECEK|ODENECEK NET|NET UCRET|NET MAAS|NET TUTAR|ELE GECEN|BANKAYA YATAN|BANKAYA YATIRILAN|BANKAYA ODENEN|NET ODEME|NET ALACAK)/],
    ['brut', /(BRUT UCRET|BRUT MAAS|BRUT KAZANC|BRUT TOPLAM|TOPLAM KAZANC|KAZANCLAR TOPLAMI|TOPLAM BRUT|BRUT ODEME|ODEMELER TOPLAMI|TOPLAM ODEME)/],
    ['kumMatrah', /(KUMULATIF (GELIR )?(VERGI )?MATRAH|KUM\.? ?(G\.?V\.? ?)?MATRAH|KUMULE MATRAH|YILLIK TOPLAM MATRAH)/],
    ['gvMatrah', /(GELIR VERGISI MATRAHI|G\.? ?V\.? ?MATRAHI?|VERGI MATRAHI)/],
    ['dvMatrah', /(DAMGA VERGISI MATRAHI|D\.? ?V\.? ?MATRAHI?)/],
    ['tabanAylik', /TABAN AYLI/], ['kidemAylik', /KIDEM AYLI/], ['yanOdeme', /YAN ODEME/], ['ozelHizmet', /OZEL HIZMET/],
    ['gorevTazminati', /GOREV TAZMINAT/], ['ekOdeme', /EK ODEME/], ['aileYardimi', /AILE YARDIM/], ['cocukYardimi', /COCUK YARDIM/],
    ['bolgeOdeme', /(OPERASYON|GOREV KAYNAKLI|BOLGE TAZMINAT|ARAZI TAZMINAT|HUDUT|ZOR VE TEHLIKELI|GOREV YERI)/],
    ['gelirVergisi', /GELIR VERGISI(?! MATRAH)(?! ISTISNA)/], ['damgaVergisi', /DAMGA VERGISI(?! MATRAH)(?! ISTISNA)/],
    ['gss', /(GENEL SAGLIK|\bGSS\b)/], ['sgk', /(SGK|EMEKLI KESENEGI|EMEKLI KESENEK|SIGORTA PRIMI ISCI|SOSYAL GUVENLIK|ISSIZLIK SIG(ORTASI)? (PRIMI )?ISCI|SGDP)/],
    ['emeklilik', /(BIREYSEL EMEKLILIK|\bBES\b|OYAK|EMEKLILIK KATKI)/], ['avans', /(AVANS|MAHSUP)/],
  ];
  E.payslip = text => {
    const src = String(text || ''), lines = src.split('\n'), v = {}, found = [];
    for (const [key, re] of E.SLIPRE) {
      for (const line of lines) {
        const n = E.norm(line), m = n.match(re); if (!m) continue;
        const am = E.amounts(line.slice(m.index + m[0].length)); if (!am.length) continue;
        v[key] = am[0].k; found.push(key); break;
      }
    }
    let ym = null; const n = E.norm(src.slice(0, 4000));
    let m = n.match(new RegExp('(' + AYLAR.join('|') + ')\\s*(20\\d\\d)'));
    if (m) ym = m[2] + '-' + p2(AYLAR.indexOf(m[1]) + 1);
    if (!ym) { m = n.match(/(?:DONEM|AY|BORDRO)[^\d]{0,15}(20\d\d)\s*[/.-]\s*(\d{1,2})\b/) || n.match(/(?:DONEM|AY|BORDRO)[^\d]{0,15}(\d{1,2})\s*[/.-]\s*(20\d\d)\b/); if (m) { const a = +m[1], b = +m[2]; ym = a > 1900 ? a + '-' + p2(b) : b + '-' + p2(a); } }
    if (ym && !/^20\d\d-(0[1-9]|1[0-2])$/.test(ym)) ym = null;
    return { ym, v, found };
  };

  /* ---------- Kararlı kimlik (mükerrer koruması) ---------- */
  const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
  E.ids = (rows, accId) => {
    const seen = {};
    return rows.map(r => { const base = [accId, r.date, r.k, r.neg || r.credit ? 'A' : 'B', E.key(r.desc).slice(0, 30)].join('|'); const i = seen[base] = (seen[base] || 0) + 1; return 'x' + fnv(base + '#' + i) + fnv('b' + base + i); });
  };
  E.hash = fnv;

  if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.E = E;
})(this);
