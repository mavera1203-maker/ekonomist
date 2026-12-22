// Kabul testleri: node tests.js
const assert = require('assert');
const F = require('./core.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('✓ ' + name); };
const TL = s => F.parse(s);

const base = () => ({
  acc: [
    { id: 'zir', name: 'Ziraat', type: 'vadesiz', cur: 'TRY', open: TL('50.000') },
    { id: 'isb', name: 'İş Bankası', type: 'vadesiz', cur: 'TRY', open: TL('20.000') },
    { id: 'kk1', name: 'Bonus', type: 'kk', cur: 'TRY', open: 0, limit: TL('60.000'), cutDay: 10, dueDay: 20 },
    { id: 'usd', name: 'Dolar', type: 'doviz', cur: 'USD', open: 100000 },
  ],
  tx: [], rule: [], pay: [], debt: [], bud: [], goal: [], cat: [],
  set: { rates: { USD: F.dec('35,50', 6) } },
});

t('Para ayrıştırma Türkçe biçimde ve kayan nokta hatasız', () => {
  assert.strictEqual(F.parse('1.234,56'), 123456);
  assert.strictEqual(F.parse('10.000'), 1000000);
  assert.strictEqual(F.parse('0,1') + F.parse('0,2'), F.parse('0,3'));
  assert.strictEqual(F.fmt(123456789), '1.234.567,89 ₺');
  assert.strictEqual(F.fmtDate('2026-12-20'), '20.12.2026');
});

t('Gelir eklenince hesap bakiyesi artar', () => {
  const s = base(); s.tx.push({ id: 'a', kind: 'gelir', amt: TL('45.000'), acc: 'zir', cat: 'maas', date: '2026-12-15' });
  assert.strictEqual(F.balances(s).zir, TL('95.000'));
});

t('Gider eklenince hesap bakiyesi azalır', () => {
  const s = base(); s.tx.push({ id: 'a', kind: 'gider', amt: TL('1.250,40'), acc: 'zir', cat: 'market', sub: 'Market', date: '2026-12-15' });
  assert.strictEqual(F.balances(s).zir, TL('48.749,60'));
});

t('Bankalar arası transferde toplam varlık sabit, gelir/gider oluşmaz', () => {
  const s = base(); const before = F.summary(s, '2026-12-20');
  s.tx.push({ id: 'tr', kind: 'transfer', amt: TL('10.000'), acc: 'zir', to: 'isb', date: '2026-12-16' });
  const after = F.summary(s, '2026-12-20');
  assert.strictEqual(after.assets, before.assets);
  assert.strictEqual(after.net, before.net);
  const fl = F.flows(s, '2026-12-01', '2026-12-31');
  assert.strictEqual(fl.inc, 0); assert.strictEqual(fl.exp, 0);
  assert.strictEqual(F.balances(s).isb, TL('30.000'));
});

t('Kredi kartı harcaması tek gider; ekstre ödemesi ikinci gider oluşturmaz ve borcu azaltır', () => {
  const s = base();
  s.tx.push({ id: 'k1', kind: 'gider', amt: TL('3.000'), acc: 'kk1', cat: 'arac', sub: 'Akaryakıt', date: '2026-11-25' });
  s.tx.push({ id: 'k2', kind: 'gider', amt: TL('2.000'), acc: 'kk1', cat: 'market', sub: 'Market', date: '2026-12-05' });
  let fl = F.flows(s, '2026-11-01', '2026-12-31');
  assert.strictEqual(fl.exp, TL('5.000'));
  let c = F.card(s, s.acc[2], '2026-12-15');
  assert.strictEqual(c.stmt, TL('5.000')); assert.strictEqual(c.due, '2026-12-20');
  assert.strictEqual(c.avail, TL('55.000'));
  assert.strictEqual(F.summary(s, '2026-12-15').cards, TL('5.000'));
  s.tx.push({ id: 'p', kind: 'transfer', amt: TL('5.000'), acc: 'zir', to: 'kk1', date: '2026-12-18', cardPay: 1 });
  fl = F.flows(s, '2026-11-01', '2026-12-31');
  assert.strictEqual(fl.exp, TL('5.000'));
  c = F.card(s, s.acc[2], '2026-12-19');
  assert.strictEqual(c.stmtLeft, 0); assert.strictEqual(c.total, 0);
  assert.strictEqual(F.summary(s, '2026-12-19').cards, 0);
});

t('Asgari ödeme limit 50.000 ₺ üstünde %40', () => {
  const s = base(); s.tx.push({ id: 'k', kind: 'gider', amt: TL('10.000'), acc: 'kk1', cat: 'diger', date: '2026-12-01' });
  assert.strictEqual(F.card(s, s.acc[2], '2026-12-12').min, TL('4.000'));
});

t('Kredi taksitinde ana para ve faiz ayrılır, yalnızca faiz gider sayılır', () => {
  const s = base();
  s.debt.push({ id: 'd1', name: 'İhtiyaç kredisi', type: 'ihtiyac', amount: TL('100.000'), rate: F.dec('3', 6), taxPct: F.dec('30', 6), installment: TL('8.000'), start: '2026-01-01' });
  const sp = F.split(F.debtRemaining(s, s.debt[0]), s.debt[0].rate, s.debt[0].taxPct, s.debt[0].installment);
  assert.deepStrictEqual(sp, { interest: TL('3.000'), tax: TL('900'), principal: TL('4.100'), total: TL('8.000') });
  s.tx.push({ id: 'o', kind: 'borc_odeme', debtId: 'd1', acc: 'zir', amt: sp.total, ...sp, date: '2026-12-10' });
  assert.strictEqual(F.debtRemaining(s, s.debt[0]), TL('95.900'));
  assert.strictEqual(F.flows(s, '2026-12-01', '2026-12-31').exp, TL('3.900'));
  assert.strictEqual(F.balances(s).zir, TL('42.000'));
  // net varlık değişimi = yalnızca faiz+vergi
  const before = F.summary(s, '2026-12-09').net, after = F.summary(s, '2026-12-11').net;
  assert.strictEqual(before - after, TL('3.900'));
});

t('Silinen kayıt bakiyeyi düzeltir, düzenleme yansır', () => {
  const s = base(); const x = { id: 'a', kind: 'gider', amt: TL('500'), acc: 'zir', cat: 'market', date: '2026-12-15' };
  s.tx.push(x); assert.strictEqual(F.balances(s).zir, TL('49.500'));
  x.amt = TL('700'); assert.strictEqual(F.balances(s).zir, TL('49.300'));
  x.del = 1; assert.strictEqual(F.balances(s).zir, TL('50.000'));
});

t('Aynı işlem iki kez kaydedilmez (yineleme tespiti)', () => {
  const s = base(); s.tx.push({ id: 'a', kind: 'gider', amt: TL('500'), acc: 'zir', cat: 'market', date: '2026-12-15' });
  assert.ok(F.findDuplicate(s, { id: 'b', kind: 'gider', amt: TL('500'), acc: 'zir', cat: 'market', date: '2026-12-15' }));
  assert.ok(!F.findDuplicate(s, { id: 'b', kind: 'gider', amt: TL('501'), acc: 'zir', cat: 'market', date: '2026-12-15' }));
});

t('Düzenli maaş otomatik oluşur, tekrar çalıştırmada çift kayıt olmaz', () => {
  const s = base(); s.rule.push({ id: 'm', kind: 'gelir', name: 'Maaş', amt: TL('62.000'), acc: 'zir', cat: 'maas', freq: 'aylik', day: 15, next: '2026-10-15', active: 1 });
  const r = F.dueRecurring(s, '2026-12-20');
  assert.strictEqual(r.newTx.length, 3); assert.strictEqual(r.upd[0].next, '2027-01-15');
  s.tx.push(...r.newTx); s.rule[0] = { ...r.upd[0], next: '2026-10-15' }; // eski cihaz senaryosu
  assert.strictEqual(F.dueRecurring(s, '2026-12-20').newTx.length, 0);
});

t('Ay sonu tekrarları doğru (31 Ocak -> 28 Şubat -> 31 Mart)', () => {
  assert.strictEqual(F.next('2026-01-31', 'aylik', 31), '2026-02-28');
  assert.strictEqual(F.next('2026-02-28', 'aylik', 31), '2026-03-31');
});

t('Yaklaşan ödeme hatırlatmaları 7/3/1/0 gün ve gecikme', () => {
  const s = base(); s.pay.push({ id: 'p1', name: 'Elektrik', amt: TL('850'), due: '2026-12-23', active: 1, freq: 'aylik' },
    { id: 'p2', name: 'Kira', amt: TL('18.000'), due: '2026-12-18', active: 1, freq: 'aylik' });
  const r = F.reminders(s, '2026-12-20');
  assert.strictEqual(r[0].level, 'gecikmis'); assert.strictEqual(r[1].level, 'hatirlat'); assert.strictEqual(r[1].days, 3);
  assert.strictEqual(F.reminders(s, '2026-12-23').find(x => x.pay.id === 'p1').level, 'bugun');
});

t('Tahmini ödemeler gerçekleşmiş gidere dahil edilmez; nakit akışı kesin/tahmini ayrımı', () => {
  const s = base();
  s.pay.push({ id: 'p1', name: 'Kira', amt: TL('18.000'), due: '2026-12-25', active: 1, freq: 'aylik', day: 25 });
  s.rule.push({ id: 'm', kind: 'gelir', name: 'Maaş', amt: TL('62.000'), acc: 'zir', cat: 'maas', freq: 'aylik', day: 15, next: '2027-01-15', active: 1 });
  s.tx.push({ id: 'g', kind: 'gider', amt: TL('9.000'), acc: 'zir', cat: 'market', date: '2026-11-21' });
  assert.strictEqual(F.flows(s, '2026-12-01', '2026-12-31').exp, 0);
  const f = F.forecast(s, '2026-12-20', 30);
  assert.strictEqual(f.cout, TL('18.000')); assert.strictEqual(f.cin, TL('62.000'));
  assert.strictEqual(f.start, TL('61.000') + F.mulDiv(100000, F.dec('35,5', 6), F.SCALE));
  assert.strictEqual(f.endCert, f.start + TL('44.000'));
  assert.ok(f.est > 0 && f.endEst < f.endCert);
});

t('Döviz hesabı kurla TL’ye çevrilir', () => {
  const s = base(); assert.strictEqual(F.summary(s, '2026-12-20').assets, TL('70.000') + TL('35.500'));
});

t('Bütçe kullanım oranı ve aşım uyarısı', () => {
  const s = base(); s.bud.push({ id: 'market', cat: 'market', limit: TL('10.000') });
  s.tx.push({ id: 'a', kind: 'gider', amt: TL('8.500'), acc: 'zir', cat: 'market', date: '2026-12-03' });
  let b = F.budget(s, '2026-12')[0]; assert.strictEqual(b.pct, 85); assert.strictEqual(b.status, 'yakin');
  s.tx.push({ id: 'b', kind: 'gider', amt: TL('2.000'), acc: 'zir', cat: 'market', date: '2026-12-04' });
  b = F.budget(s, '2026-12')[0]; assert.strictEqual(b.status, 'asildi'); assert.strictEqual(b.left, -TL('500'));
});

t('Kategori harcaması normalin üzerine çıkınca uyarı', () => {
  const s = base();
  for (const m of ['09', '10', '11']) s.tx.push({ id: 'x' + m, kind: 'gider', amt: TL('4.000'), acc: 'zir', cat: 'arac', date: '2026-' + m + '-10' });
  s.tx.push({ id: 'y', kind: 'gider', amt: TL('7.000'), acc: 'zir', cat: 'arac', date: '2026-12-10' });
  const a = F.anomalies(s, '2026-12'); assert.strictEqual(a[0].cat, 'arac'); assert.strictEqual(a[0].pct, 75);
});

t('Aylık rapor ve tasarruf oranı doğru', () => {
  const s = base();
  s.tx.push({ id: 'i', kind: 'gelir', amt: TL('60.000'), acc: 'zir', cat: 'maas', date: '2026-12-15' },
    { id: 'e', kind: 'gider', amt: TL('45.000'), acc: 'zir', cat: 'ev', date: '2026-12-16' },
    { id: 'tr', kind: 'transfer', amt: TL('5.000'), acc: 'zir', to: 'isb', date: '2026-12-16' });
  const m = F.monthly(s, 2, '2026-12');
  assert.strictEqual(m[1].inc, TL('60.000')); assert.strictEqual(m[1].exp, TL('45.000')); assert.strictEqual(m[1].rate, 25);
  assert.strictEqual(m[0].inc, 0);
});

t('Hedefe ulaşma tahmini', () => {
  const g = { target: TL('100.000'), start: TL('10.000'), hist: [{ date: '2026-10-20', amt: TL('10.000') }, { date: '2026-11-20', amt: TL('10.000') }, { date: '2026-12-20', amt: TL('10.000') }] };
  const e = F.goalEta(g, '2026-12-20'); assert.strictEqual(e.saved, TL('40.000')); assert.strictEqual(e.months, 6);
});

t('Manuel bakiye düzeltmesi', () => {
  const s = base(); s.tx.push({ id: 'd', kind: 'duzeltme', amt: -TL('123,45'), acc: 'zir', date: '2026-12-20', desc: 'Banka ekstresi ile mutabakat' });
  assert.strictEqual(F.balances(s).zir, TL('49.876,55'));
  assert.strictEqual(F.flows(s, '2026-12-01', '2026-12-31').exp, 0);
});


t('2026 asgari ücret gelir vergisi istisnası resmi tutarla aynı (4.211,33 ₺)', () => {
  const cfg = F.taxCfg({ set: {} }, 2026);
  assert.strictEqual(F.minWageExempt(cfg, 1).gv, TL('4.211,33'));
  assert.strictEqual(F.minWageExempt(cfg, 1).dv, TL('250,70'));
});

t('Kümülatif matrahta dilim geçişi doğru vergilendirilir', () => {
  const br = F.TAX_DEFAULT[2026].br;
  assert.strictEqual(F.taxOn(TL('190.000'), br), TL('28.500'));
  assert.strictEqual(F.taxOn(TL('400.000'), br), TL('70.500'));
  assert.strictEqual(F.taxOn(TL('1.500.000'), br), TL('367.500'));
  // 180.000 kümülatiften sonra 20.000 matrah: 10.000×%15 + 10.000×%20
  assert.strictEqual(F.taxOn(TL('200.000'), br) - F.taxOn(TL('180.000'), br), TL('3.500'));
});

t('Bordro vergisi: tarife değişince hesap güncellenir, bordro ile fark gösterilir', () => {
  const s = { set: {}, slip: [
    { id: 'a', ym: '2026-01', v: { gvMatrah: TL('60.000'), gelirVergisi: TL('4.788,67') } },
    { id: 'b', ym: '2026-02', v: { gvMatrah: TL('60.000'), gelirVergisi: TL('4.788,67') } },
    { id: 'c', ym: '2026-03', v: { gvMatrah: TL('80.000'), gelirVergisi: TL('9.000') } },
  ] };
  let y = F.taxYear(s, '2026');
  assert.strictEqual(y.rows[0].calc, TL('9.000') - TL('4.211,33'));
  assert.strictEqual(y.rows[0].diff, 0);
  // 3. ay: 120.000 -> 200.000: 70.000×%15 + 10.000×%20 = 12.500 - 4.211,33
  assert.strictEqual(y.rows[2].calc, TL('12.500') - TL('4.211,33'));
  assert.strictEqual(y.rows[2].bracket.rate, 20);
  s.set.tax = { 2026: { ...F.TAX_DEFAULT[2026], br: [[TL('300.000'), 15], [null, 20]] } };
  y = F.taxYear(s, '2026');
  assert.strictEqual(y.rows[2].calc, TL('12.000') - F.minWageExempt(F.taxCfg(s, 2026), 3).gv);
  assert.strictEqual(y.rows[2].bracket.rate, 15);
});

const inv = () => { const s = base(); s.asset = [{ id: 'au', cls: 'altin', name: 'Gram altın', price: F.dec('5.000', 6), hist: [{ d: '2026-11-01', p: F.dec('4.800', 6) }, { d: '2026-12-01', p: F.dec('5.000', 6) }] }]; return s; };
t('Yatırım alımında nakit azalır, yatırım artar, gider oluşmaz, net varlık sabit', () => {
  const s = inv(); const before = F.summary(s, '2026-11-05');
  s.tx.push({ id: 'y', kind: 'yatirim_al', assetId: 'au', acc: 'zir', qty: F.dec('4', 6), amt: TL('19.200'), date: '2026-11-05' });
  const after = F.summary(s, '2026-11-05');
  assert.strictEqual(F.balances(s).zir, TL('30.800'));
  assert.strictEqual(after.inv, TL('19.200'));
  assert.strictEqual(after.net, before.net);
  assert.strictEqual(F.flows(s, '2026-11-01', '2026-11-30').exp, 0);
});
t('Fiyat değişince portföy değeri güncellenir, maliyet değişmez; satışta gerçekleşen kâr', () => {
  const s = inv();
  s.tx.push({ id: 'y', kind: 'yatirim_al', assetId: 'au', acc: 'zir', qty: F.dec('4', 6), amt: TL('19.200'), date: '2026-11-05' });
  let p = F.portfolio(s, '2026-12-20');
  assert.strictEqual(p.value, TL('20.000')); assert.strictEqual(p.cost, TL('19.200')); assert.strictEqual(p.unrealized, TL('800'));
  s.asset[0].hist.push({ d: '2026-12-15', p: F.dec('5.500', 6) });
  p = F.portfolio(s, '2026-12-20'); assert.strictEqual(p.value, TL('22.000')); assert.strictEqual(p.cost, TL('19.200'));
  s.tx.push({ id: 'z', kind: 'yatirim_sat', assetId: 'au', acc: 'zir', qty: F.dec('1', 6), amt: TL('5.500'), date: '2026-12-16' });
  p = F.portfolio(s, '2026-12-20');
  assert.strictEqual(p.realized, TL('700')); assert.strictEqual(p.cost, TL('14.400')); assert.strictEqual(p.value, TL('16.500'));
  assert.strictEqual(F.flows(s, '2026-12-01', '2026-12-31').inc, 0);
  assert.strictEqual(F.balances(s).zir, TL('36.300'));
});


t('Özel aralıklı tekrar (her 10 günde bir)', () => {
  const s = base(); s.rule.push({ id: 'o', kind: 'gider', name: 'Su', amt: TL('100'), acc: 'zir', cat: 'ev', freq: 'ozel', every: 10, next: '2026-12-01', active: 1 });
  const r = F.dueRecurring(s, '2026-12-20'); assert.strictEqual(r.newTx.length, 2); assert.strictEqual(r.upd[0].next, '2026-12-21');
});
t('Alacak: verilen para gider değil, varlık; kısmi tahsilat bakiyeyi artırır', () => {
  const s = base(); const before = F.summary(s, '2026-12-20').net;
  s.debt.push({ id: 'a1', dir: 'alacak', name: 'Ahmet', amount: TL('5.000'), start: '2026-12-01' });
  s.tx.push({ id: 'v', kind: 'alacak_ver', debtId: 'a1', acc: 'zir', amt: TL('5.000'), date: '2026-12-01' });
  let sm = F.summary(s, '2026-12-20'); assert.strictEqual(sm.net, before); assert.strictEqual(sm.recv, TL('5.000'));
  s.tx.push({ id: 'k', kind: 'alacak_tahsil', debtId: 'a1', acc: 'zir', amt: TL('2.000'), date: '2026-12-10' });
  sm = F.summary(s, '2026-12-20'); assert.strictEqual(sm.net, before); assert.strictEqual(F.debtRemaining(s, s.debt[0]), TL('3.000'));
  assert.strictEqual(F.balances(s).zir, TL('47.000')); assert.strictEqual(F.flows(s, '2026-12-01', '2026-12-31').inc, 0);
});
t('Bütçe: %70/%90/%100 eşikleri, toplam bütçe ve devreden', () => {
  const s = base(); s.set.budTotal = TL('10.000'); s.bud.push({ id: 'm', cat: 'market', limit: TL('1.000'), roll: 1, from: '2026-11' });
  s.tx.push({ id: 'a', kind: 'gider', amt: TL('600'), acc: 'zir', cat: 'market', date: '2026-11-10' }, { id: 'b', kind: 'gider', amt: TL('1.300'), acc: 'zir', cat: 'market', date: '2026-12-10' });
  const r = F.budget2(s, '2026-12'); const m = r.find(x => x.b.id === 'm'), tot = r.find(x => x.b.total);
  assert.strictEqual(m.carry, TL('400')); assert.strictEqual(m.avail, TL('1.400')); assert.strictEqual(m.status, 'yakin');
  assert.strictEqual(tot.spent, TL('1.300')); assert.strictEqual(tot.status, 'iyi');
  assert.strictEqual(F.budStatus(70), 'dikkat'); assert.strictEqual(F.budStatus(100), 'yakin'); assert.strictEqual(F.budStatus(100.1), 'asildi');
  s.set.budDay = 15; assert.deepStrictEqual(F.budPeriod(s, '2026-12'), ['2026-12-15', '2027-01-14']);
});
t('Toplam bakiye tüm hesapların toplamıdır (kart borcu düşülür)', () => {
  const s = base(); s.tx.push({ id: 'k', kind: 'gider', amt: TL('1.000'), acc: 'kk1', cat: 'diger', date: '2026-12-01' });
  assert.strictEqual(F.summary(s, '2026-12-20').total, TL('70.000') + TL('35.500') - TL('1.000'));
});

console.log(`\n${n} test geçti.`);
