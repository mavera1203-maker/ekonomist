/* Kişisel Finans — arayüz, veri deposu ve senkronizasyon.
 * Hesaplamalar core.js (F) içindedir; burada yalnızca kayıt ve ekran işleri vardır. */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = () => F.today();
const M = k => F.fmt(k);
const money = s => F.parse(s);
const S = { acc: [], tx: [], rule: [], pay: [], debt: [], bud: [], goal: [], cat: [], slip: [], asset: [], doc: [], set: {} };
const KINDS = ['acc', 'rule', 'pay', 'debt', 'bud', 'goal', 'cat', 'slip', 'asset', 'doc'];
const UI = { route: 'genel', ym: F.ym(T()), gran: 'ay', ptab: 'yak', hz: 30, f: {}, rep: { per: 'buay', type: 'ozet', cat: '', from: '', to: '' }, accOpen: null, inc: {} };

/* ===================== Depo ===================== */
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
const Store = { db: null, prof: null, uid: null, mode: 'baglaniyor', ready: {}, pending: new Set(), q: {}, recurDone: false, err: '' };
const ckey = () => 'kf_' + (Store.uid || 'yerel');
function saveLocal() { lsSet(ckey(), S); lsSet(ckey() + '_p', [...Store.pending]); }
function loadLocal(key) {
  const d = lsGet(key); if (!d) return false;
  for (const k of KINDS.concat('tx')) S[k] = Array.isArray(d[k]) ? d[k] : [];
  S.set = d.set || {}; Store.pending = new Set(lsGet(key + '_p') || []); return true;
}
function persist(path) {
  if (Store.mode !== 'bulut') { saveLocal(); return; }
  Store.pending.add(path); saveLocal(); flush(path);
}
async function flush(path) {
  if (Store.q[path]) { Store.q[path].again = true; return; }
  Store.q[path] = { again: false };
  try {
    let tries = 0;
    do {
      Store.q[path].again = false;
      try { await writePath(path); }
      catch (e) {
        if (e && e.code === 'quota_exceeded') { Store.err = 'Depolama sınırı doldu: ' + (e.message || ''); throw e; }
        if (e && e.code === 'invalid_argument') { Store.err = 'Kayıt reddedildi: ' + (e.message || ''); throw e; }
        if (tries++ < 1) { await new Promise(r => setTimeout(r, 800 + Math.random() * 1200)); Store.q[path].again = true; continue; }
        throw e;
      }
    } while (Store.q[path].again);
    Store.pending.delete(path);
  } catch (e) { /* bekleyen olarak kalır; çevrimiçi olunca yeniden denenir */ }
  finally { delete Store.q[path]; saveLocal(); paintBanner(); }
}
function writePath(path) {
  const P = Store.prof;
  if (path === 'set') return P.set({ set: S.set, v: 1 });
  const [k, id] = path.split('/');
  if (k === 'txm') {
    const items = S.tx.filter(t => F.ym(t.date) === id);
    return items.length ? P.collection('txm').doc(id).set({ items }) : P.collection('txm').doc(id).delete();
  }
  const o = S[k].find(x => x.id === id);
  return o ? P.collection(k).doc(id).set(o) : P.collection(k).doc(id).delete();
}
const flushAll = () => [...Store.pending].forEach(flush);
addEventListener('online', flushAll);

function put(k, o) { const a = S[k], i = a.findIndex(x => x.id === o.id); if (i >= 0) a[i] = o; else a.push(o); persist(k + '/' + o.id); }
function drop(k, id) { S[k] = S[k].filter(x => x.id !== id); persist(k + '/' + id); }
function putTx(t, old) {
  const i = S.tx.findIndex(x => x.id === t.id); if (i >= 0) S.tx[i] = t; else S.tx.push(t);
  persist('txm/' + F.ym(t.date)); if (old && F.ym(old.date) !== F.ym(t.date)) persist('txm/' + F.ym(old.date));
}
function dropTx(id) { const t = S.tx.find(x => x.id === id); if (!t) return; S.tx = S.tx.filter(x => x.id !== id); persist('txm/' + F.ym(t.date)); }
function setS(patch) { S.set = { ...S.set, ...patch }; persist('set'); }
function changed() { saveLocal(); render(); }

async function connect() {
  const last = lsGet('kf_last');
  if (last && loadLocal(last)) render();
  let db = null, user = null;
  try {
    if (window.claude && claude.use) {
      const tm = new Promise(r => setTimeout(() => r(null), 15000));
      [db, user] = await Promise.all([Promise.race([claude.use('db'), tm]), Promise.race([claude.use('user'), tm])]);
    }
  } catch { db = null; }
  let uid = null; try { uid = user && await user.id(); } catch { }
  if (!db || !uid) { startLocal(); return; }
  Store.db = db; Store.uid = uid; Store.mode = 'bulut';
  lsSet('kf_last', ckey());
  if (last !== ckey()) { for (const k of KINDS.concat('tx')) S[k] = []; S.set = {}; loadLocal(ckey()); }
  Store.prof = db.doc('data/users/' + uid + '/profile');
  const timer = setTimeout(() => { if (!Object.keys(Store.ready).length) { Store.err = 'Sunucuya ulaşılamıyor; çevrimdışı olabilirsiniz. Girdiğiniz kayıtlar bu cihazda tutulur ve bağlantı gelince gönderilir.'; paintBanner(); } }, 10000);
  const mark = (key, snap) => {
    if (!snap.metadata.fromCache) { Store.ready[key] = 1; clearTimeout(timer); if (Store.err.startsWith('Sunucuya')) Store.err = ''; }
    if (!Store.recurDone && ['set', 'tx', 'rule'].every(k => Store.ready[k])) { Store.recurDone = true; flushAll(); runRecurring(); }
    schedule();
  };
  const fail = e => { Store.err = 'Senkronizasyon durdu (' + (e && e.code || 'hata') + '). Sayfayı yeniden açın.'; paintBanner(); };
  Store.prof.onSnapshot(snap => { if (!Store.pending.has('set')) S.set = snap.exists ? { ...(snap.data().set || {}) } : {}; mark('set', snap); }, fail);
  for (const k of KINDS) {
    Store.prof.collection(k).onSnapshot(qs => {
      const m = new Map(qs.docs.map(d => [d.id, { ...d.data() }]));
      for (const p of Store.pending) {
        if (!p.startsWith(k + '/')) continue;
        const id = p.slice(k.length + 1), loc = S[k].find(x => x.id === id);
        if (loc) m.set(id, loc); else m.delete(id);
      }
      S[k] = [...m.values()]; mark(k, qs);
    }, fail);
  }
  Store.prof.collection('txm').onSnapshot(qs => {
    const pm = new Set([...Store.pending].filter(p => p.startsWith('txm/')).map(p => p.slice(4)));
    const out = S.tx.filter(t => pm.has(F.ym(t.date)));
    for (const d of qs.docs) if (!pm.has(d.id)) out.push(...(d.data().items || []).map(t => ({ ...t })));
    S.tx = out; mark('tx', qs);
  }, fail);
  render();
}
function startLocal() {
  Store.mode = 'yerel'; lsSet('kf_last', 'kf_yerel');
  if (!loadLocal('kf_yerel')) { for (const k of KINDS.concat('tx')) S[k] = []; S.set = {}; }
  runRecurring(); render();
}
function runRecurring() {
  const { newTx, upd } = F.dueRecurring(S, T());
  newTx.forEach(t => putTx(t)); upd.forEach(r => put('rule', r));
  if (newTx.length) { toast(newTx.length + ' düzenli kayıt otomatik eklendi.'); changed(); }
}
let lastDay = T();
setInterval(() => { if (T() !== lastDay) { lastDay = T(); runRecurring(); render(); } }, 600000);
let sch = 0; function schedule() { if (sch) return; sch = requestAnimationFrame(() => { sch = 0; saveLocal(); render(); }); }

/* ===================== Yardımcılar ===================== */
const live = k => F.live(S[k]);
const accs = (all) => live('acc').filter(a => all || !a.archived);
const accName = id => { const a = S.acc.find(a => a.id === id); return a ? a.name : '—'; };
const accOf = id => S.acc.find(a => a.id === id);
const rates = () => S.set.rates || {};
const catName = id => F.catName(S, id);
const PAL = ['#3b5bdb', '#2f9e8f', '#e8590c', '#c2255c', '#7048e8', '#5c940d', '#1098ad', '#f08c00', '#868e96', '#a61e4d', '#364fc7', '#0b7285'];
const catColor = (id) => { const ids = F.EXP.map(c => c.id).concat((S.cat || []).map(c => c.id)); const i = ids.indexOf(id); return PAL[(i < 0 ? 8 : i) % PAL.length]; };
const sgn = (k, pos = 'pos', neg = 'neg') => k > 0 ? pos : k < 0 ? neg : '';
const pctTxt = p => F.fmtPct(p);
const delta = (cur, prev, inverse) => {
  if (!prev) return '<span class="mut">önceki dönem verisi yok</span>';
  const d = F.pct(cur - prev, Math.abs(prev)), good = inverse ? d <= 0 : d >= 0;
  return `<span class="${d === 0 ? 'mut' : good ? 'pos' : 'neg'}">${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${pctTxt(Math.abs(d))}</span>`;
};
const opt = (v, t, sel) => `<option value="${esc(v)}"${String(sel ?? '') === String(v) ? ' selected' : ''}>${esc(t)}</option>`;
const accOpts = (sel, filt) => accs().filter(filt || (() => true)).map(a => opt(a.id, a.name + (a.cur !== 'TRY' ? ' (' + a.cur + ')' : ''), sel)).join('');
const ym = () => UI.ym;
const monthNav = () => `<div class="seg"><button data-act="ym" data-d="-1" aria-label="Önceki ay">‹</button><button class="on" data-act="ym" data-d="0">${F.ymLabel(ym())}</button><button data-act="ym" data-d="1" aria-label="Sonraki ay">›</button></div>`;
const mfmt = (k, cur) => F.fmt(k, cur || 'TRY');
const isSaving = a => ['vadeli', 'altin', 'doviz', 'birikim'].includes(a.type) || a.saving;

/* ---------- Kart ödemeleri (otomatik, sanal) ---------- */
function cardDues() {
  const t = T(), def = accs().find(a => a.type === 'vadesiz');
  return accs().filter(a => a.type === 'kk').map(a => ({ a, c: F.card(S, a, t) })).filter(x => x.c.stmtLeft > 0 && x.c.due)
    .map(({ a, c }) => ({ id: 'kk_' + a.id, name: a.name + ' ekstresi', amt: c.stmtLeft, due: c.due, pcat: 'Kredi kartı son ödeme', cardId: a.id, acc: a.payAcc || (def && def.id), active: 1, freq: 'tek', virtual: 1, remind: [7, 3, 1, 0], min: c.minLeft }));
}
const allPays = () => live('pay').filter(p => p.active).concat(cardDues());
const reminders = () => F.reminders({ pay: allPays() }, T());

/* ===================== Grafik ===================== */
const charts = [];
const cssColor = v => { const p = document.createElement('i'); p.style.color = 'var(' + v + ')'; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
function chart(id, cfg) {
  const el = document.getElementById(id); if (!el) return;
  if (!window.Chart) { el.parentElement.innerHTML = '<p class="empty">Grafik kütüphanesi yüklenemedi.</p>'; return; }
  const mut = cssColor('--mut'), ln = cssColor('--ln');
  Chart.defaults.font.family = 'Inter, system-ui, sans-serif'; Chart.defaults.color = mut; Chart.defaults.borderColor = ln;
  cfg.options = cfg.options || {};
  cfg.options.responsive = true; cfg.options.maintainAspectRatio = false;
  cfg.options.animation = matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 300 };
  cfg.options.plugins = Object.assign({ legend: { labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: c => (c.dataset.label ? c.dataset.label + ': ' : (c.label ? c.label + ': ' : '')) + (c.dataset.pct ? pctTxt(c.raw) : F.fmt(Math.round(c.raw * 100))) } } }, cfg.options.plugins || {});
  if (cfg.type !== 'doughnut') {
    cfg.options.scales = cfg.options.scales || {};
    cfg.options.scales.y = Object.assign({ ticks: { callback: v => short(v) }, grid: { color: ln } }, cfg.options.scales.y || {});
    cfg.options.scales.x = Object.assign({ grid: { display: false } }, cfg.options.scales.x || {});
  }
  charts.push(new Chart(el, cfg));
}
const short = v => { const a = Math.abs(v); return (a >= 1e6 ? (v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' Mn' : a >= 1e3 ? (v / 1e3).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' B' : v.toLocaleString('tr-TR')) + ' ₺'; };
const tl = k => k / 100; // grafikte gösterim için (yalnızca çizim)

/* ===================== Bileşenler ===================== */
const KIND = { gelir: 'Gelir', gider: 'Gider', transfer: 'Transfer', duzeltme: 'Bakiye düzeltme', borc_al: 'Borç alındı', borc_odeme: 'Borç ödemesi', yatirim_al: 'Yatırım alımı', yatirim_sat: 'Yatırım satışı', alacak_ver: 'Verilen borç (alacak)', alacak_tahsil: 'Alacak tahsilatı' };
function txAmt(t, accId) {
  if ((t.kind === 'yatirim_al' || t.kind === 'yatirim_sat') && !t.acc) return `<span class="mut">${mfmt(t.amt)} (devir)</span>`;
  if (t.kind === 'gelir' || t.kind === 'borc_al' || t.kind === 'yatirim_sat' || t.kind === 'alacak_tahsil') return `<span class="pos">+${mfmt(t.amt, accOf(t.acc)?.cur)}</span>`;
  if (t.kind === 'gider' || t.kind === 'borc_odeme' || t.kind === 'yatirim_al' || t.kind === 'alacak_ver') return `<span class="neg">-${mfmt(t.amt, accOf(t.acc)?.cur)}</span>`;
  if (t.kind === 'duzeltme') return `<span class="${sgn(t.amt)}">${F.fmt(t.amt, accOf(t.acc)?.cur, { sign: 1 })}</span>`;
  if (t.kind === 'transfer') {
    if (accId === t.to) return `<span class="pos">+${mfmt(t.amt2 ?? t.amt, accOf(t.to)?.cur)}</span>`;
    if (accId === t.acc) return `<span class="neg">-${mfmt(t.amt, accOf(t.acc)?.cur)}</span>`;
    return `<span class="mut">${mfmt(t.amt, accOf(t.acc)?.cur)}</span>`;
  }
  return '';
}
function txTitle(t) {
  if (t.desc) return t.desc;
  if (t.kind === 'transfer') return accName(t.acc) + ' → ' + accName(t.to);
  if (t.kind === 'gelir' || t.kind === 'gider') return t.sub || catName(t.cat);
  return KIND[t.kind];
}
function txSub(t) {
  const parts = [F.fmtDate(t.date) + (t.time ? ' ' + t.time : '')];
  if (t.kind === 'transfer') parts.push(t.cardPay ? 'Kart ödemesi' : 'Transfer', accName(t.acc) + ' → ' + accName(t.to));
  else if (t.kind === 'borc_odeme') parts.push('Ana para ' + M(t.principal || 0) + ' · faiz ' + M((t.interest || 0) + (t.tax || 0)), accName(t.acc));
  else if (t.kind === 'gelir' || t.kind === 'gider') parts.push(catName(t.cat) + (t.sub && t.desc ? ' / ' + t.sub : ''), accName(t.acc));
  else parts.push(KIND[t.kind], accName(t.acc));
  if (t.rule) parts.push('düzenli'); if (t.payId) parts.push('ödeme planı');
  return parts.map(esc).join(' · ') + (t.tags && t.tags.length ? ' ' + t.tags.map(g => `<span class="tag">#${esc(g)}</span>`).join(' ') : '') + (t.sample ? ' <span class="tag">örnek</span>' : '');
}
function txList(arr, accId, limit) {
  arr = arr.slice().sort(txCmp);
  const more = limit && arr.length > limit; if (limit) arr = arr.slice(0, limit);
  if (!arr.length) return '<p class="empty">Kayıt yok.</p>';
  return '<div class="list">' + arr.map(t => `<div class="it click" data-act="editTx" data-id="${esc(t.id)}" tabindex="0" role="button">
    <span class="dot" style="background:${t.kind === 'gider' ? catColor(t.cat) : t.kind === 'gelir' ? 'var(--pos)' : 'var(--mut)'}"></span>
    <div class="fill"><div class="t">${esc(txTitle(t))}</div><div class="s">${txSub(t)}</div></div><div class="a">${txAmt(t, accId)}</div></div>`).join('') + '</div>' + (more ? `<p class="note">${arr.length} kayıttan ilki gösteriliyor.</p>` : '');
}
const txCmp = (a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.time || '') !== (b.time || '') ? ((a.time || '') < (b.time || '') ? 1 : -1) : ((b.ts || 0) - (a.ts || 0));
const kv = (k, v, cls = '') => `<div class="kv"><span>${esc(k)}</span><span class="${cls}">${v}</span></div>`;
const bar = (pct, cls = '') => `<div class="bar"><i class="${cls}" style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;
const card = (title, body, cls = 'c12', extra = '') => `<section class="card ${cls}"><h2>${title}${extra ? '<span>' + extra + '</span>' : ''}</h2>${body}</section>`;

/* ===================== Form motoru ===================== */
const dlg = $('#dlg');
let FORM = null;
function openForm(cfg) {
  const v = {}; for (const f of cfg.fields) if (f.id) v[f.id] = f.val ?? (f.t === 'check' ? false : f.t === 'chips' ? [] : '');
  Object.assign(v, cfg.data || {});
  const touched = {};
  FORM = { cfg, v, touched };
  dlg.dataset.kind = cfg.kind || '';
  const fh = f => {
    if (f.t === 'info') return `<div class="full note" data-f="${f.key || ''}">${typeof f.html === 'function' ? f.html(v) : f.html}</div>`;
    const id = 'f_' + f.id, cls = 'fl' + (f.full ? ' full' : '') + (f.t === 'check' ? ' chk' : '') + (f.big ? ' amt' : '');
    let inp;
    if (f.t === 'select') inp = `<select id="${id}">${(typeof f.o === 'function' ? f.o(v) : f.o).map(([a, b]) => opt(a, b, v[f.id])).join('')}</select>`;
    else if (f.t === 'textarea') inp = `<textarea id="${id}">${esc(v[f.id])}</textarea>`;
    else if (f.t === 'check') return `<div class="${cls}" data-f="${f.id}"><label><input type="checkbox" id="${id}"${v[f.id] ? ' checked' : ''}> ${esc(f.l)}</label>${f.h ? `<div class="hint">${esc(f.h)}</div>` : ''}</div>`;
    else if (f.t === 'chips') inp = `<div class="chips" id="${id}">${f.o.map(([a, b]) => `<label><input type="checkbox" value="${esc(a)}"${(v[f.id] || []).map(String).includes(String(a)) ? ' checked' : ''}> ${esc(b)}</label>`).join('')}</div>`;
    else {
      const type = f.t === 'date' ? 'date' : f.t === 'time' ? 'time' : f.t === 'int' ? 'number' : 'text';
      const im = f.t === 'money' || f.t === 'dec' ? ' inputmode="decimal"' : f.t === 'int' ? ' inputmode="numeric"' : '';
      inp = `<input id="${id}" type="${type}"${im} value="${esc(v[f.id])}"${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}${f.list ? ` list="${id}_l"` : ''} autocomplete="off">${f.list ? `<datalist id="${id}_l">${f.list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
    }
    return `<div class="${cls}" data-f="${f.id}"><label for="${id}">${esc(f.l)}${f.req ? '' : ' <span class="mut">(isteğe bağlı)</span>'}</label>${inp}${f.h ? `<div class="hint">${esc(f.h)}</div>` : ''}</div>`;
  };
  dlg.innerHTML = `<form method="dialog" id="frm" novalidate><div class="mh"><h3>${esc(cfg.title)}</h3><button type="button" class="btn ghost sm" data-x aria-label="Kapat">✕</button></div>
    <div class="mb">${cfg.fields.map(fh).join('')}<div class="err" id="ferr" role="alert"></div></div>
    <div class="mf">${cfg.onDelete ? '<button type="button" class="btn dng l" data-del>Sil</button>' : ''}${(cfg.extraBtns || []).map((b, i) => `<button type="button" class="btn" data-xb="${i}">${esc(b.t)}</button>`).join('')}<button type="button" class="btn" data-x>Vazgeç</button><button class="btn pri" type="submit">${esc(cfg.ok || 'Kaydet')}</button></div></form>`;
  const read = f => { const el = $('#f_' + f.id); if (!el) return v[f.id]; if (f.t === 'check') return el.checked; if (f.t === 'chips') return [...el.querySelectorAll('input:checked')].map(i => i.value); return el.value; };
  const setV = (id, val) => {
    v[id] = val; const f = cfg.fields.find(x => x.id === id), el = $('#f_' + id); if (!el) return;
    if (f.t === 'check') el.checked = !!val; else if (f.t !== 'chips') { sync(); el.value = val; }
  };
  const sync = () => {
    for (const f of cfg.fields) {
      const w = dlg.querySelector(`[data-f="${f.id || f.key}"]`); if (!w) continue;
      w.hidden = !!(f.show && !f.show(v));
      if (f.t === 'select' && typeof f.o === 'function') {
        const el = $('#f_' + f.id), o = f.o(v), cur = el.value, html = o.map(([a, b]) => opt(a, b, cur)).join('');
        if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; if (!o.some(([a]) => String(a) === cur)) { el.value = o[0] ? o[0][0] : ''; } v[f.id] = el.value; }
      }
      if (f.t === 'info' && typeof f.html === 'function') w.innerHTML = f.html(v);
    }
  };
  FORM.sync = sync; FORM.setV = setV;
  const frm = $('#frm');
  frm.addEventListener('input', e => {
    const f = cfg.fields.find(x => x.id && ('f_' + x.id === e.target.id || e.target.closest('#f_' + x.id))); if (!f) return;
    v[f.id] = read(f); touched[f.id] = 1; cfg.onInput && cfg.onInput(v, setV, f.id, touched); sync();
  });
  frm.addEventListener('focusout', e => {
    const f = cfg.fields.find(x => 'f_' + x.id === e.target.id); if (!f || f.t !== 'money') return;
    const k = money(e.target.value); if (!Number.isNaN(k) && e.target.value.trim()) { e.target.value = F.fmtNum(k).replace(/^/, k < 0 ? '-' : ''); v[f.id] = e.target.value; }
  });
  frm.addEventListener('click', async e => {
    if (e.target.closest('[data-x]')) { dlg.close(); return; }
    if (e.target.closest('[data-del]')) { if (await confirmBox('Bu kayıt silinsin mi?', 'Silinen kayıtlar Ayarlar › Çöp kutusundan geri yüklenebilir.', 'Sil')) { dlg.close(); cfg.onDelete(v); } return; }
    const xb = e.target.closest('[data-xb]'); if (xb) { cfg.extraBtns[+xb.dataset.xb].fn(v); }
    const cb = e.target.closest('[data-cb]'); if (cb && cfg.cb && cfg.cb[cb.dataset.cb]) cfg.cb[cb.dataset.cb](v, setV, cb);
  });
  frm.addEventListener('submit', async e => {
    e.preventDefault();
    for (const f of cfg.fields) if (f.id && f.t !== 'info') v[f.id] = read(f);
    const err = validate(cfg.fields, v) || (cfg.check && cfg.check(v));
    if (err) { $('#ferr').textContent = err; return; }
    const r = await cfg.onSave(v);
    if (typeof r === 'string') { $('#ferr').textContent = r; return; }
    if (r !== false) { dlg.close(); changed(); }
  });
  for (const f of cfg.fields) if (f.t === 'select' && (v[f.id] === '' || v[f.id] == null)) { const el = $('#f_' + f.id); if (el && el.value) v[f.id] = el.value; }
  sync();
  if (!dlg.open) dlg.showModal();
  const first = dlg.querySelector('.mb input:not([type=checkbox]),.mb select'); if (first && matchMedia('(pointer:fine)').matches) first.focus();
}
function validate(fields, v) {
  for (const f of fields) {
    if (!f.id || f.t === 'info') continue;
    const w = dlg.querySelector(`[data-f="${f.id}"]`); if (w && w.hidden) continue;
    const val = v[f.id];
    if (f.req && (val === '' || val === null || val === undefined)) return `“${f.l}” alanı zorunlu.`;
    if (f.t === 'money' && val !== '' && Number.isNaN(money(val))) return `“${f.l}” geçerli bir tutar değil (örnek: 1.250,50).`;
    if (f.t === 'money' && f.req && money(val) <= 0 && !f.allowNeg) return `“${f.l}” sıfırdan büyük olmalı.`;
    if (f.t === 'dec' && val !== '' && Number.isNaN(F.dec(val, 6))) return `“${f.l}” geçerli bir sayı değil.`;
    if (f.t === 'date' && val && !/^\d{4}-\d{2}-\d{2}$/.test(val)) return `“${f.l}” geçerli bir tarih değil.`;
  }
  return '';
}
function confirmBox(title, text, ok = 'Onayla') {
  return new Promise(res => {
    let d = $('#cfm'); if (!d) { d = document.createElement('dialog'); d.id = 'cfm'; document.body.appendChild(d); }
    d.innerHTML = `<div class="mh"><h3>${esc(title)}</h3></div><div class="mb"><p class="full" style="margin:0">${esc(text || '')}</p></div><div class="mf"><button class="btn" data-r="0">Vazgeç</button><button class="btn pri" data-r="1">${esc(ok)}</button></div>`;
    d.onclick = e => { const b = e.target.closest('[data-r]'); if (b) { d.close(); res(b.dataset.r === '1'); } };
    d.oncancel = () => res(false);
    d.showModal();
  });
}
let toastT = 0;
function toast(msg, undo) {
  const el = $('#toast'); el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Geri al</button>' : ''}`; el.hidden = false;
  if (undo) el.querySelector('button').onclick = () => { undo(); el.hidden = true; changed(); };
  clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, undo ? 7000 : 3500);
}

/* ===================== İşlem formları ===================== */
const METHODS = ['Banka kartı', 'Kredi kartı', 'Nakit', 'Havale / EFT', 'Otomatik ödeme', 'Diğer'];
const catOpts = type => F.cats(S, type).map(c => [c.id, c.name]);
const subOpts = cat => { const c = F.cats(S, 'gider').find(c => c.id === cat); return [['', '— Alt kategori yok —']].concat((c ? c.subs : []).map(s => [s, s])); };
const freqOpts = (none = 'Tek seferlik') => [['', none]].concat(Object.entries(F.FREQ));
function txForm(kind, t = null, preset = {}) {
  const old = t ? { ...t } : null, d = t || { kind, date: T(), ...preset };
  const a0 = accs()[0];
  if (!accs().length) { toast('Önce bir hesap ekleyin.'); return accForm(); }
  const cur = id => (accOf(id) || {}).cur || 'TRY';
  const lastOf = !t && !preset.cat ? live('tx').filter(x => x.kind === kind && !x.sample).sort((a, b) => (a.ts || 0) - (b.ts || 0)).pop() : null;
  const now = new Date(), hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const data = { ...d, amt: d.amt ? F.fmtNum(d.amt) : '', amt2: d.amt2 ? F.fmtNum(d.amt2) : '', acc: d.acc || (lastOf && accOf(lastOf.acc) && !accOf(lastOf.acc).del ? lastOf.acc : null) || (kind === 'gider' ? (accs().find(a => a.type === 'vadesiz') || a0).id : a0.id), freq: '', every: '30', time: t ? (t.time || '') : (preset.time ?? hhmm), tags: (d.tags || []).join(', ') };
  if (lastOf && !preset.cat && !d.cat) { data.cat = lastOf.cat; data.sub = lastOf.sub || ''; }
  if (kind === 'duzeltme') data.amt = d.amt ? F.fmt(d.amt, 'TRY', { sign: 1 }).replace(' ₺', '') : '';
  const accList = (filt) => () => accs().filter(filt || (() => true)).map(a => [a.id, a.name + (a.cur !== 'TRY' ? ' (' + a.cur + ')' : '')]);
  let fields;
  if (kind === 'gelir' || kind === 'gider') {
    fields = [
      { id: 'amt', l: 'Tutar (₺)', t: 'money', req: 1, ph: '0,00', big: 1, full: 1 },
      { id: 'desc', l: kind === 'gelir' ? 'Gelir adı' : 'Açıklama / işletme', t: 'text', ph: kind === 'gelir' ? 'Aralık maaşı' : 'Örn. Shell, Migros' },
      { id: 'cat', l: 'Kategori', t: 'select', o: catOpts(kind), req: 1 },
      kind === 'gider' ? { id: 'sub', l: 'Alt kategori', t: 'select', o: v => subOpts(v.cat) } : { id: 'sub', t: 'info', html: '', key: 'x' },
      { id: 'date', l: 'Tarih', t: 'date', req: 1 },
      { id: 'time', l: 'Saat', t: 'time' },
      { id: 'acc', l: kind === 'gelir' ? 'Yatırıldığı hesap' : 'Harcamanın yapıldığı hesap / kart', t: 'select', o: accList(kind === 'gelir' ? a => a.type !== 'kk' : null), req: 1 },
      kind === 'gider' ? { id: 'method', l: 'Ödeme yöntemi', t: 'select', o: [['', '—']].concat(METHODS.map(m => [m, m])) } : { t: 'info', html: '', key: 'y' },
      kind === 'gider' ? { id: 'inst', l: 'Taksit sayısı', t: 'int', show: v => (accOf(v.acc) || {}).type === 'kk', h: 'Peşin alışverişte boş bırakın. Taksitler sonraki ekstrelere bölünerek yansır.' } : { t: 'info', html: '', key: 'y2' },
      { id: 'tlv', l: 'TL karşılığı', t: 'money', show: v => cur(v.acc) !== 'TRY', h: 'Raporlarda kullanılacak tutar. Boş bırakılırsa güncel kurla hesaplanır.' },
      { id: 'tags', l: 'Etiketler (virgülle ayırın)', t: 'text', list: allTags(), ph: 'Örn. tatil, iş' },
      { id: 'note', l: 'Not', t: 'textarea', full: 1 },
      { t: 'info', key: 'doc', html: v => docBox(v, kind) },
      !t ? { id: 'freq', l: 'Tekrar', t: 'select', o: freqOpts(), h: 'Seçilirse bu kayıt düzenli olarak otomatik oluşturulur.' } : { t: 'info', key: 'z0', html: '' },
      !t ? { id: 'every', l: 'Kaç günde bir?', t: 'int', show: v => v.freq === 'ozel' } : { t: 'info', key: 'z1', html: '' },
      { t: 'info', key: 'sum', html: v => txSummary(kind, v, t) },
      t ? { t: 'info', key: 'z2', html: '' } : { t: 'info', key: 'z', html: d.rule ? 'Bu kayıt düzenli bir kuraldan oluştu. Kuralı ' + (kind === 'gelir' ? 'Gelirler' : 'Giderler') + ' › Düzenli kayıtlar bölümünden değiştirebilirsiniz.' : '' },
    ];
  } else if (kind === 'transfer') {
    fields = [
      { id: 'amt', l: 'Tutar (₺)', t: 'money', req: 1, big: 1, full: 1 },
      { id: 'date', l: 'Tarih', t: 'date', req: 1 },
      { id: 'time', l: 'Saat', t: 'time' },
      { id: 'acc', l: 'Gönderen hesap', t: 'select', o: accList(), req: 1 },
      { id: 'to', l: 'Alan hesap / kart', t: 'select', o: v => accList(a => a.id !== v.acc)(), req: 1 },
      { id: 'amt2', l: 'Alan hesaba geçen tutar', t: 'money', show: v => cur(v.acc) !== cur(v.to), h: 'Farklı para birimleri arasında transferde girin.' },
      { id: 'desc', l: 'Açıklama', t: 'text', full: 1 },
      { id: 'tags', l: 'Etiketler (virgülle ayırın)', t: 'text', list: allTags(), full: 1 },
      { t: 'info', key: 'i', html: 'Transferler gelir veya gider sayılmaz; toplam varlık değişmez. Kredi kartına transfer, kart borcunu kapatır.' },
      { t: 'info', key: 'sum', html: v => txSummary(kind, v, t) },
    ];
  } else if (kind === 'duzeltme') {
    fields = [
      { id: 'acc', l: 'Hesap', t: 'select', o: accList(), req: 1 },
      { id: 'amt', l: 'Düzeltme tutarı (+/-)', t: 'money', req: 1, allowNeg: 1 },
      { id: 'date', l: 'Tarih', t: 'date', req: 1 },
      { id: 'desc', l: 'Düzeltme nedeni', t: 'text', req: 1, full: 1 },
    ];
  } else return;
  openForm({
    kind,
    title: (t ? 'Düzenle: ' : '') + (kind === 'gelir' ? 'Gelir' : kind === 'gider' ? 'Gider' : kind === 'transfer' ? 'Transfer' : 'Bakiye düzeltmesi') + (t ? '' : ' ekle'),
    fields, data,
    onInput: (v, set, id, touched) => {
      if (id === 'desc' && !t && !touched.cat) { const s = F.suggestCat(S, v.desc, kind); if (s && F.cats(S, kind).some(c => c.id === s.cat)) { set('cat', s.cat); FORM.sync(); if (kind === 'gider') set('sub', s.sub); } }
      if (id === 'acc' && kind === 'gider' && !touched.method) { const a = accOf(v.acc); set('method', a && a.type === 'kk' ? 'Kredi kartı' : a && a.type === 'nakit' ? 'Nakit' : 'Banka kartı'); }
    },
    cb: typeof txCallbacks === 'function' ? txCallbacks(kind) : null,
    onDelete: t ? () => delTx(t) : null,
    extraBtns: t && (kind === 'gelir' || kind === 'gider') ? [{ t: 'Kopyala', fn: () => { dlg.close(); ACT.txCopy({ dataset: { id: t.id } }); } }] : null,
    onSave: async v => {
      const o = { ...(t || {}), id: t ? t.id : F.uid('t'), kind, date: v.date, acc: v.acc, desc: (v.desc || '').trim(), amt: money(v.amt) };
      if (v.time !== undefined) { if (v.time) o.time = v.time; else delete o.time; }
      if (v.tags !== undefined) { const tg = parseTags(v.tags); if (tg.length) o.tags = tg; else delete o.tags; }
      if (!t) o.ts = Date.now();
      if (kind === 'gelir' || kind === 'gider') {
        Object.assign(o, { cat: v.cat, sub: kind === 'gider' ? v.sub : '', method: v.method || '', note: v.note || '' });
        const ni = parseInt(v.inst, 10); if (kind === 'gider' && (accOf(v.acc) || {}).type === 'kk' && ni > 1) o.inst = Math.min(60, ni); else delete o.inst;
        if (v.doc) o.doc = v.doc; else delete o.doc;
        const c = cur(v.acc); delete o.tl;
        if (c !== 'TRY') { const x = v.tlv ? money(v.tlv) : F.toTRY(o.amt, c, rates()); if (x === null) return 'Bu para birimi için kur tanımlı değil. Ayarlar › Kurlar bölümünden girin veya TL karşılığını yazın.'; o.tl = x; }
      }
      if (kind === 'transfer') { o.to = v.to; o.amt2 = cur(v.acc) !== cur(v.to) ? money(v.amt2) : undefined; if (o.amt2 === undefined || Number.isNaN(o.amt2)) delete o.amt2; if (cur(v.acc) !== cur(v.to) && !o.amt2) return 'Alan hesaba geçen tutarı girin.'; o.cardPay = accOf(v.to)?.type === 'kk' ? 1 : undefined; if (!o.cardPay) delete o.cardPay; }
      const dup = F.findDuplicate(S, o);
      if (dup && !(await confirmBox('Benzer bir kayıt var', `${F.fmtDate(dup.date)} tarihli, aynı tutar ve hesapla “${txTitle(dup)}” kaydı zaten mevcut. Yine de kaydedilsin mi?`, 'Yine de kaydet'))) return false;
      putTx(o, old);
      if (!t && v.freq) {
        const every = Math.max(1, parseInt(v.every, 10) || 30);
        const r = { id: F.uid('r'), kind, name: o.desc || catName(o.cat), amt: o.amt, acc: o.acc, cat: o.cat, sub: o.sub || '', method: o.method || '', freq: v.freq, every: v.freq === 'ozel' ? every : undefined, day: +o.date.slice(8), next: F.next(o.date, v.freq, +o.date.slice(8), every), active: 1 };
        if (r.every === undefined) delete r.every;
        put('rule', r); toast('Kayıt ve düzenli kural eklendi.');
      } else toast(t ? 'Kayıt güncellendi.' : 'Kayıt eklendi.');
    },
  });
}
const parseTags = s => [...new Set(String(s || '').split(',').map(x => x.trim().toLocaleLowerCase('tr-TR')).filter(Boolean))].slice(0, 12);
const allTags = () => [...new Set(live('tx').flatMap(t => t.tags || []))].sort();
function txSummary(kind, v, t) {
  const a = money(v.amt); if (!a || Number.isNaN(a)) return '';
  const acc = accOf(v.acc); if (!acc) return '';
  const bal = F.balances(S)[acc.id] || 0, old = t && t.acc === acc.id ? (t.kind === 'gelir' ? t.amt : -t.amt) : 0;
  const after = bal - old + (kind === 'gelir' ? a : -a);
  const what = kind === 'transfer' ? `${esc(acc.name)} → ${esc((accOf(v.to) || {}).name || '?')}` : esc(catName(v.cat)) + (v.sub ? ' / ' + esc(v.sub) : '') + (v.desc ? ' · ' + esc(v.desc) : '');
  return `<div class="sumline ${kind}"><b>${kind === 'gelir' ? 'Gelir' : kind === 'gider' ? 'Gider' : 'Transfer'} · ${M(a)}</b><br>${what}<br>${F.fmtDate(v.date)}${v.time ? ' ' + esc(v.time) : ''} · ${esc(acc.name)}: ${mfmt(bal, acc.cur)} → <b>${mfmt(kind === 'transfer' ? bal - a + (t && t.kind === 'transfer' && t.acc === acc.id ? t.amt : 0) : after, acc.cur)}</b>${kind === 'transfer' ? '<br>Toplam varlık değişmez.' : ''}</div>`;
}
function delTx(t) {
  const o = { ...t, del: Date.now() }; putTx(o);
  toast('Kayıt silindi.', () => { const r = { ...o }; delete r.del; putTx(r); });
  changed();
}
function editTx(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  if (['gelir', 'gider', 'transfer', 'duzeltme'].includes(t.kind)) return txForm(t.kind, t);
  if (t.kind === 'yatirim_al' || t.kind === 'yatirim_sat') return tradeForm(null, t);
  if (t.kind === 'borc_odeme' || t.kind === 'borc_al' || t.kind === 'alacak_ver' || t.kind === 'alacak_tahsil') {
    return openForm({
      title: KIND[t.kind], fields: [{ t: 'info', key: 'i', html: `${F.fmtDate(t.date)} · ${esc(accName(t.acc))}<br>Tutar: <b>${M(t.amt)}</b>` + (t.kind === 'borc_odeme' ? `<br>Ana para ${M(t.principal || 0)}, faiz ${M(t.interest || 0)}, vergi ${M(t.tax || 0)}` : '') + '<br>Bu kaydı düzeltmek için silip yeniden girin.' }],
      ok: 'Tamam', onSave: () => true, onDelete: () => delTx(t),
    });
  }
}

/* ===================== Hesap formu ===================== */
function accForm(a = null) {
  const d = a ? { ...a, open: F.fmtNum(a.open || 0).replace(/^/, (a.open || 0) < 0 ? '-' : ''), limit: a.limit ? F.fmtNum(a.limit) : '', minRate: a.minRate ? F.fmtDec(a.minRate) : '' } : { type: 'vadesiz', cur: 'TRY', opened: T() };
  openForm({
    title: a ? 'Hesabı düzenle' : 'Hesap ekle', data: d,
    fields: [
      { id: 'name', l: 'Hesap adı', t: 'text', req: 1, ph: 'Örn. Maaş hesabı' },
      { id: 'bank', l: 'Banka adı', t: 'text', ph: 'Örn. Ziraat Bankası' },
      { id: 'type', l: 'Hesap türü', t: 'select', o: Object.entries(F.ACCT), req: 1 },
      { id: 'cur', l: 'Para birimi', t: 'select', o: [['TRY', 'Türk lirası (₺)'], ['USD', 'ABD doları'], ['EUR', 'Euro'], ['GBP', 'İngiliz sterlini'], ['XAU', 'Altın (gram)']], req: 1 },
      { id: 'open', l: 'Açılış bakiyesi', t: 'money', h: 'Kredi kartında mevcut borcu eksi olarak girin (örn. -4.500).', allowNeg: 1, show: () => !a },
      { id: 'opened', l: 'Açılış tarihi', t: 'date', show: () => !a },
      { t: 'info', key: 'ob', html: a ? 'Açılış bakiyesi: ' + mfmt(a.open || 0, a.cur) + '. Bakiyeyi değiştirmek için hesap sayfasındaki “Bakiye düzelt” ile tarihli düzeltme kaydı oluşturun.' : '' },
      { id: 'desc', l: 'Açıklama', t: 'textarea', full: 1 },
      { id: 'limit', l: 'Kart limiti', t: 'money', show: v => v.type === 'kk' },
      { id: 'cutDay', l: 'Ekstre kesim günü', t: 'int', show: v => v.type === 'kk' },
      { id: 'dueDay', l: 'Son ödeme günü', t: 'int', show: v => v.type === 'kk' },
      { id: 'minRate', l: 'Asgari ödeme oranı %', t: 'dec', show: v => v.type === 'kk', h: 'Boşsa limit 50.000 ₺ altı %20, üstü %40.' },
      { id: 'payAcc', l: 'Ekstrenin ödeneceği hesap', t: 'select', o: () => [['', '—']].concat(accs().filter(x => x.type !== 'kk').map(x => [x.id, x.name])), show: v => v.type === 'kk' },
      { id: 'saving', l: 'Birikim hesabı olarak say', t: 'check', show: v => !['kk', 'vadeli', 'altin', 'doviz', 'birikim'].includes(v.type) },
      { id: 'archived', l: 'Arşivle (listelerde gizle)', t: 'check', show: () => !!a },
    ],
    onDelete: a ? () => { put('acc', { ...a, del: Date.now() }); toast('Hesap silindi.', () => { const r = { ...a }; delete r.del; put('acc', r); }); UI.accOpen = null; changed(); } : null,
    check: v => { if (v.type === 'kk' && v.cur !== 'TRY') return 'Kredi kartı hesapları TL olmalı.'; if (v.type === 'kk' && (!v.cutDay || !v.dueDay)) return 'Kesim ve son ödeme günlerini girin.'; if (v.cutDay && (v.cutDay < 1 || v.cutDay > 31)) return 'Kesim günü 1-31 arası olmalı.'; },
    onSave: v => {
      const o = { ...(a || {}), id: a ? a.id : F.uid('a'), name: v.name.trim(), bank: v.bank || '', type: v.type, cur: v.cur, open: a ? (a.open || 0) : v.open ? money(v.open) : 0, opened: a ? (a.opened || '') : v.opened || '', saving: !!v.saving, archived: !!v.archived, desc: v.desc || '' };
      if (v.type === 'kk') Object.assign(o, { limit: money(v.limit || '0') || 0, cutDay: +v.cutDay, dueDay: +v.dueDay, minRate: v.minRate ? F.dec(v.minRate, 6) : undefined, payAcc: v.payAcc || '' });
      if (o.minRate === undefined) delete o.minRate;
      put('acc', o); toast(a ? 'Hesap güncellendi.' : 'Hesap eklendi.');
    },
  });
}
function adjustForm(a) {
  const bal = F.balances(S)[a.id] || 0;
  openForm({
    title: 'Bakiye düzeltme: ' + a.name, data: { target: F.fmtNum(bal).replace(/^/, bal < 0 ? '-' : ''), date: T() },
    fields: [
      { t: 'info', key: 'i', html: 'Uygulamadaki bakiye: <b>' + mfmt(bal, a.cur) + '</b>. Gerçek bakiyeyi girin; aradaki fark, nedeniyle birlikte düzeltme kaydı olarak işlenir ve gelir/gider sayılmaz.' },
      { id: 'target', l: 'Gerçek bakiye', t: 'money', req: 1, allowNeg: 1 },
      { id: 'date', l: 'Tarih', t: 'date', req: 1 },
      { id: 'desc', l: 'Düzeltme nedeni', t: 'text', req: 1, full: 1, ph: 'Örn. Banka ekstresi ile mutabakat' },
    ],
    onSave: v => {
      const diff = money(v.target) - (F.balances(S, v.date)[a.id] || 0);
      if (!diff) return 'Bakiye zaten bu tutarda.';
      putTx({ id: F.uid('t'), kind: 'duzeltme', acc: a.id, amt: diff, date: v.date, desc: v.desc.trim(), ts: Date.now() });
      toast('Düzeltme kaydedildi: ' + F.fmt(diff, a.cur, { sign: 1 }));
    },
  });
}

/* ===================== Düzenli kayıt formu ===================== */
function ruleForm(kind, r = null) {
  const d = r ? { ...r, amt: F.fmtNum(r.amt) } : { kind, next: T(), freq: 'aylik', acc: (accs()[0] || {}).id };
  openForm({
    title: (r ? 'Düzenli kaydı düzenle' : 'Düzenli ' + (kind === 'gelir' ? 'gelir' : 'gider') + ' ekle'), data: d,
    fields: [
      { id: 'name', l: 'Ad', t: 'text', req: 1, ph: kind === 'gelir' ? 'Maaş' : 'Netflix' },
      { id: 'amt', l: 'Tutar', t: 'money', req: 1 },
      { id: 'cat', l: 'Kategori', t: 'select', o: catOpts(kind), req: 1 },
      kind === 'gider' ? { id: 'sub', l: 'Alt kategori', t: 'select', o: v => subOpts(v.cat) } : { t: 'info', key: 'x', html: '' },
      { id: 'acc', l: 'Hesap', t: 'select', o: () => accs().map(a => [a.id, a.name]), req: 1 },
      { id: 'freq', l: 'Sıklık', t: 'select', o: Object.entries(F.FREQ), req: 1 },
      { id: 'every', l: 'Kaç günde bir?', t: 'int', show: v => v.freq === 'ozel' },
      { id: 'next', l: 'Sonraki tarih', t: 'date', req: 1, h: 'Bu tarih geldiğinde kayıt otomatik oluşturulur.' },
      { id: 'end', l: 'Bitiş tarihi', t: 'date' },
      { id: 'active', l: 'Etkin', t: 'check', val: true },
    ],
    onDelete: r ? () => { put('rule', { ...r, del: Date.now(), active: 0 }); changed(); } : null,
    onSave: v => {
      put('rule', { ...(r || {}), id: r ? r.id : F.uid('r'), kind, name: v.name.trim(), amt: money(v.amt), cat: v.cat, sub: v.sub || '', acc: v.acc, freq: v.freq, every: v.freq === 'ozel' ? Math.max(1, parseInt(v.every, 10) || 30) : null, day: +v.next.slice(8), next: v.next, end: v.end || '', active: v.active ? 1 : 0 });
      runRecurring();
    },
  });
}
function rulesBlock(kind) {
  const rs = live('rule').filter(r => r.kind === kind);
  return card('Düzenli ' + (kind === 'gelir' ? 'gelirler' : 'giderler'), (rs.length ? '<div class="list">' + rs.map(r => `<div class="it click" data-act="rule" data-id="${esc(r.id)}" tabindex="0" role="button"><div class="fill"><div class="t">${esc(r.name)}${r.active ? '' : ' <span class="tag">durduruldu</span>'}</div><div class="s">${esc(F.freqName(r.freq, r.every))} · sonraki ${F.fmtDate(r.next)} · ${esc(accName(r.acc))}</div></div><div class="a ${kind === 'gelir' ? 'pos' : 'neg'}">${M(r.amt)}</div></div>`).join('') + '</div>' : '<p class="empty">Düzenli kayıt yok. Örneğin her ayın 15’inde maaş otomatik eklenebilir.</p>'), 'c12', `<button class="btn sm" data-act="newRule" data-k="${kind}">+ Düzenli ${kind}</button>`);
}

/* ===================== Ödeme formları ===================== */
const PAYCATS = Object.keys(F.PAYCAT);
function payForm(p = null, preset = {}) {
  const d = p ? { ...p, amt: F.fmtNum(p.amt), remind: (p.remind || F.DEF_REMIND).map(String) } : { due: T(), freq: 'aylik', pcat: 'Elektrik', remind: (S.set.remindDef || [7, 3, 1, 0]).map(String), acc: (accs().find(a => a.type === 'vadesiz') || accs()[0] || {}).id, ...preset };
  if (!d.cat) { const m = F.PAYCAT[d.pcat] || []; d.cat = m[0] || 'diger'; d.sub = m[1] || ''; }
  openForm({
    title: p ? 'Ödemeyi düzenle' : 'Ödeme ekle', data: d,
    fields: [
      { id: 'name', l: 'Ödeme adı', t: 'text', req: 1, ph: 'Örn. Elektrik faturası' },
      { id: 'amt', l: 'Tutar', t: 'money', req: 1, h: 'Fatura gibi değişken tutarlarda tahmini tutarı girin; öderken düzeltebilirsiniz.' },
      { id: 'due', l: 'Son ödeme tarihi', t: 'date', req: 1 },
      { id: 'pcat', l: 'Ödeme kategorisi', t: 'select', o: PAYCATS.map(x => [x, x]), req: 1 },
      { id: 'debtId', l: 'Kredi / borç', t: 'select', o: () => [['', '— Seçin —']].concat(live('debt').map(x => [x.id, x.name])), show: v => v.pcat === 'Kredi taksiti' },
      { id: 'cardId', l: 'Kredi kartı', t: 'select', o: () => accs().filter(a => a.type === 'kk').map(a => [a.id, a.name]), show: v => v.pcat === 'Kredi kartı son ödeme' },
      { id: 'cat', l: 'Gider kategorisi', t: 'select', o: catOpts('gider'), show: v => !['Kredi taksiti', 'Kredi kartı son ödeme'].includes(v.pcat) },
      { id: 'sub', l: 'Alt kategori', t: 'select', o: v => subOpts(v.cat), show: v => !['Kredi taksiti', 'Kredi kartı son ödeme'].includes(v.pcat) },
      { id: 'acc', l: 'Ödeneceği hesap', t: 'select', o: () => accs().map(a => [a.id, a.name]), req: 1 },
      { id: 'freq', l: 'Tekrarlama', t: 'select', o: [['tek', 'Tek seferlik']].concat(Object.entries(F.FREQ)), req: 1 },
      { id: 'every', l: 'Kaç günde bir?', t: 'int', show: v => v.freq === 'ozel' },
      { id: 'remind', l: 'Hatırlatma', t: 'chips', o: [['7', '7 gün önce'], ['3', '3 gün önce'], ['1', '1 gün önce'], ['0', 'Ödeme günü']], full: 1 },
      { id: 'desc', l: 'Açıklama', t: 'textarea', full: 1 },
      { t: 'info', key: 'kk', html: v => v.pcat === 'Kredi kartı son ödeme' ? 'Not: Kart ekstreleri, kesim gününe göre zaten otomatik olarak yaklaşan ödemelerde görünür. Ayrıca eklemeniz gerekmez.' : '' },
    ],
    onInput: (v, set, id) => { if (id === 'pcat') { const m = F.PAYCAT[v.pcat]; if (m && m[0]) { set('cat', m[0]); FORM.sync(); set('sub', m[1]); } if (!v.name) set('name', v.pcat); } },
    check: v => (v.pcat === 'Kredi taksiti' && !v.debtId) ? 'Taksitin ait olduğu krediyi seçin (önce Borçlar bölümünden ekleyin).' : (v.pcat === 'Kredi kartı son ödeme' && !v.cardId) ? 'Kartı seçin.' : '',
    onDelete: p ? () => { put('pay', { ...p, del: Date.now() }); toast('Ödeme silindi.', () => { const r = { ...p }; delete r.del; put('pay', r); }); changed(); } : null,
    onSave: v => {
      put('pay', { ...(p || {}), id: p ? p.id : F.uid('p'), name: v.name.trim(), amt: money(v.amt), due: v.due, day: +v.due.slice(8), pcat: v.pcat, debtId: v.pcat === 'Kredi taksiti' ? v.debtId : '', cardId: v.pcat === 'Kredi kartı son ödeme' ? v.cardId : '', cat: v.cat || '', sub: v.sub || '', acc: v.acc, freq: v.freq, every: v.freq === 'ozel' ? Math.max(1, parseInt(v.every, 10) || 30) : null, remind: (v.remind || []).map(Number), desc: v.desc || '', active: 1 });
      toast(p ? 'Ödeme güncellendi.' : 'Ödeme eklendi.');
    },
  });
}
function payDone(p) {
  const kind = p.cardId ? 'kart' : p.debtId ? 'borc' : 'gider';
  const debt = kind === 'borc' ? S.debt.find(d => d.id === p.debtId) : null;
  const txId = p.virtual ? 'kk_' + p.cardId + '_' + p.due : 'p_' + p.id + '_' + p.due;
  if (S.tx.some(t => t.id === txId && !t.del)) { toast('Bu ödeme zaten işlenmiş.'); return; }
  const fields = [
    { t: 'info', key: 'i', html: `<b>${esc(p.name)}</b> · son ödeme ${F.fmtDate(p.due)}` + (kind === 'kart' ? `<br>Dönem borcu kalan: ${M(p.amt)} · asgari: ${M(p.min || 0)}` : '') },
    { id: 'amt', l: 'Ödenen tutar', t: 'money', req: 1 },
    { id: 'date', l: 'Ödeme tarihi', t: 'date', req: 1 },
    { id: 'acc', l: 'Ödendiği hesap', t: 'select', o: () => accs().filter(a => a.id !== p.cardId).map(a => [a.id, a.name]), req: 1 },
  ];
  if (kind === 'borc' && debt) fields.push({ t: 'info', key: 'sp', html: v => { const sp = F.split(F.debtRemaining(S, debt), debt.rate, debt.taxPct, money(v.amt) || 0); return `Ana para <b>${M(sp.principal)}</b> · faiz <b>${M(sp.interest)}</b> · vergi (KKDF/BSMV) <b>${M(sp.tax)}</b><br>Yalnızca faiz ve vergi gider sayılır; ana para borcu azaltır.`; } });
  fields.push({ t: 'info', key: 'n', html: kind === 'kart' ? 'Kart ekstresi ödemesi transfer olarak işlenir; harcamalar zaten gider yazıldığı için ikinci kez gider oluşmaz.' : kind === 'gider' ? 'Tutar seçilen hesaptan düşülür ve “' + esc(catName(p.cat)) + (p.sub ? ' / ' + esc(p.sub) : '') + '” giderine işlenir.' : '' });
  openForm({
    title: 'Ödendi olarak işaretle', ok: 'Ödendi', data: { amt: F.fmtNum(p.amt), date: T(), acc: p.acc && p.acc !== p.cardId ? p.acc : (accs().find(a => a.type === 'vadesiz') || {}).id },
    fields,
    extraBtns: kind === 'kart' && p.min ? [{ t: 'Asgari tutar', fn: () => FORM.setV('amt', F.fmtNum(p.min)) }] : null,
    onSave: v => {
      const amt = money(v.amt), base = { id: txId, date: v.date, acc: v.acc, payId: p.virtual ? '' : p.id, ts: Date.now() };
      if (kind === 'kart') putTx({ ...base, kind: 'transfer', to: p.cardId, amt, cardPay: 1, desc: p.name });
      else if (kind === 'borc') {
        if (!debt) return 'Bağlı kredi bulunamadı.';
        const sp = F.split(F.debtRemaining(S, debt), debt.rate, debt.taxPct, amt);
        putTx({ ...base, kind: 'borc_odeme', debtId: debt.id, amt: sp.total, principal: sp.principal, interest: sp.interest, tax: sp.tax, desc: p.name });
      } else putTx({ ...base, kind: 'gider', amt, cat: p.cat || 'diger', sub: p.sub || '', desc: p.name, method: 'Otomatik ödeme' });
      if (!p.virtual) {
        if (!p.freq || p.freq === 'tek') put('pay', { ...p, active: 0, paidAt: v.date });
        else put('pay', { ...p, due: F.next(p.due, p.freq, p.day, p.every), last: v.date });
      }
      toast('Ödeme işlendi, hesap bakiyesi güncellendi.');
    },
  });
}

/* ===================== Borç formları ===================== */
const DEBT = { ihtiyac: 'İhtiyaç kredisi', konut: 'Konut kredisi', tasit: 'Taşıt kredisi', sahsi: 'Şahsi borç', taksitli: 'Taksitli alışveriş', diger: 'Diğer borç' };
function debtForm(dbt = null) {
  const d = dbt ? { ...dbt, amount: F.fmtNum(dbt.amount), installment: dbt.installment ? F.fmtNum(dbt.installment) : '', rate: dbt.rate ? F.fmtDec(dbt.rate) : '', taxPct: dbt.taxPct ? F.fmtDec(dbt.taxPct) : '' } : { type: 'ihtiyac', start: T(), taxPct: '30', addPlan: true, acc: (accs().find(a => a.type === 'vadesiz') || {}).id };
  openForm({
    title: dbt ? 'Borcu düzenle' : 'Borç / kredi ekle', data: d,
    fields: [
      { id: 'name', l: 'Ad', t: 'text', req: 1, ph: 'Örn. Ziraat ihtiyaç kredisi' },
      { id: 'person', l: 'Kişi / kurum', t: 'text', ph: 'Örn. Ziraat Bankası, Ali Yılmaz' },
      { id: 'type', l: 'Borç türü', t: 'select', o: Object.entries(DEBT), req: 1 },
      { id: 'amount', l: dbt ? 'Başlangıç ana parası' : 'Kalan ana para (bugün itibarıyla)', t: 'money', req: 1 },
      { id: 'start', l: 'Başlangıç tarihi', t: 'date', req: 1 },
      { id: 'rate', l: 'Aylık faiz oranı %', t: 'dec', h: 'Örn. 3,49. Faizsiz borçlarda boş bırakın.' },
      { id: 'taxPct', l: 'Faiz üzerinden vergi % (KKDF + BSMV)', t: 'dec', h: 'Tüketici kredilerinde genelde 30; konut kredisinde 0.' },
      { id: 'installment', l: 'Aylık taksit', t: 'money' },
      { id: 'term', l: 'Toplam taksit sayısı (vade)', t: 'int' },
      { id: 'paidBefore', l: 'Şimdiye kadar ödenen taksit', t: 'int' },
      { id: 'dueDay', l: 'Taksit ödeme günü', t: 'int' },
      { id: 'acc', l: 'Taksitin ödeneceği hesap', t: 'select', o: () => [['', '—']].concat(accs().filter(a => a.type !== 'kk').map(a => [a.id, a.name])) },
      { id: 'addPlan', l: 'Taksitleri yaklaşan ödemelere ekle', t: 'check', show: () => !dbt },
      { id: 'received', l: 'Kredi tutarı bu hesaba yatırıldı (yeni kredi)', t: 'check', show: () => !dbt, h: 'İşaretlerseniz tutar hesaba eklenir; gelir sayılmaz.' },
      { id: 'note', l: 'Not', t: 'textarea', full: 1 },
    ],
    check: v => v.addPlan && !dbt && (!v.installment || !v.dueDay || !v.acc) ? 'Ödeme planı için taksit, ödeme günü ve hesap gerekli.' : v.received && !v.acc ? 'Yatırılacak hesabı seçin.' : '',
    onDelete: dbt ? () => { put('debt', { ...dbt, del: Date.now() }); live('pay').filter(p => p.debtId === dbt.id).forEach(p => put('pay', { ...p, active: 0 })); changed(); } : null,
    onSave: v => {
      const o = { ...(dbt || {}), id: dbt ? dbt.id : F.uid('d'), name: v.name.trim(), person: (v.person || '').trim(), type: v.type, amount: money(v.amount), start: v.start, rate: v.rate ? F.dec(v.rate, 6) : 0, taxPct: v.taxPct ? F.dec(v.taxPct, 6) : 0, installment: v.installment ? money(v.installment) : 0, term: +v.term || 0, paidBefore: +v.paidBefore || 0, dueDay: +v.dueDay || 0, acc: v.acc || '', note: v.note || '' };
      put('debt', o);
      if (!dbt && v.received) putTx({ id: F.uid('t'), kind: 'borc_al', acc: v.acc, amt: o.amount, debtId: o.id, date: o.start, desc: o.name, ts: Date.now() });
      if (!dbt && v.addPlan) {
        let due = o.start.slice(0, 8) + String(Math.min(o.dueDay, 28)).padStart(2, '0'); due = F.addMonths(due, 0, o.dueDay); if (due < T()) due = F.next(due, 'aylik', o.dueDay); if (due < T()) due = F.next(due, 'aylik', o.dueDay);
        put('pay', { id: F.uid('p'), name: o.name + ' taksiti', amt: o.installment, due, day: o.dueDay, pcat: 'Kredi taksiti', debtId: o.id, acc: o.acc, freq: 'aylik', remind: [7, 3, 1, 0], active: 1 });
      }
      toast(dbt ? 'Borç güncellendi.' : 'Borç eklendi.');
    },
  });
}
function extraPay(dbt) {
  openForm({
    title: 'Ara / erken ödeme: ' + dbt.name, data: { date: T(), acc: dbt.acc },
    fields: [{ id: 'amt', l: 'Ana paraya ödenen tutar', t: 'money', req: 1 }, { id: 'date', l: 'Tarih', t: 'date', req: 1 }, { id: 'acc', l: 'Hesap', t: 'select', o: () => accs().filter(a => a.type !== 'kk').map(a => [a.id, a.name]), req: 1 }, { id: 'fee', l: 'Erken ödeme masrafı', t: 'money' }],
    onSave: v => {
      const amt = money(v.amt), fee = v.fee ? money(v.fee) : 0, rem = F.debtRemaining(S, dbt);
      if (amt > rem) return 'Tutar kalan borçtan (' + M(rem) + ') büyük olamaz.';
      putTx({ id: F.uid('t'), kind: 'borc_odeme', debtId: dbt.id, acc: v.acc, amt: amt + fee, principal: amt, interest: fee, tax: 0, extra: 1, date: v.date, desc: dbt.name + ' ara ödeme', ts: Date.now() });
    },
  });
}

/* ===================== Bütçe / hedef formları ===================== */
function budForm(b = null) {
  openForm({
    title: b ? 'Bütçeyi düzenle' : 'Bütçe ekle', data: b ? { ...b, limit: F.fmtNum(b.limit) } : {},
    fields: [{ id: 'cat', l: 'Kategori', t: 'select', o: catOpts('gider'), req: 1 }, { id: 'sub', l: 'Alt kategori (isteğe bağlı)', t: 'select', o: v => subOpts(v.cat) }, { id: 'limit', l: 'Aylık sınır', t: 'money', req: 1 }],
    onDelete: b ? () => { drop('bud', b.id); changed(); } : null,
    check: v => !b && live('bud').some(x => x.cat === v.cat && (x.sub || '') === (v.sub || '')) ? 'Bu kategori için zaten bütçe var.' : '',
    onSave: v => put('bud', { id: b ? b.id : F.uid('b'), cat: v.cat, sub: v.sub || '', limit: money(v.limit) }),
  });
}
function goalForm(g = null) {
  openForm({
    title: g ? 'Hedefi düzenle' : 'Hedef ekle', data: g ? { ...g, target: F.fmtNum(g.target), start: F.fmtNum(g.start || 0), monthly: g.monthly ? F.fmtNum(g.monthly) : '' } : { kind: 'birikim' },
    fields: [
      { id: 'name', l: 'Hedef adı', t: 'text', req: 1, ph: 'Örn. Acil durum fonu' },
      { id: 'kind', l: 'Tür', t: 'select', o: [['birikim', 'Birikim'], ['arac', 'Araç'], ['yatirim', 'Yatırım'], ['tatil', 'Tatil'], ['acil', 'Acil durum fonu'], ['ev', 'Ev / gayrimenkul'], ['diger', 'Diğer']] },
      { id: 'target', l: 'Hedef tutar', t: 'money', req: 1 },
      { id: 'start', l: 'Mevcut birikim', t: 'money' },
      { id: 'date', l: 'Hedef tarihi', t: 'date' },
      { id: 'monthly', l: 'Aylık birikim hedefi', t: 'money' },
    ],
    onDelete: g ? () => { put('goal', { ...g, del: Date.now() }); changed(); } : null,
    onSave: v => put('goal', { ...(g || {}), id: g ? g.id : F.uid('g'), name: v.name.trim(), kind: v.kind, target: money(v.target), start: v.start ? money(v.start) : 0, date: v.date || '', monthly: v.monthly ? money(v.monthly) : 0, hist: g ? g.hist || [] : [] }),
  });
}
function goalAdd(g) {
  openForm({
    title: 'Katkı ekle: ' + g.name, data: { date: T() },
    fields: [{ id: 'amt', l: 'Tutar (çekmek için eksi)', t: 'money', req: 1, allowNeg: 1 }, { id: 'date', l: 'Tarih', t: 'date', req: 1 }, { t: 'info', key: 'i', html: 'Hedef katkıları bir takip kaydıdır; hesap bakiyelerini değiştirmez. Parayı ayrı bir hesaba aktarıyorsanız Transfer kullanın.' }],
    onSave: v => put('goal', { ...g, hist: (g.hist || []).concat({ date: v.date, amt: money(v.amt) }) }),
  });
}

/* ===================== Sayfalar ===================== */
const NAV = [
  ['genel', 'Genel Bakış'], ['gelirler', 'Gelirler'], ['giderler', 'Giderler'], ['hesaplar', 'Hesaplarım'], ['butce', 'Bütçe'], ['odemeler', 'Ödemeler'],
  ['maas', 'Maaş ve Bordro'], ['yatirimlar', 'Yatırımlar'], ['borclar', 'Borçlar ve Krediler'], ['hedefler', 'Birikim Hedefleri'], ['raporlar', 'Raporlar ve Analizler'], ['ayarlar', 'Ayarlar'],
];
const P = {};
const EXTRA_DASH = {};
const EXTRA_REP = {};
const DASH = [['uyari', 'Uyarılar'], ['kpi', 'Özet rakamlar'], ['hizli', 'Hızlı işlemler'], ['gg', 'Gelir-gider grafiği'], ['dag', 'Gider dağılımı'], ['son', 'Son 5 işlem'], ['yak', 'Yaklaşan ödemeler'], ['kk', 'Kredi kartları'], ['but', 'Bütçe kullanımı'], ['top', 'En çok harcanan kategoriler'], ['bal', 'Hesap bakiyeleri grafiği'], ['bir', 'Birikim grafiği'], ['nv', 'Net varlık grafiği']];
const dashOrder = () => { const s = S.set.dash; const ids = DASH.map(d => d[0]); if (!Array.isArray(s)) return DASH.map(([id]) => ({ id, on: true })); const out = s.filter(x => ids.includes(x.id)); for (const id of ids) if (!out.some(x => x.id === id)) out.push({ id, on: true }); return out; };

P.genel = {
  t: 'Genel Bakış',
  top: () => `<button class="btn sm" data-act="dashEdit">Düzenle</button>`,
  html() {
    if (!live('acc').length) return welcome();
    const t = T(), cm = F.ym(t), s = F.summary(S, t), fl = F.flows(S, cm + '-01', F.ymEnd(cm)), pf = F.flows(S, F.ymAdd(cm, -1) + '-01', F.ymAdd(cm, -1) + '-' + t.slice(8));
    const birikim = s.per.filter(x => isSaving(x.a)).reduce((a, x) => a + x.tl, 0);
    const blocks = {
      uyari: () => alerts(),
      kpi: () => `<div class="kpis c12">${[
        ['Toplam varlıklar', M(s.assets), ''], ['Toplam borçlar', M(s.liabilities), s.liabilities ? 'neg' : ''], ['Net varlık', M(s.net), sgn(s.net)], ['Toplam birikim', M(birikim), 'inv'],
        ['Bu ay gelir', M(fl.inc), 'pos'], ['Bu ay gider', M(fl.exp), 'neg'], ['Bu ay net', M(fl.net), sgn(fl.net)], ['Tasarruf oranı', fl.inc ? pctTxt(fl.rate) : '—', sgn(fl.rate)],
      ].map(([l, v, c]) => `<div><div class="lbl">${l}</div><div class="big ${c}">${v}</div></div>`).join('')}</div>${s.missing.length ? `<p class="note c12">Kuru girilmemiş para birimleri toplamlara dahil edilmedi: ${esc(s.missing.join(', '))}. <a href="#ayarlar">Kurları girin</a>.</p>` : ''}`,
      hizli: () => `<div class="quick c12">${[['gelir', 'Gelir ekle'], ['gider', 'Gider ekle'], ['transfer', 'Transfer yap'], ['odeme', 'Ödeme ekle'], ['yatirim', 'Yatırım ekle'], ['borc', 'Borç ekle']].map(([k, l]) => `<button data-act="q" data-k="${k}">${l}</button>`).join('')}</div>`,
      gg: () => card('Gelir ve gider', `<div class="row" style="margin-bottom:8px"><div class="seg">${[['gun', 'Günlük'], ['hafta', 'Haftalık'], ['ay', 'Aylık'], ['yil', 'Yıllık']].map(([k, l]) => `<button data-act="gran" data-k="${k}" class="${UI.gran === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="fill note" id="ggcmp"></div></div><div class="chart"><canvas id="cGG" aria-label="Gelir gider grafiği"></canvas></div>`, 'c8'),
      dag: () => card('Bu ay gider dağılımı', fl.exp ? `<div class="chart s"><canvas id="cDag"></canvas></div><p class="note">Bir dilime tıklayın: o kategorinin giderleri açılır.</p>` : '<p class="empty">Bu ay gider yok.</p>', 'c4'),
      son: () => card('Son işlemler', txList(live('tx'), null, 5), 'c6', '<a href="#giderler">Tümü</a>'),
      yak: () => { const up = allPays().filter(p => p.due).sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 5); return card('Yaklaşan ödemeler', up.length ? payList(up) : '<p class="empty">Planlanmış ödeme yok.</p>', 'c6', '<a href="#odemeler">Tümü</a>'); },
      kk: () => { const cs = accs().filter(a => a.type === 'kk'); return cs.length ? card('Kredi kartı borçları', cs.map(a => { const c = F.card(S, a, t); return `<div class="it"><div class="fill"><div class="t">${esc(a.name)}</div><div class="s">Dönem borcu ${M(c.stmtLeft)}${c.due ? ' · son ödeme ' + F.fmtDate(c.due) : ''}</div>${bar(F.pct(c.total, c.limit || 1), F.pct(c.total, c.limit || 1) > 80 ? 'n' : '')}</div><div class="a neg">${M(c.total)}</div></div>`; }).join(''), 'c6', '<a href="#borclar">Detay</a>') : ''; },
      but: () => { const b = F.budget(S, cm).sort((a, b) => b.pct - a.pct).slice(0, 6); return card('Bütçe kullanımı', b.length ? b.map(budRow).join('') : '<p class="empty">Bütçe tanımlanmamış. <a href="#butce">Bütçe oluşturun</a>.</p>', 'c6'); },
      top: () => {
        const cats = Object.entries(fl.byCat).sort((a, b) => b[1].total - a[1].total).slice(0, 5);
        const d = fl.exp - pf.exp;
        return card('En çok harcanan kategoriler', `<p style="margin:0 0 10px">Bu ay geçen ayın aynı dönemine göre <b class="${d > 0 ? 'neg' : 'pos'}">${M(Math.abs(d))} ${d > 0 ? 'daha fazla' : 'daha az'}</b> harcadınız.</p>` + (cats.length ? cats.map(([c, o]) => `<div class="it click" data-act="goCat" data-id="${esc(c)}"><span class="dot" style="background:${catColor(c)}"></span><div class="fill"><div class="t">${esc(catName(c))}</div>${bar(F.pct(o.total, cats[0][1].total))}</div><div class="a">${M(o.total)}<div class="s">${delta(o.total, (pf.byCat[c] || {}).total, 1)}</div></div></div>`).join('') : '<p class="empty">Bu ay gider yok.</p>'), 'c6');
      },
      bal: () => card('Hesap bakiyeleri (son 12 ay)', '<div class="chart"><canvas id="cBal"></canvas></div>', 'c6'),
      bir: () => card('Aylık birikim ve tasarruf oranı', '<div class="chart"><canvas id="cBir"></canvas></div>', 'c6'),
      nv: () => card('Net varlık (son 12 ay)', '<div class="chart"><canvas id="cNv"></canvas></div>', 'c12'),
    };
    return '<div class="grid">' + dashOrder().filter(x => x.on).map(x => blocks[x.id] ? blocks[x.id]() : EXTRA_DASH[x.id] ? EXTRA_DASH[x.id]() : '').join('') + '</div>';
  },
  after() {
    if (!live('acc').length) return;
    const t = T(), cm = F.ym(t), on = new Set(dashOrder().filter(x => x.on).map(x => x.id));
    const pos = cssColor('--pos'), neg = cssColor('--neg'), acc = cssColor('--acc'), inv = cssColor('--inv'), mut = cssColor('--mut');
    if (on.has('gg')) {
      const g = UI.gran, from = g === 'gun' ? F.addDays(t, -29) : g === 'hafta' ? F.weekStart(F.addDays(t, -77)) : g === 'ay' ? F.ymAdd(cm, -11) + '-01' : (+t.slice(0, 4) - 4) + '-01-01';
      const bk = F.buckets(S, g, from, t);
      const lab = b => g === 'gun' ? F.fmtDate(b.k).slice(0, 5) : g === 'hafta' ? F.fmtDate(b.k).slice(0, 5) : g === 'ay' ? F.ymLabel(b.k, 1) : b.k;
      chart('cGG', { type: 'bar', data: { labels: bk.map(lab), datasets: [{ label: 'Gelir', data: bk.map(b => tl(b.inc)), backgroundColor: pos, borderRadius: 3 }, { label: 'Gider', data: bk.map(b => tl(b.exp)), backgroundColor: neg, borderRadius: 3 }] } });
      const c = bk[bk.length - 1], p = bk[bk.length - 2], el = $('#ggcmp');
      if (el && c && p) el.innerHTML = `Bu ${({ gun: 'gün', hafta: 'hafta', ay: 'ay', yil: 'yıl' })[g]}: gelir ${delta(c.inc, p.inc)}, gider ${delta(c.exp, p.exp, 1)} (öncekine göre)`;
    }
    if (on.has('dag')) {
      const fl = F.flows(S, cm + '-01', F.ymEnd(cm)), e = Object.entries(fl.byCat).sort((a, b) => b[1].total - a[1].total);
      chart('cDag', { type: 'doughnut', data: { labels: e.map(([c]) => catName(c)), datasets: [{ data: e.map(([, o]) => tl(o.total)), backgroundColor: e.map(([c]) => catColor(c)), borderWidth: 0 }] }, options: { cutout: '62%', plugins: { legend: { position: 'right' } }, onClick: (ev, els) => { if (els[0]) goCat(e[els[0].index][0]); } } });
    }
    if (on.has('bal')) {
      const as = accs().filter(a => a.type !== 'kk');
      const ds = as.map((a, i) => ({ label: a.name, data: F.accSeries(S, a.id, 12, t).map(x => tl(F.toTRY(x.bal, a.cur, rates()) ?? 0)), borderColor: PAL[i % PAL.length], backgroundColor: PAL[i % PAL.length], tension: .25, pointRadius: 2, borderWidth: 2 }));
      chart('cBal', { type: 'line', data: { labels: F.netSeries(S, 12, t).map(x => F.ymLabel(x.ym, 1)), datasets: ds } });
    }
    if (on.has('bir')) {
      const m = F.monthly(S, 12, cm);
      chart('cBir', { data: { labels: m.map(x => F.ymLabel(x.ym, 1)), datasets: [{ type: 'bar', label: 'Birikim', data: m.map(x => tl(x.net)), backgroundColor: m.map(x => x.net >= 0 ? pos : neg), borderRadius: 3, yAxisID: 'y' }, { type: 'line', label: 'Tasarruf oranı', pct: 1, data: m.map(x => x.inc ? x.rate : null), borderColor: acc, backgroundColor: acc, yAxisID: 'y1', tension: .25, pointRadius: 2 }] }, options: { scales: { y1: { position: 'right', grid: { display: false }, ticks: { callback: v => v + '%' } } } } });
    }
    if (on.has('nv')) {
      const n = F.netSeries(S, 12, t);
      chart('cNv', { type: 'line', data: { labels: n.map(x => F.ymLabel(x.ym, 1)), datasets: [{ label: 'Net varlık', data: n.map(x => tl(x.net)), borderColor: acc, backgroundColor: acc, borderWidth: 3, tension: .25 }, { label: 'Varlıklar', data: n.map(x => tl(x.assets)), borderColor: pos, backgroundColor: pos, borderDash: [4, 4], tension: .25, pointRadius: 0 }, { label: 'Borçlar', data: n.map(x => tl(x.liabilities)), borderColor: neg, backgroundColor: neg, borderDash: [4, 4], tension: .25, pointRadius: 0 }] } });
    }
  },
};
function welcome() {
  return `<div class="grid"><section class="card c12"><h2>Başlayalım</h2><p>Önce banka hesaplarınızı, nakit ve kredi kartlarınızı ekleyin. Ardından gelir ve giderlerinizi girmeye başlayabilirsiniz.</p>
  <div class="row"><button class="btn pri" data-act="newAcc">Hesap ekle</button><button class="btn" data-act="sample">Örnek verilerle dene</button></div>
  <p class="note">Örnek veriler istediğiniz zaman Ayarlar bölümünden tek tuşla silinebilir.</p></section></div>`;
}
function alerts() {
  const out = [], t = T(), cm = F.ym(t);
  for (const r of reminders()) if (r.level !== 'yaklasan') out.push(`<div class="alert ${r.level === 'gecikmis' ? 'n' : ''}"><b>${esc(r.pay.name)}</b> · ${M(r.pay.amt)} · ${esc(r.text)} (${F.fmtDate(r.pay.due)}) <button class="btn sm" data-act="payDone" data-id="${esc(r.pay.id)}">Ödendi</button></div>`);
  for (const b of F.budget(S, cm)) if (b.status !== 'iyi') out.push(`<div class="alert ${b.status === 'asildi' ? 'n' : ''}">${esc(catName(b.b.cat))}${b.b.sub ? ' / ' + esc(b.b.sub) : ''} bütçesi ${b.status === 'asildi' ? 'aşıldı' : 'sınıra yaklaştı'}: ${M(b.spent)} / ${M(b.b.limit)} (${pctTxt(b.pct)})</div>`);
  for (const a of F.anomalies(S, cm)) out.push(`<div class="alert">${esc(catName(a.cat))} harcaması son 3 ayın ortalamasının ${pctTxt(a.pct)} üzerinde: ${M(a.spent)} (ortalama ${M(a.avg)})</div>`);
  return out.length ? `<div class="c12">${out.join('')}</div>` : '';
}
function payList(arr) {
  const t = T();
  return '<div class="list">' + arr.map(p => {
    const d = F.diffDays(t, p.due), st = d < 0 ? `<span class="tag n">${-d} gün gecikti</span>` : d === 0 ? '<span class="tag w">bugün</span>' : d <= 3 ? `<span class="tag w">${d} gün</span>` : `<span class="tag">${d} gün</span>`;
    return `<div class="it"><div class="fill"><div class="t">${esc(p.name)} ${st}</div><div class="s">${F.fmtDate(p.due)} · ${esc(p.pcat || '')}${p.virtual ? ' · otomatik' : ''}${p.freq && p.freq !== 'tek' ? ' · ' + esc(F.FREQ[p.freq]) : ''}</div></div><div class="a">${M(p.amt)}<div><button class="btn sm" data-act="payDone" data-id="${esc(p.id)}">Ödendi</button>${p.virtual ? '' : ` <button class="btn sm ghost" data-act="payEdit" data-id="${esc(p.id)}" aria-label="Düzenle">Düzenle</button>`}</div></div></div>`;
  }).join('') + '</div>';
}
function budRow(b) {
  return `<div class="it click" data-act="budEdit" data-id="${esc(b.b.id)}"><div class="fill"><div class="row"><span class="t fill">${esc(catName(b.b.cat))}${b.b.sub ? ' / ' + esc(b.b.sub) : ''}</span><span class="s">${M(b.spent)} / ${M(b.b.limit)}</span></div>${bar(b.pct, b.status === 'asildi' ? 'n' : b.status === 'yakin' ? 'w' : 'p')}<div class="s">${pctTxt(b.pct)} kullanıldı · ${b.left >= 0 ? 'kalan ' + M(b.left) : '<span class="neg">' + M(-b.left) + ' aşıldı</span>'}</div></div></div>`;
}
function goCat(c) { UI.f = { cat: c }; location.hash = 'giderler'; }

/* ---------- Gelirler / Giderler ---------- */
function flowPage(kind) {
  return {
    t: kind === 'gelir' ? 'Gelirler' : 'Giderler',
    top: () => monthNav() + `<button class="btn pri" data-act="newTx" data-k="${kind}">+ ${kind === 'gelir' ? 'Gelir' : 'Gider'} ekle</button>`,
    html() {
      const m = ym(), from = m + '-01', to = F.ymEnd(m), fl = F.flows(S, from, to), pf = F.flows(S, F.ymAdd(m, -1) + '-01', F.ymEnd(F.ymAdd(m, -1)));
      const f = UI.f, isG = kind === 'gider';
      let txs = live('tx').filter(t => t.date >= from && t.date <= to && (isG ? (t.kind === 'gider' || (t.kind === 'borc_odeme' && (t.interest || t.tax))) : t.kind === 'gelir'));
      if (f.cat) txs = txs.filter(t => F.expCat(t)[0] === f.cat || t.cat === f.cat);
      if (f.acc) txs = txs.filter(t => t.acc === f.acc);
      if (f.q) { const q = f.q.toLocaleLowerCase('tr-TR'); txs = txs.filter(t => (txTitle(t) + ' ' + (t.note || '') + ' ' + (t.sub || '')).toLocaleLowerCase('tr-TR').includes(q)); }
      const total = isG ? fl.exp : fl.inc, ptotal = isG ? pf.exp : pf.inc, by = isG ? fl.byCat : Object.fromEntries(Object.entries(fl.incCat).map(([k, v]) => [k, { total: v }]));
      const cats = Object.entries(by).sort((a, b) => b[1].total - a[1].total);
      let h = `<div class="grid"><div class="kpis c12" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
        <div><div class="lbl">${F.ymLabel(m)} toplam</div><div class="big ${isG ? 'neg' : 'pos'}">${M(total)}</div><div class="s">${delta(total, ptotal, isG)} geçen aya göre</div></div>
        ${isG ? `<div><div class="lbl">Günlük ortalama</div><div class="big">${M(Math.round(total / (m === F.ym(T()) ? +T().slice(8) : F.dim(+m.slice(0, 4), +m.slice(5)))))}</div></div>
        <div><div class="lbl">Sabit / değişken</div><div class="mid">${M(fl.fixed.f)} / ${M(fl.fixed.v)}</div></div>
        <div><div class="lbl">Zorunlu / isteğe bağlı</div><div class="mid">${M(fl.ess.e)} / ${M(fl.ess.d)}</div></div>` : `<div><div class="lbl">Kayıt sayısı</div><div class="big">${txs.length}</div></div>`}</div>`;
      h += card('Kategorilere göre', cats.length ? cats.map(([c, o]) => `<details class="it" style="display:block"><summary style="display:flex;gap:10px;align-items:center;cursor:pointer;list-style:none"><span class="dot" style="background:${isG ? catColor(c) : 'var(--pos)'}"></span><span class="fill t">${esc(catName(c))}</span><span class="s">${pctTxt(F.pct(o.total, total))}</span><b>${M(o.total)}</b></summary>${bar(F.pct(o.total, cats[0][1].total))}${o.subs ? '<div style="padding:6px 0 0 20px">' + Object.entries(o.subs).sort((a, b) => b[1] - a[1]).map(([s, v]) => kv(s, M(v))).join('') + '</div>' : ''}</details>`).join('') : '<p class="empty">Bu ay kayıt yok.</p>', 'c6');
      h += card(isG ? 'Son 12 ay gider' : 'Son 12 ay gelir', '<div class="chart"><canvas id="cFl"></canvas></div>', 'c6');
      if (isG) h += analysis();
      h += card('Kayıtlar', `<div class="filters"><input id="fq" type="search" placeholder="Ara" value="${esc(f.q || '')}" aria-label="Kayıtlarda ara"><select id="fcat" aria-label="Kategori"><option value="">Tüm kategoriler</option>${catOpts(kind).map(([a, b]) => opt(a, b, f.cat)).join('')}</select><select id="facc" aria-label="Hesap"><option value="">Tüm hesaplar</option>${accOpts(f.acc)}</select>${f.cat || f.acc || f.q ? '<button class="btn sm" data-act="clrF">Filtreyi temizle</button>' : ''}</div>` + txList(txs), 'c12');
      h += rulesBlock(kind);
      return h + '</div>';
    },
    after() {
      const m = F.monthly(S, 12, ym()), isG = kind === 'gider';
      chart('cFl', { type: 'bar', data: { labels: m.map(x => F.ymLabel(x.ym, 1)), datasets: isG ? [{ label: 'Gider', data: m.map(x => tl(x.exp)), backgroundColor: cssColor('--neg'), borderRadius: 3 }] : [{ label: 'Gelir', data: m.map(x => tl(x.inc)), backgroundColor: cssColor('--pos'), borderRadius: 3 }, { type: 'line', label: 'Maaş', data: m.map(x => tl(x.incCat.maas || 0)), borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), tension: .25 }] }, options: { onClick: (e, els) => { if (els[0]) { UI.ym = m[els[0].index].ym; render(); } } } });
    },
  };
}
function analysis() {
  const t = T(), m12 = F.monthly(S, 12, F.ym(t)), withExp = m12.filter(x => x.exp > 0);
  if (!withExp.length) return '';
  const maxM = withExp.reduce((a, b) => b.exp > a.exp ? b : a), avg = Math.round(withExp.reduce((a, b) => a + b.exp, 0) / withExp.length);
  const y = t.slice(0, 4), yf = F.flows(S, y + '-01-01', y + '-12-31'), yc = Object.entries(yf.byCat).sort((a, b) => b[1].total - a[1].total);
  const first = live('tx').reduce((mn, x) => x.date < mn ? x.date : mn, t), days = Math.max(1, Math.min(365, F.diffDays(first, t) + 1));
  const yr = F.flows(S, F.addDays(t, -days + 1), t);
  return card('Gider analizi', `<div class="split">
    ${kv('En çok harcanan kategori (' + y + ')', yc[0] ? esc(catName(yc[0][0])) + ' · ' + M(yc[0][1].total) : '—')}
    ${kv('En çok harcama yapılan ay', esc(F.ymLabel(maxM.ym)) + ' · ' + M(maxM.exp))}
    ${kv('Günlük ortalama harcama', M(Math.round(yr.exp / days)))}
    ${kv('Aylık ortalama harcama', M(avg))}
    ${kv('Bu yıl sabit / değişken', M(yf.fixed.f) + ' / ' + M(yf.fixed.v))}
    ${kv('Bu yıl zorunlu / isteğe bağlı', M(yf.ess.e) + ' / ' + M(yf.ess.d))}
  </div><h2 style="margin-top:14px">${y} kategori toplamları</h2>${yc.map(([c, o]) => kv(catName(c), M(o.total))).join('')}`, 'c12');
}
P.gelirler = flowPage('gelir');
P.giderler = flowPage('gider');

/* ---------- Hesaplar ---------- */
P.hesaplar = {
  t: 'Hesaplarım',
  top: () => `<button class="btn" data-act="newTx" data-k="transfer">Transfer</button><button class="btn pri" data-act="newAcc">+ Hesap ekle</button>`,
  html() {
    const t = T(), s = F.summary(S, t), bal = F.balances(S, t);
    if (UI.accOpen) { const a = accOf(UI.accOpen); if (a && !a.del) return accDetail(a, bal[a.id] || 0); UI.accOpen = null; }
    const groups = {};
    for (const a of accs(true)) (groups[a.type] = groups[a.type] || []).push(a);
    return `<div class="grid"><div class="kpis c12">
      <div><div class="lbl">Toplam varlık</div><div class="big">${M(s.assets)}</div></div><div><div class="lbl">Harcanabilir (vadesiz + nakit + döviz)</div><div class="big">${M(s.liquid)}</div></div>
      <div><div class="lbl">Kart borçları</div><div class="big neg">${M(s.cards)}</div></div><div><div class="lbl">Net varlık</div><div class="big ${sgn(s.net)}">${M(s.net)}</div></div></div>
      ${Object.entries(groups).map(([ty, list]) => list.map(a => {
        const b = bal[a.id] || 0, v = F.toTRY(b, a.cur, rates());
        return `<section class="card c4 acct" data-act="accOpen" data-id="${esc(a.id)}" tabindex="0" role="button"><div class="lbl">${esc(F.ACCT[a.type])}${a.bank ? ' · ' + esc(a.bank) : ''}${a.archived ? ' · arşiv' : ''}</div><div class="mid">${esc(a.name)}</div><div class="big ${b < 0 ? 'neg' : ''}">${mfmt(b, a.cur)}</div>${a.cur !== 'TRY' ? `<div class="s mut">${v === null ? 'kur girilmemiş' : '≈ ' + M(v)}</div>` : ''}${a.type === 'kk' ? `<div class="s mut">Kullanılabilir limit ${M((a.limit || 0) + Math.min(0, b))}</div>` : ''}</section>`;
      }).join('')).join('')}
      ${card('Hesap hareketleri', txList(live('tx'), null, 15), 'c12')}</div>`;
  },
};
function accDetail(a, b) {
  const txs = live('tx').filter(t => t.acc === a.id || t.to === a.id);
  const c = a.type === 'kk' ? F.card(S, a, T()) : null;
  return `<div class="grid"><div class="c12 row"><button class="btn sm" data-act="accBack">‹ Hesaplar</button><span class="fill"></span><button class="btn sm" data-act="accEdit" data-id="${esc(a.id)}">Düzenle</button><button class="btn sm" data-act="accAdj" data-id="${esc(a.id)}">Bakiye düzelt</button><button class="btn sm" data-act="newTx" data-k="transfer" data-acc="${esc(a.id)}">Transfer</button></div>
    <section class="card c4"><div class="lbl">${esc(F.ACCT[a.type])}${a.bank ? ' · ' + esc(a.bank) : ''}</div><div class="mid">${esc(a.name)}</div><div class="big ${b < 0 ? 'neg' : ''}">${mfmt(b, a.cur)}</div>
      ${kv('Açılış bakiyesi', mfmt(a.open || 0, a.cur))}${kv('Para birimi', esc(a.cur))}${c ? kv('Limit', M(c.limit)) + kv('Kullanılabilir', M(c.avail)) + kv('Dönem borcu', M(c.stmt)) + kv('Kalan dönem borcu', M(c.stmtLeft)) + kv('Dönem içi harcama', M(c.spendSince)) + kv('Son ödeme', c.due ? F.fmtDate(c.due) : '—') + kv('Asgari ödeme', M(c.min)) : ''}</section>
    ${card('Bakiye geçmişi', '<div class="chart"><canvas id="cAcc"></canvas></div>', 'c8')}
    ${card('İşlem geçmişi', txList(txs, a.id), 'c12')}</div>`;
}
P.hesaplar.after = () => { if (!UI.accOpen) return; const a = accOf(UI.accOpen); const s = F.accSeries(S, a.id, 12, T()); chart('cAcc', { type: 'line', data: { labels: s.map(x => F.ymLabel(x.ym, 1)), datasets: [{ label: a.name, data: s.map(x => tl(x.bal)), borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), tension: .25, fill: false }] }, options: { scales: { y: { ticks: { callback: v => v.toLocaleString('tr-TR') } } } } }); };

/* ---------- Bütçe ---------- */
P.butce = {
  t: 'Bütçe',
  top: () => monthNav() + `<button class="btn pri" data-act="newBud">+ Bütçe ekle</button>`,
  html() {
    const m = ym(), rows = F.budget(S, m), fl = F.flows(S, m + '-01', F.ymEnd(m));
    const totL = rows.reduce((a, r) => a + r.b.limit, 0), totS = rows.reduce((a, r) => a + r.spent, 0);
    const target = S.set.saveTarget ? F.dec(S.set.saveTarget, 6) : 0;
    const prev = F.monthly(S, 3, F.ymAdd(m, -1));
    const hist = F.monthly(S, 6, m);
    let h = `<div class="grid"><div class="kpis c12"><div><div class="lbl">Toplam bütçe</div><div class="big">${M(totL)}</div></div><div><div class="lbl">Harcanan</div><div class="big">${M(totS)}</div></div><div><div class="lbl">Kalan</div><div class="big ${sgn(totL - totS)}">${M(totL - totS)}</div></div><div><div class="lbl">Kullanım</div><div class="big">${pctTxt(F.pct(totS, totL))}</div></div></div>`;
    h += card('Kategori bütçeleri · ' + F.ymLabel(m), rows.length ? rows.map(r => budRow(r) + `<div class="s mut" style="margin:-4px 0 6px">Son 3 ay ortalaması: ${M(Math.round(prev.reduce((a, x) => a + (r.b.sub ? ((x.byCat[r.b.cat] || { subs: {} }).subs[r.b.sub] || 0) : (x.byCat[r.b.cat] || { total: 0 }).total), 0) / 3))}</div>`).join('') : '<p class="empty">Henüz bütçe yok. Örneğin Market için aylık 10.000 ₺ sınır koyabilirsiniz.</p>', 'c8');
    const saved = fl.net, need = target ? F.mulDiv(fl.inc, target, 100 * F.SCALE) : 0;
    h += card('Tasarruf hedefi', `<div class="fl"><label for="stg">Aylık gelirin yüzde kaçını biriktirmek istiyorsunuz?</label><div class="row"><input id="stg" inputmode="decimal" value="${esc(S.set.saveTarget || '')}" placeholder="20" style="max-width:120px"><button class="btn sm" data-act="saveTarget">Kaydet</button></div></div>
      ${target ? kv('Bu ay gelir', M(fl.inc)) + kv('Hedeflenen birikim', M(need)) + kv('Gerçekleşen birikim', M(saved), sgn(saved)) + `<p>${fl.inc ? (saved >= need ? '<b class="pos">Hedefe ulaşıldı.</b>' : '<b class="wrn">Hedefin ' + M(need - saved) + ' gerisinde.</b>') : 'Bu ay gelir kaydı yok.'}</p>` +
      '<h2 style="margin-top:12px">Son 6 ay</h2>' + hist.map(x => kv(F.ymLabel(x.ym), (x.inc ? pctTxt(x.rate) : '—') + (x.inc ? (x.rate >= F.fmtDec(target).replace(',', '.') * 1 ? ' ✓' : ' ✗') : ''), x.inc ? (x.rate * 1e6 >= target ? 'pos' : 'neg') : '')).join('') : '<p class="note">Bir hedef oranı girin.</p>'}`, 'c4');
    return h + '</div>';
  },
};

/* ---------- Ödemeler ---------- */
P.odemeler = {
  t: 'Ödemeler',
  top: () => `<button class="btn pri" data-act="newPay">+ Ödeme ekle</button>`,
  html() {
    const tabs = [['yak', 'Yaklaşan'], ['tum', 'Tüm ödemeler'], ['nakit', 'Nakit akışı'], ['gec', 'Geçmiş']];
    let h = `<div class="seg sub-tabs">${tabs.map(([k, l]) => `<button data-act="ptab" data-k="${k}" class="${UI.ptab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="grid">`;
    const t = T();
    if (UI.ptab === 'yak') {
      const ps = allPays().filter(p => p.due).sort((a, b) => a.due < b.due ? -1 : 1);
      const over = ps.filter(p => p.due < t), soon = ps.filter(p => p.due >= t && p.due <= F.addDays(t, 30)), later = ps.filter(p => p.due > F.addDays(t, 30));
      const sum = a => M(a.reduce((x, p) => x + p.amt, 0));
      h += `<div class="kpis c12"><div><div class="lbl">Gecikmiş</div><div class="big ${over.length ? 'neg' : ''}">${sum(over)}</div><div class="s">${over.length} ödeme</div></div><div><div class="lbl">30 gün içinde</div><div class="big">${sum(soon)}</div><div class="s">${soon.length} ödeme</div></div><div><div class="lbl">Daha sonra</div><div class="big">${sum(later)}</div></div><div><div class="lbl">Hatırlatma</div><div class="big wrn">${reminders().filter(r => r.level !== 'yaklasan').length}</div></div></div>`;
      if (over.length) h += card('Gecikmiş ödemeler', payList(over), 'c12');
      h += card('Önümüzdeki 30 gün', soon.length ? payList(soon) : '<p class="empty">30 gün içinde ödeme yok.</p>', 'c12');
      if (later.length) h += card('Daha sonra', payList(later), 'c12');
    } else if (UI.ptab === 'tum') {
      const ps = live('pay');
      h += card('Tanımlı ödemeler', ps.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Ödeme</th><th>Kategori</th><th>Sıklık</th><th>Sonraki</th><th class="r">Tutar</th><th></th></tr></thead><tbody>${ps.sort((a, b) => (b.active - a.active) || (a.due < b.due ? -1 : 1)).map(p => `<tr><td>${esc(p.name)}${p.active ? '' : ' <span class="tag p">ödendi</span>'}</td><td>${esc(p.pcat)}</td><td>${esc(p.freq === 'tek' ? 'Tek seferlik' : F.freqName(p.freq, p.every))}</td><td>${p.active ? F.fmtDate(p.due) : '—'}</td><td class="r">${M(p.amt)}</td><td><button class="btn sm" data-act="payEdit" data-id="${esc(p.id)}">Düzenle</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Henüz ödeme yok.</p>', 'c12');
      h += `<p class="note c12">Kredi kartı ekstreleri kesim ve son ödeme günlerine göre otomatik hesaplanır ve “Yaklaşan” sekmesinde görünür.</p>`;
    } else if (UI.ptab === 'nakit') {
      const extra = cardDues().map(p => ({ date: p.due, name: p.name, amt: -p.amt, src: 'Kart ekstresi' }));
      const hz = [[7, '7 gün'], [15, '15 gün'], [30, '30 gün'], [90, '3 ay'], [180, '6 ay']];
      const fs = hz.map(([d]) => F.forecast(S, t, d, extra));
      h += card('Gelecek nakit akışı tahmini', `<div class="scroll"><table><thead><tr><th>Dönem</th><th class="r">Bugünkü harcanabilir</th><th class="r">Kesin gelir</th><th class="r">Kesin ödemeler</th><th class="r">Tahmini harcama</th><th class="r">Kesin sonrası</th><th class="r">Tahmini kalan</th></tr></thead><tbody>${fs.map((f, i) => `<tr><td>${hz[i][1]}</td><td class="r">${M(f.start)}</td><td class="r pos">${M(f.cin)}</td><td class="r neg">${M(f.cout)}</td><td class="r wrn">${M(f.est)}</td><td class="r">${M(f.endCert)}</td><td class="r"><b class="${sgn(f.endEst)}">${M(f.endEst)}</b></td></tr>`).join('')}</tbody></table></div>
        <p class="note">Kesin kalemler: düzenli gelir/gider kuralları, planlanmış ödemeler ve kart ekstreleri. Tahmini harcama: son 90 günde plan dışı giderlerin günlük ortalaması (${M(fs[0].daily)}/gün). Tahminler gerçekleşmiş giderlere eklenmez.</p>`, 'c12');
      const nm = F.ymAdd(F.ym(t), 1), fn = F.forecast(S, t, F.diffDays(t, F.ymEnd(nm)), extra);
      h += card(F.ymLabel(nm) + ' sonunda tahmini bakiye', `<div class="big ${sgn(fn.endEst)}">${M(fn.endEst)}</div><p class="note">Yalnızca kesin kalemlerle: ${M(fn.endCert)}</p>`, 'c4');
      h += card('Bakiye projeksiyonu', `<div class="row" style="margin-bottom:8px"><div class="seg">${hz.map(([d, l]) => `<button data-act="hz" data-k="${d}" class="${UI.hz === d ? 'on' : ''}">${l}</button>`).join('')}</div></div><div class="chart"><canvas id="cFc"></canvas></div>`, 'c8');
      const f = F.forecast(S, t, UI.hz, extra);
      h += card('Beklenen hareketler (' + hz.find(x => x[0] === UI.hz)[1] + ')', f.events.length ? '<div class="list">' + f.events.map(e => `<div class="it"><div class="fill"><div class="t">${esc(e.name)}</div><div class="s">${F.fmtDate(e.date)} · ${esc(e.src)}</div></div><div class="a ${sgn(e.amt)}">${F.fmt(e.amt, 'TRY', { sign: 1 })}</div></div>`).join('') + '</div>' : '<p class="empty">Bu dönemde planlı hareket yok.</p>', 'c12');
    } else {
      const txs = live('tx').filter(x => x.payId || x.cardPay || x.kind === 'borc_odeme');
      h += card('Ödenmiş ödemeler', txList(txs), 'c12');
    }
    return h + '</div>';
  },
  after() {
    if (UI.ptab !== 'nakit') return;
    const t = T(), extra = cardDues().map(p => ({ date: p.due, name: p.name, amt: -p.amt, src: 'Kart' }));
    const f = F.forecast(S, t, UI.hz, extra), labels = [], cert = [], est = [];
    let c = f.start, i = 0;
    for (let d = 0; d <= UI.hz; d++) {
      const day = F.addDays(t, d);
      while (i < f.events.length && f.events[i].date <= day) c += f.events[i++].amt;
      labels.push(F.fmtDate(day).slice(0, 5)); cert.push(tl(c)); est.push(tl(c - f.daily * d));
    }
    chart('cFc', { type: 'line', data: { labels, datasets: [{ label: 'Kesin kalemlerle', data: cert, borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), stepped: true, pointRadius: 0 }, { label: 'Tahmini harcama dahil', data: est, borderColor: cssColor('--warn'), backgroundColor: cssColor('--warn'), borderDash: [5, 4], pointRadius: 0 }] } });
  },
};

/* ---------- Borçlar ---------- */
P.borclar = {
  t: 'Borçlar ve Krediler',
  top: () => `<button class="btn" data-act="newAcc" data-k="kk">+ Kredi kartı</button><button class="btn pri" data-act="newDebt">+ Borç / kredi</button>`,
  html() {
    const t = T(), s = F.summary(S, t), ds = live('debt');
    const act = ds.filter(d => F.debtRemaining(S, d) > 0), done = ds.filter(d => F.debtRemaining(S, d) <= 0);
    const monthly = act.reduce((a, d) => a + (d.installment || 0), 0);
    let h = `<div class="grid"><div class="kpis c12"><div><div class="lbl">Toplam borç</div><div class="big neg">${M(s.liabilities)}</div></div><div><div class="lbl">Kredi kartları</div><div class="big">${M(s.cards)}</div></div><div><div class="lbl">Krediler ve diğer</div><div class="big">${M(s.loans)}</div></div><div><div class="lbl">Aylık taksit yükü</div><div class="big">${M(monthly)}</div></div></div>`;
    const cs = accs().filter(a => a.type === 'kk');
    h += cs.map(a => {
      const c = F.card(S, a, t);
      return `<section class="card c6"><h2>${esc(a.name)} <span class="tag">${esc(a.bank || 'Kredi kartı')}</span><span><button class="btn sm" data-act="cardPay" data-id="${esc(a.id)}">Ekstre öde</button> <button class="btn sm" data-act="newTx" data-k="gider" data-acc="${esc(a.id)}">Harcama</button></span></h2>
        ${bar(F.pct(c.total, c.limit || 1), F.pct(c.total, c.limit || 1) > 80 ? 'n' : '')}
        <div class="split" style="margin-top:8px">${kv('Kart limiti', M(c.limit))}${kv('Kullanılabilir limit', M(c.avail), c.avail < 0 ? 'neg' : '')}${kv('Güncel dönem borcu', M(c.stmtLeft), c.stmtLeft ? 'neg' : '')}${kv('Dönem içi harcama', M(c.spendSince))}${kv('Ekstre kesim', c.cut ? F.fmtDate(c.cut) : '—')}${kv('Son ödeme', c.due ? F.fmtDate(c.due) : '—')}${kv('Asgari ödeme', M(c.minLeft))}${kv('Toplam borç', M(c.total), 'neg')}</div></section>`;
    }).join('');
    h += card('Aktif krediler ve borçlar', act.length ? act.map(debtCard).join('') : '<p class="empty">Aktif kredi veya borç yok.</p>', 'c12');
    if (done.length) h += card('Kapanmış borçlar', done.map(debtCard).join(''), 'c12');
    return h + '</div>';
  },
};
function debtCard(d) {
  const rem = F.debtRemaining(S, d), paid = F.debtPaidCount(S, d), pays = live('tx').filter(t => t.debtId === d.id && t.kind === 'borc_odeme').sort((a, b) => a.date < b.date ? 1 : -1);
  const plan = live('pay').find(p => p.debtId === d.id && p.active);
  const intPaid = pays.reduce((a, t) => a + (t.interest || 0) + (t.tax || 0), 0), prPaid = pays.reduce((a, t) => a + (t.principal || 0), 0);
  return `<div class="it" style="display:block"><div class="row"><div class="fill"><div class="t">${esc(d.name)} <span class="tag">${esc(DEBT[d.type])}</span>${rem <= 0 ? ' <span class="tag p">kapandı</span>' : ''}</div><div class="s">${d.rate ? 'Aylık faiz %' + F.fmtDec(d.rate) + ' · ' : ''}${d.installment ? 'Taksit ' + M(d.installment) + ' · ' : ''}${d.term ? paid + '/' + d.term + ' taksit ödendi · ' + Math.max(0, d.term - paid) + ' kaldı' : paid + ' ödeme'}${plan ? ' · sonraki ' + F.fmtDate(plan.due) : ''}</div></div>
    <div class="a"><div class="neg">${M(rem)}</div><div class="s">kalan / ${M(d.amount)}</div></div></div>
    ${bar(F.pct(d.amount - rem, d.amount), 'p')}
    <div class="row" style="margin-top:8px"><span class="s fill">Ödenen ana para ${M(prPaid)} · ödenen faiz ve vergi ${M(intPaid)}</span>${rem > 0 ? `${plan ? `<button class="btn sm" data-act="payDone" data-id="${esc(plan.id)}">Taksit öde</button>` : ''}<button class="btn sm" data-act="extraPay" data-id="${esc(d.id)}">Ara ödeme</button>` : ''}<button class="btn sm" data-act="debtEdit" data-id="${esc(d.id)}">Düzenle</button></div>
    ${pays.length ? `<details style="margin-top:6px"><summary class="s" style="cursor:pointer">Ödeme geçmişi (${pays.length})</summary><div class="scroll"><table><thead><tr><th>Tarih</th><th class="r">Toplam</th><th class="r">Ana para</th><th class="r">Faiz</th><th class="r">Vergi</th></tr></thead><tbody>${pays.map(t => `<tr><td>${F.fmtDate(t.date)}${t.extra ? ' (ara)' : ''}</td><td class="r">${M(t.amt)}</td><td class="r">${M(t.principal || 0)}</td><td class="r">${M(t.interest || 0)}</td><td class="r">${M(t.tax || 0)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</div>`;
}

/* ---------- Hedefler ---------- */
P.hedefler = {
  t: 'Birikim Hedefleri',
  top: () => `<button class="btn pri" data-act="newGoal">+ Hedef ekle</button>`,
  html() {
    const t = T(), gs = live('goal'), ef = F.emergency(S, t, +(S.set.efMonths || 6));
    let h = '<div class="grid">' + (gs.length ? gs.map(g => {
      const e = F.goalEta(g, t);
      return `<section class="card c6"><h2>${esc(g.name)}<span><button class="btn sm" data-act="goalAdd" data-id="${esc(g.id)}">+ Katkı</button> <button class="btn sm" data-act="goalEdit" data-id="${esc(g.id)}">Düzenle</button></span></h2>
        <div class="row"><div class="big inv fill">${M(e.saved)}</div><div class="mut">/ ${M(g.target)}</div></div>${bar(e.pct, 'v')}
        <div class="split" style="margin-top:8px">${kv('İlerleme', pctTxt(e.pct))}${kv('Kalan', M(e.left))}${kv('Hedef tarihi', g.date ? F.fmtDate(g.date) : '—')}${kv('Aylık hedef', g.monthly ? M(g.monthly) : '—')}${kv('Mevcut birikim hızı', e.rate ? M(e.rate) + '/ay' : '—')}${kv('Tahmini ulaşma', e.left <= 0 ? 'Ulaşıldı' : e.eta ? F.fmtDate(e.eta) + ' (' + e.months + ' ay)' : 'Hız verisi yok')}</div>
        ${e.need && e.left > 0 ? `<p class="note">Hedef tarihine yetişmek için ayda ${M(e.need)} biriktirmeniz gerekiyor.${e.rate && e.rate < e.need ? ' <span class="wrn">Mevcut hız yetersiz.</span>' : ''}</p>` : ''}</section>`;
    }).join('') : card('Hedefler', '<p class="empty">Henüz hedef yok. Örneğin 100.000 ₺ birikim veya acil durum fonu ekleyin.</p>', 'c12'));
    h += card('Acil durum fonu önerisi', ef.monthly ? `<p>Son ${ef.n} ayda zorunlu giderleriniz aylık ortalama <b>${M(ef.monthly)}</b>. ${S.set.efMonths || 6} aylık önerilen fon: <b class="inv">${M(ef.target)}</b>.</p>` : '<p class="empty">Öneri için en az bir aylık gider kaydı gerekiyor.</p>' + '', 'c12', `<select id="efm" aria-label="Ay sayısı">${[3, 6, 9, 12].map(n => opt(n, n + ' ay', S.set.efMonths || 6)).join('')}</select>`);
    return h + '</div>';
  },
};

/* ---------- Maaş (Aşama 3 öncesi temel görünüm) ---------- */
P.maas = {
  t: 'Maaş ve Bordro',
  html() {
    const t = T(), m = F.monthly(S, 24, F.ym(t), x => x.kind === 'gelir' && ['maas', 'ekodeme', 'gorev', 'mesai'].includes(x.cat)).filter(x => x.inc);
    const y = t.slice(0, 4), yr = m.filter(x => x.ym.startsWith(y)), py = m.filter(x => x.ym.startsWith(String(y - 1)));
    const sum = a => a.reduce((s, x) => s + x.inc, 0);
    const mx = m.length ? m.reduce((a, b) => b.inc > a.inc ? b : a) : null, mn = m.length ? m.reduce((a, b) => b.inc < a.inc ? b : a) : null;
    return `<div class="grid"><section class="card c12" style="border-color:var(--acc)"><h2>Bordro yükleme ve vergi analizi sonraki aşamada</h2><p style="margin:0">Bordro (PDF/fotoğraf) okuma, onaylı bordro kaydı, askerî personel bordro alanları, yıllara göre vergi dilimleri ve kümülatif matrah takibi Aşama 3’te bu sayfaya eklenecek. Şimdilik aşağıdaki özet, Gelirler bölümüne girdiğiniz maaş, ek ödeme, görev tazminatı ve fazla mesai kayıtlarından (net tutarlar) hesaplanır.</p></section>
      <div class="kpis c12"><div><div class="lbl">${y} toplam net</div><div class="big pos">${M(sum(yr))}</div></div><div><div class="lbl">${y - 1} toplam net</div><div class="big">${M(sum(py))}</div></div><div><div class="lbl">En yüksek ay</div><div class="mid">${mx ? M(mx.inc) + ' · ' + F.ymLabel(mx.ym, 1) : '—'}</div></div><div><div class="lbl">En düşük ay</div><div class="mid">${mn ? M(mn.inc) + ' · ' + F.ymLabel(mn.ym, 1) : '—'}</div></div></div>
      ${card('Aylık net maaş geliri', m.length ? '<div class="chart"><canvas id="cMaas"></canvas></div>' : '<p class="empty">Maaş kaydı yok.</p>', 'c8')}
      ${card('Aylık değişim', m.length ? m.slice(-12).reverse().map((x, i, a) => kv(F.ymLabel(x.ym), M(x.inc) + ' ' + (a[i + 1] ? delta(x.inc, a[i + 1].inc) : ''))).join('') : '', 'c4')}</div>`;
  },
  after() {
    const m = F.monthly(S, 24, F.ym(T()), x => x.kind === 'gelir' && ['maas', 'ekodeme', 'gorev', 'mesai'].includes(x.cat)).filter(x => x.inc);
    chart('cMaas', { type: 'line', data: { labels: m.map(x => F.ymLabel(x.ym, 1)), datasets: [{ label: 'Net', data: m.map(x => tl(x.inc)), borderColor: cssColor('--acc'), backgroundColor: cssColor('--acc'), tension: .2 }] } });
  },
};
P.yatirimlar = {
  t: 'Yatırımlar',
  html: () => `<div class="grid"><section class="card c12" style="border-color:var(--inv)"><h2 class="inv">Yatırım portföyü Aşama 4’te</h2><p>Altın, döviz, hisse, fon, kripto ve tahvil pozisyonları; alış maliyeti, güncel değer, gerçekleşmiş/gerçekleşmemiş kâr-zarar ve varlık dağılımı bu bölüme eklenecek. Yatırım alımı nakdin yatırıma dönüşmesi olarak işlenecek, gider yazılmayacak.</p><p class="note">Şimdilik altın ve döviz birikimlerinizi Hesaplarım bölümünde “Altın” veya “Döviz” türünde hesap olarak tutabilirsiniz; Ayarlar › Kurlar ile TL karşılıkları net varlığa eklenir.</p></section></div>`,
};

/* ---------- Raporlar ---------- */
const PERIODS = { buay: 'Bu ay', gecenay: 'Geçen ay', hafta: 'Bu hafta', bugun: 'Bugün', ay3: 'Son 3 ay', ay6: 'Son 6 ay', ay12: 'Son 12 ay', buyil: 'Bu yıl', gecenyil: 'Geçen yıl', ozel: 'Özel aralık' };
function period() {
  const t = T(), cm = F.ym(t), r = UI.rep;
  switch (r.per) {
    case 'bugun': return [t, t];
    case 'hafta': return [F.weekStart(t), t];
    case 'gecenay': return [F.ymAdd(cm, -1) + '-01', F.ymEnd(F.ymAdd(cm, -1))];
    case 'ay3': return [F.ymAdd(cm, -2) + '-01', t];
    case 'ay6': return [F.ymAdd(cm, -5) + '-01', t];
    case 'ay12': return [F.ymAdd(cm, -11) + '-01', t];
    case 'buyil': return [t.slice(0, 4) + '-01-01', t];
    case 'gecenyil': return [(t.slice(0, 4) - 1) + '-01-01', (t.slice(0, 4) - 1) + '-12-31'];
    case 'ozel': return [r.from || cm + '-01', r.to || t];
    default: return [cm + '-01', F.ymEnd(cm)];
  }
}
const REPS = { ozet: 'Özet ve karşılaştırma', gelir: 'Gelir raporu', gider: 'Gider raporu', kategori: 'Kategori bazlı gider', hareket: 'Hesap hareketleri', borc: 'Borç raporu', birikim: 'Birikim raporu', netvarlik: 'Net varlık raporu' };
let REPORT = { head: [], rows: [] };
P.raporlar = {
  t: 'Raporlar ve Analizler',
  html() {
    const r = UI.rep, [from, to] = period(), n = F.diffDays(from, to) + 1, pto = F.addDays(from, -1), pfrom = F.addDays(from, -n);
    const filt = r.cat ? (t => F.expCat(t)[0] === r.cat || t.cat === r.cat) : null;
    const fl = F.flows(S, from, to, filt), pf = F.flows(S, pfrom, pto, filt);
    let h = `<div class="filters"><select id="rtype" aria-label="Rapor türü">${Object.entries(REPS).map(([k, l]) => opt(k, l, r.type)).join('')}</select><select id="rper" aria-label="Dönem">${Object.entries(PERIODS).map(([k, l]) => opt(k, l, r.per)).join('')}</select>${r.per === 'ozel' ? `<input type="date" id="rfrom" value="${esc(from)}" aria-label="Başlangıç"><input type="date" id="rto" value="${esc(to)}" aria-label="Bitiş">` : ''}<select id="rcat" aria-label="Kategori"><option value="">Tüm kategoriler</option>${catOpts('gider').concat(catOpts('gelir')).map(([a, b]) => opt(a, b, r.cat)).join('')}</select><span class="fill"></span><button class="btn sm" data-act="pdf">PDF</button><button class="btn sm" data-act="xlsx">Excel</button><button class="btn sm" data-act="csv">CSV</button><button class="btn sm" data-act="copyRep">Kopyala</button></div>
      <p class="note">${F.fmtDate(from)} – ${F.fmtDate(to)} · karşılaştırma: ${F.fmtDate(pfrom)} – ${F.fmtDate(pto)}</p><div class="grid">`;
    h += `<div class="kpis c12"><div><div class="lbl">Gelir</div><div class="big pos">${M(fl.inc)}</div><div class="s">${delta(fl.inc, pf.inc)}</div></div><div><div class="lbl">Gider</div><div class="big neg">${M(fl.exp)}</div><div class="s">${delta(fl.exp, pf.exp, 1)}</div></div><div><div class="lbl">Net</div><div class="big ${sgn(fl.net)}">${M(fl.net)}</div><div class="s">${delta(fl.net, pf.net)}</div></div><div><div class="lbl">Tasarruf oranı</div><div class="big">${fl.inc ? pctTxt(fl.rate) : '—'}</div></div></div>`;
    let head = [], rows = [];
    const months = []; for (let m = F.ym(from); m <= F.ym(to); m = F.ymAdd(m, 1)) months.push(m);
    if (r.type === 'ozet') {
      const cm = F.ym(T()), y = T().slice(0, 4);
      const cmp = [['Bu ay / geçen ay', [cm + '-01', F.ymEnd(cm)], [F.ymAdd(cm, -1) + '-01', F.ymEnd(F.ymAdd(cm, -1))]], ['Bu yıl / geçen yıl', [y + '-01-01', y + '-12-31'], [(y - 1) + '-01-01', (y - 1) + '-12-31']], ['Son 3 ay / önceki 3 ay', [F.ymAdd(cm, -2) + '-01', F.ymEnd(cm)], [F.ymAdd(cm, -5) + '-01', F.ymEnd(F.ymAdd(cm, -3))]], ['Son 6 ay / önceki 6 ay', [F.ymAdd(cm, -5) + '-01', F.ymEnd(cm)], [F.ymAdd(cm, -11) + '-01', F.ymEnd(F.ymAdd(cm, -6))]], ['Son 12 ay / önceki 12 ay', [F.ymAdd(cm, -11) + '-01', F.ymEnd(cm)], [F.ymAdd(cm, -23) + '-01', F.ymEnd(F.ymAdd(cm, -12))]]];
      head = ['Karşılaştırma', 'Gelir', 'Önceki gelir', 'Gider', 'Önceki gider', 'Net', 'Önceki net'];
      rows = cmp.map(([l, a, b]) => { const x = F.flows(S, ...a, filt), z = F.flows(S, ...b, filt); return [l, x.inc, z.inc, x.exp, z.exp, x.net, z.net]; });
    } else if (r.type === 'gelir') {
      head = ['Kategori', 'Tutar', 'Pay %', 'Önceki dönem']; rows = Object.entries(fl.incCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => [catName(c), v, F.pct(v, fl.inc), pf.incCat[c] || 0]);
    } else if (r.type === 'gider') {
      head = ['Ay', 'Gelir', 'Gider', 'Net', 'Tasarruf %']; rows = months.map(m => { const x = F.flows(S, m + '-01', F.ymEnd(m), filt); return [F.ymLabel(m), x.inc, x.exp, x.net, x.inc ? x.rate : '']; });
    } else if (r.type === 'kategori') {
      head = ['Kategori', 'Alt kategori', 'Tutar', 'Pay %', 'Önceki dönem'];
      for (const [c, o] of Object.entries(fl.byCat).sort((a, b) => b[1].total - a[1].total)) { rows.push([catName(c), 'Toplam', o.total, F.pct(o.total, fl.exp), (pf.byCat[c] || {}).total || 0]); for (const [s, v] of Object.entries(o.subs).sort((a, b) => b[1] - a[1])) rows.push(['', s, v, F.pct(v, fl.exp), ((pf.byCat[c] || { subs: {} }).subs[s]) || 0]); }
    } else if (r.type === 'hareket') {
      head = ['Tarih', 'Tür', 'Açıklama', 'Kategori', 'Hesap', 'Karşı hesap', 'Tutar'];
      rows = live('tx').filter(t => t.date >= from && t.date <= to && (!filt || filt(t))).sort((a, b) => a.date < b.date ? -1 : 1).map(t => [F.fmtDate(t.date), KIND[t.kind], txTitle(t), t.cat ? catName(t.cat) + (t.sub ? ' / ' + t.sub : '') : '', accName(t.acc), t.to ? accName(t.to) : '', (['gider', 'borc_odeme', 'yatirim_al', 'transfer'].includes(t.kind) ? -1 : 1) * t.amt]);
    } else if (r.type === 'borc') {
      head = ['Borç', 'Tür', 'Başlangıç', 'Kalan', 'Dönemde ana para', 'Dönemde faiz+vergi'];
      rows = live('debt').map(d => { const p = live('tx').filter(t => t.debtId === d.id && t.kind === 'borc_odeme' && t.date >= from && t.date <= to); return [d.name, DEBT[d.type], d.amount, F.debtRemaining(S, d), p.reduce((a, t) => a + (t.principal || 0), 0), p.reduce((a, t) => a + (t.interest || 0) + (t.tax || 0), 0)]; });
      rows.push(...accs().filter(a => a.type === 'kk').map(a => { const c = F.card(S, a, T()); return [a.name, 'Kredi kartı', c.limit, c.total, c.paidSince, 0]; }));
    } else if (r.type === 'birikim') {
      head = ['Ay', 'Gelir', 'Gider', 'Birikim', 'Tasarruf %', 'Kümülatif']; let cum = 0;
      rows = months.map(m => { const x = F.flows(S, m + '-01', F.ymEnd(m)); cum += x.net; return [F.ymLabel(m), x.inc, x.exp, x.net, x.inc ? x.rate : '', cum]; });
    } else if (r.type === 'netvarlik') {
      head = ['Ay sonu', 'Varlıklar', 'Borçlar', 'Net varlık', 'Harcanabilir'];
      rows = months.map(m => { const d = F.ymEnd(m) > T() ? T() : F.ymEnd(m), s = F.summary(S, d); return [F.ymLabel(m), s.assets, s.liabilities, s.net, s.liquid]; });
    }
    if (EXTRA_REP[r.type]) ({ head, rows } = EXTRA_REP[r.type](from, to, months, filt));
    if (r.type === 'hareket' && r.acc) rows = rows.filter(x => x[4] === accName(r.acc) || x[5] === accName(r.acc));
    REPORT = { head, rows, name: REPS[r.type], from, to };
    const moneyCol = (h) => !/Pay|Tasarruf|Tarih|Ay|Tür|Açıklama|Kategori|Hesap|Borç|Karşılaştırma|Alt/.test(h) || /Önceki|Başlangıç|Kalan|Dönemde/.test(h);
    const cell = (v, i) => typeof v === 'number' ? (moneyCol(head[i]) ? M(v) : pctTxt(v)) : esc(v);
    h += card(REPS[r.type], rows.length ? `<div class="chart s" style="margin-bottom:12px"><canvas id="cRep"></canvas></div><div class="scroll"><table class="stack"><thead><tr>${head.map((x, i) => `<th class="${i ? 'r' : ''}">${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((row, ri) => `<tr data-act="repRow" data-i="${ri}" style="cursor:pointer">${row.map((v, i) => `<td class="${i ? 'r' : ''}">${cell(v, i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="note">Bir satıra tıklayınca ilgili kayıtlar açılır (kategori ve ay satırları).</p>` : '<p class="empty">Bu dönem için veri yok.</p>', 'c12');
    return h + '</div>';
  },
  after() {
    const { head, rows } = REPORT; if (!rows.length) return;
    const numCols = head.map((h, i) => i).filter(i => i && rows.some(r => typeof r[i] === 'number') && !/Pay|Tasarruf|Önceki|Kümülatif|Başlangıç/.test(head[i])).slice(0, 3);
    const colors = [cssColor('--pos'), cssColor('--neg'), cssColor('--acc')];
    const type = ['gider', 'birikim', 'netvarlik', 'ozet'].includes(UI.rep.type) ? 'bar' : 'bar';
    const data = UI.rep.type === 'kategori' ? rows.filter(r => r[1] === 'Toplam') : UI.rep.type === 'hareket' ? [] : rows;
    if (!data.length) { const c = $('#cRep'); if (c) c.parentElement.remove(); return; }
    const labels = data.map(r => r[0]);
    const cols = UI.rep.type === 'kategori' ? [2] : numCols;
    chart('cRep', { type, data: { labels, datasets: cols.map((i, k) => ({ label: head[i], data: data.map(r => typeof r[i] === 'number' ? tl(r[i]) : 0), backgroundColor: UI.rep.type === 'netvarlik' ? colors[[0, 1, 2][k]] : colors[k % 3], borderRadius: 3 })) } });
  },
};
function repRow(i) {
  const row = REPORT.rows[i]; if (!row) return;
  const r = UI.rep;
  if (r.type === 'kategori' || r.type === 'gelir') { const c = F.cats(S, r.type === 'gelir' ? 'gelir' : 'gider').find(c => c.name === (row[0] || REPORT.rows.slice(0, i).reverse().find(x => x[0])[0])); if (c) { UI.f = { cat: c.id }; location.hash = r.type === 'gelir' ? 'gelirler' : 'giderler'; } }
  else if (['gider', 'birikim', 'netvarlik'].includes(r.type)) { const ym = Object.keys(F.MONTHS).map(Number).map(i2 => i2) && row[0]; const [mn, yy] = String(ym).split(' '); const idx = F.MONTHS.indexOf(mn); if (idx >= 0) { UI.ym = yy + '-' + String(idx + 1).padStart(2, '0'); location.hash = 'giderler'; } }
}
function csvText(sep = ';') {
  const { head, rows } = REPORT;
  const q = v => { let s = typeof v === 'number' ? (/Pay|Tasarruf/.test('') ? String(v) : (v / 100).toFixed(2).replace('.', ',')) : String(v ?? ''); if (/^[=+\-@]/.test(s) && typeof v !== 'number') s = "'" + s; return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [head.map(q).join(sep)].concat(rows.map(r => r.map((v, i) => typeof v === 'number' && /Pay|Tasarruf/.test(head[i]) ? String(v).replace('.', ',') : q(v)).join(sep))).join('\r\n');
}

/* ---------- Ayarlar ---------- */
P.ayarlar = {
  t: 'Ayarlar',
  html() {
    const r = rates();
    const trash = KINDS.concat('tx').flatMap(k => S[k].filter(x => x.del).map(x => ({ k, x })));
    const mode = Store.mode === 'bulut' ? `Veriler claude.ai hesabınıza bağlı özel alanda saklanıyor ve cihazlarınız arasında senkronize ediliyor. ${Store.pending.size ? Store.pending.size + ' değişiklik gönderilmeyi bekliyor.' : 'Bütün değişiklikler kaydedildi.'}` : Store.mode === 'yerel' ? 'Bulut depolamaya bağlanılamadı; veriler yalnızca bu tarayıcıda tutuluyor. Düzenli yedek alın.' : 'Bağlanıyor…';
    return `<div class="grid">
    ${card('Görünüm', `<div class="seg">${[['sistem', 'Sistem'], ['acik', 'Açık'], ['koyu', 'Koyu']].map(([k, l]) => `<button data-act="theme" data-k="${k}" class="${(S.set.theme || 'sistem') === k ? 'on' : ''}">${l}</button>`).join('')}</div>`, 'c6')}
    ${card('Veri ve senkronizasyon', `<p style="margin-top:0">${esc(mode)}</p><div class="row"><button class="btn sm" data-act="backup">Yedek indir (JSON)</button><button class="btn sm" data-act="copyBackup">Yedeği kopyala</button><label class="btn sm" for="imp">Yedekten geri yükle</label><input type="file" id="imp" accept=".json,application/json" hidden></div><p class="note">Banka şifresi, kart numarası veya PIN gibi bilgiler hiçbir alanda istenmez; girmeyin.</p>`, 'c6')}
    ${card('Döviz ve altın kurları (TL)', `<div class="mb" style="padding:0">${[['USD', 'ABD doları'], ['EUR', 'Euro'], ['GBP', 'İngiliz sterlini'], ['XAU', 'Gram altın']].map(([c, l]) => `<div class="fl"><label for="rt_${c}">${l}</label><input id="rt_${c}" inputmode="decimal" value="${esc(r[c] ? F.fmtDec(r[c]) : '')}" placeholder="0,00"></div>`).join('')}</div><div class="row" style="margin-top:10px"><button class="btn sm pri" data-act="saveRates">Kurları kaydet</button><span class="note">${S.set.ratesAt ? 'Son güncelleme: ' + esc(S.set.ratesAt) : 'Elle girilir. Otomatik fiyat kaynağı Aşama 4’te.'}</span></div>`, 'c6')}
    ${card('Uyarılar', `<div class="mb" style="padding:0"><div class="fl"><label for="bw">Bütçe uyarı eşiği (%)</label><input id="bw" inputmode="numeric" value="${esc(S.set.budWarn || 80)}"></div></div><div class="row" style="margin-top:10px"><button class="btn sm" data-act="saveWarn">Kaydet</button></div><p class="note">Ödeme hatırlatmaları her ödemenin kendi ayarında (7/3/1 gün önce ve ödeme günü) seçilir. Uygulama açıldığında Genel Bakış’ta ve menüde gösterilir.</p>`, 'c6')}
    ${card('Genel bakış düzeni', dashOrder().map((d, i) => `<div class="ord"><input type="checkbox" id="dv_${d.id}" data-act="dashTog" data-id="${d.id}"${d.on ? ' checked' : ''}><label class="fill" for="dv_${d.id}">${esc(DASH.find(x => x[0] === d.id)[1])}</label><button class="btn sm" data-act="dashMv" data-id="${d.id}" data-d="-1" aria-label="Yukarı"${i ? '' : ' disabled'}>↑</button><button class="btn sm" data-act="dashMv" data-id="${d.id}" data-d="1" aria-label="Aşağı">↓</button></div>`).join(''), 'c6')}
    ${card('Kategoriler', catManager(), 'c6')}
    ${card('Çöp kutusu', trash.length ? '<div class="list">' + trash.sort((a, b) => b.x.del - a.x.del).map(({ k, x }) => `<div class="it"><div class="fill"><div class="t">${esc(x.name || (k === 'tx' ? txTitle(x) : x.id))}</div><div class="s">${esc({ tx: 'İşlem', acc: 'Hesap', pay: 'Ödeme', debt: 'Borç', goal: 'Hedef', rule: 'Düzenli kayıt', cat: 'Kategori', bud: 'Bütçe' }[k])}${x.amt ? ' · ' + M(Math.abs(x.amt)) : ''} · silinme ${new Date(x.del).toLocaleDateString('tr-TR')}</div></div><button class="btn sm" data-act="restore" data-k="${k}" data-id="${esc(x.id)}">Geri yükle</button><button class="btn sm dng" data-act="purge" data-k="${k}" data-id="${esc(x.id)}">Kalıcı sil</button></div>`).join('') + '</div>' : '<p class="empty">Çöp kutusu boş.</p>', 'c6')}
    ${card('Örnek veriler', `<p style="margin-top:0">Uygulamayı denemek için 6 aylık gerçekçi örnek veri yükleyebilir, sonra tek tuşla silebilirsiniz.</p><div class="row"><button class="btn sm" data-act="sample">Örnek verileri yükle</button><button class="btn sm dng" data-act="unsample">Örnek verileri sil</button></div>`, 'c6')}
    </div>`;
  },
};
function catManager() {
  const ex = F.cats(S, 'gider'), inc = F.cats(S, 'gelir'), hidden = (S.set.hiddenCats || []);
  return `<details><summary style="cursor:pointer;font-weight:600">Gider kategorileri (${ex.length})</summary>${ex.map(c => `<div class="it" style="display:block"><div class="row"><b class="fill">${esc(c.name)}</b><label class="s"><input type="checkbox" data-act="essTog" data-id="${esc(c.id)}"${F.catEss(S, c.id) ? ' checked' : ''}> zorunlu</label><button class="btn sm" data-act="subAdd" data-id="${esc(c.id)}">+ Alt</button><button class="btn sm dng" data-act="catDel" data-id="${esc(c.id)}">Kaldır</button></div><div class="chips" style="margin-top:6px">${c.subs.map(s => `<span class="tag">${esc(s)} <button class="btn ghost sm" style="min-height:20px;padding:0 2px" data-act="subDel" data-id="${esc(c.id)}" data-s="${esc(s)}" aria-label="${esc(s)} kaldır">✕</button></span>`).join('')}</div></div>`).join('')}<button class="btn sm" data-act="catAdd" data-k="gider" style="margin-top:8px">+ Gider kategorisi</button></details>
  <details style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">Gelir kategorileri (${inc.length})</summary>${inc.map(c => `<div class="it"><span class="fill">${esc(c.name)}</span><button class="btn sm dng" data-act="catDel" data-id="${esc(c.id)}">Kaldır</button></div>`).join('')}<button class="btn sm" data-act="catAdd" data-k="gelir" style="margin-top:8px">+ Gelir kategorisi</button></details>
  ${hidden.length ? `<p class="note">Kaldırılan hazır kategoriler: ${hidden.map(h => `<button class="btn sm ghost" data-act="catShow" data-id="${esc(h)}">${esc(F.catName(S, h))} ↺</button>`).join('')}</p>` : ''}
  <p class="note">Kaldırılan kategorilerdeki eski kayıtlar silinmez, raporlarda görünmeye devam eder.</p>`;
}

/* ===================== Örnek veri ===================== */
function sampleData() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t = T(), cm = F.ym(t), pre = 'ornek_', X = { sample: 1 };
  const A = (id, o) => put('acc', { id: pre + id, ...o, ...X });
  A('zir', { name: 'Ziraat maaş hesabı', bank: 'Ziraat Bankası', type: 'vadesiz', cur: 'TRY', open: F.parse('42.000'), opened: F.ymAdd(cm, -6) + '-01' });
  A('isb', { name: 'İş Bankası', bank: 'İş Bankası', type: 'vadesiz', cur: 'TRY', open: F.parse('15.000'), opened: F.ymAdd(cm, -6) + '-01' });
  A('nak', { name: 'Cüzdan', type: 'nakit', cur: 'TRY', open: F.parse('2.500'), opened: F.ymAdd(cm, -6) + '-01' });
  A('vad', { name: 'Vadeli hesap', bank: 'Ziraat Bankası', type: 'vadeli', cur: 'TRY', open: F.parse('120.000'), opened: F.ymAdd(cm, -6) + '-01' });
  A('usd', { name: 'Dolar hesabı', bank: 'İş Bankası', type: 'doviz', cur: 'USD', open: F.parse('1.500'), opened: F.ymAdd(cm, -6) + '-01' });
  A('kk', { name: 'Bonus kart', bank: 'Garanti BBVA', type: 'kk', cur: 'TRY', open: 0, limit: F.parse('60.000'), cutDay: 10, dueDay: 20, payAcc: pre + 'zir', opened: F.ymAdd(cm, -6) + '-01' });
  if (!rates().USD) setS({ rates: { ...rates(), USD: F.dec('42,50', 6), EUR: F.dec('49,80', 6), XAU: F.dec('5.750', 6) }, ratesAt: F.fmtDate(t) + ' (örnek)' });
  const tx = (id, o) => putTx({ id: pre + id, ts: 0, ...o, ...X });
  const salary = F.parse('64.500');
  for (let i = 6; i >= 0; i--) {
    const m = F.ymAdd(cm, -i), d = n => m + '-' + String(n).padStart(2, '0');
    if (d(15) <= t) tx('maas' + i, { kind: 'gelir', amt: salary + (i < 3 ? F.parse('3.200') : 0), acc: pre + 'zir', cat: 'maas', date: d(15), desc: 'Maaş', rule: pre + 'rmaas' });
    const exps = [['market', 'Market', [3, 9, 16, 23, 28], 900, 2600, 'kk', 'Migros'], ['arac', 'Akaryakıt', [6, 19], 1800, 2600, 'kk', 'Shell'], ['market', 'Restoran', [12, 26], 700, 1800, 'kk', 'Restoran'], ['market', 'Kahve', [4, 11, 18, 25], 90, 180, 'nak', 'Kahve'], ['giyim', 'Kıyafet', [21], 900, 3500, 'kk', 'LC Waikiki'], ['saglik', 'İlaç', [8], 150, 600, 'nak', 'Eczane'], ['eglence', 'Dijital abonelikler', [2], 229, 229, 'kk', 'Netflix'], ['aile', 'Çocuk ihtiyaçları', [13], 600, 2200, 'zir', 'Çocuk ihtiyaçları']];
    for (const [cat, sub, days, mn, mx, acc, desc] of exps) for (const dd of days) { if (d(dd) > t) continue; const amt = Math.round((mn + rnd() * (mx - mn))) * 100; tx(`${sub}${i}_${dd}`, { kind: 'gider', amt, acc: pre + acc, cat, sub, date: d(dd), desc, method: acc === 'kk' ? 'Kredi kartı' : acc === 'nak' ? 'Nakit' : 'Banka kartı' }); }
    const bills = [['Kira', 'ev', 'Kira', 1, 18000, 18000], ['Elektrik', 'ev', 'Elektrik', 22, 650, 1100], ['Doğalgaz', 'ev', 'Doğalgaz', 24, 400, 2400], ['İnternet', 'ev', 'İnternet', 18, 549, 549], ['Telefon', 'ev', 'Telefon', 17, 420, 420]];
    for (const [n, c, s, dd, mn, mx] of bills) if (d(dd) < t && i > 0 || (i === 0 && d(dd) < t)) tx(`b${n}${i}`, { kind: 'gider', amt: Math.round(mn + rnd() * (mx - mn)) * 100, acc: pre + 'zir', cat: c, sub: s, date: d(dd), desc: n, payId: pre + 'p' + n });
    if (d(5) <= t) tx('nak' + i, { kind: 'transfer', amt: F.parse('2.000'), acc: pre + 'zir', to: pre + 'nak', date: d(5), desc: 'ATM' });
    if (i > 0 && d(20) <= t) { const cut = d(10), owed = Math.max(0, -(F.balances(S, cut)[pre + 'kk'] || 0)); if (owed) tx('kkode' + i, { kind: 'transfer', amt: owed, acc: pre + 'zir', to: pre + 'kk', date: d(19), desc: 'Bonus kart ekstre ödemesi', cardPay: 1 }); }
    if (d(16) <= t) tx('bir' + i, { kind: 'transfer', amt: F.parse('7.500'), acc: pre + 'zir', to: pre + 'vad', date: d(16), desc: 'Birikime aktarım' });
  }
  put('rule', { id: pre + 'rmaas', kind: 'gelir', name: 'Maaş', amt: salary + F.parse('3.200'), acc: pre + 'zir', cat: 'maas', sub: '', freq: 'aylik', day: 15, next: t.slice(8) >= '15' ? F.ymAdd(cm, 1) + '-15' : cm + '-15', active: 1, ...X });
  const bills2 = [['Kira', 18000, 1, 'Kira'], ['Elektrik', 900, 22, 'Elektrik'], ['Doğalgaz', 1800, 24, 'Doğalgaz'], ['İnternet', 549, 18, 'İnternet'], ['Telefon', 420, 17, 'Telefon']];
  for (const [n, a, dd, pc] of bills2) { let due = cm + '-' + String(dd).padStart(2, '0'); if (due < t && S.tx.some(x => x.id === pre + 'b' + n + '0')) due = F.ymAdd(cm, 1) + '-' + String(dd).padStart(2, '0'); const m = F.PAYCAT[pc]; put('pay', { id: pre + 'p' + n, name: n, amt: a * 100, due, day: dd, pcat: pc, cat: m[0], sub: m[1], acc: pre + 'zir', freq: 'aylik', remind: [7, 3, 1, 0], active: 1, ...X }); }
  put('pay', { id: pre + 'pMTV', name: 'MTV 1. taksit', amt: F.parse('3.450'), due: F.ymAdd(cm, 1) + '-31' > '0' ? F.addMonths(cm + '-01', 1, 31) : '', day: 31, pcat: 'MTV', cat: 'arac', sub: 'MTV', acc: pre + 'zir', freq: 'tek', remind: [7, 3, 1, 0], active: 1, ...X });
  const dbt = { id: pre + 'kredi', name: 'İhtiyaç kredisi', type: 'ihtiyac', amount: F.parse('80.000'), start: F.ymAdd(cm, -4) + '-05', rate: F.dec('3,29', 6), taxPct: F.dec('30', 6), installment: F.parse('6.900'), term: 24, paidBefore: 0, dueDay: 5, acc: pre + 'zir', ...X };
  put('debt', dbt);
  for (let i = 3; i >= 0; i--) { const d = F.ymAdd(cm, -i) + '-05'; if (d > t) continue; const sp = F.split(F.debtRemaining(S, dbt), dbt.rate, dbt.taxPct, dbt.installment); tx('kt' + i, { kind: 'borc_odeme', debtId: dbt.id, acc: pre + 'zir', amt: sp.total, principal: sp.principal, interest: sp.interest, tax: sp.tax, date: d, desc: 'İhtiyaç kredisi taksiti', payId: pre + 'pkredi' }); }
  put('pay', { id: pre + 'pkredi', name: 'İhtiyaç kredisi taksiti', amt: dbt.installment, due: (t.slice(8) >= '05' ? F.ymAdd(cm, 1) : cm) + '-05', day: 5, pcat: 'Kredi taksiti', debtId: dbt.id, acc: pre + 'zir', freq: 'aylik', remind: [7, 3, 1, 0], active: 1, ...X });
  [['market', 12000], ['arac', 5000], ['giyim', 3000], ['eglence', 2000]].forEach(([c, l]) => put('bud', { id: pre + 'b' + c, cat: c, sub: '', limit: l * 100, ...X }));
  put('goal', { id: pre + 'g1', name: 'Acil durum fonu', kind: 'acil', target: F.parse('250.000'), start: F.parse('120.000'), date: F.addMonths(t, 14), monthly: F.parse('7.500'), hist: [1, 2, 3, 4, 5].map(i => ({ date: F.ymAdd(cm, -i) + '-16', amt: F.parse('7.500') })), ...X });
  put('goal', { id: pre + 'g2', name: 'Araç peşinatı', kind: 'arac', target: F.parse('250.000'), start: F.parse('40.000'), date: F.addMonths(t, 24), monthly: F.parse('5.000'), hist: [], ...X });
  if (!S.set.saveTarget) setS({ saveTarget: '20' });
}
function unsample() {
  for (const k of KINDS) for (const x of S[k].filter(x => x.sample)) drop(k, x.id);
  const months = new Set(S.tx.filter(t => t.sample).map(t => F.ym(t.date)));
  S.tx = S.tx.filter(t => !t.sample); months.forEach(m => persist('txm/' + m));
  if ((S.set.ratesAt || '').includes('örnek')) setS({ rates: {}, ratesAt: '' });
}

/* ===================== Yedekleme ===================== */
const backupText = () => JSON.stringify({ app: 'kisisel-finans', v: 1, at: new Date().toISOString(), data: { ...S } }, null, 1);
async function download(name, text, mime) {
  if (window.AndroidApp) { // Android uygulaması: dosya İndirilenler › Bütçem klasörüne yazılır
    try {
      const blob = text instanceof Blob ? text : new Blob([text], { type: mime });
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
      const st = window.AndroidApp.save(name, b64, mime || blob.type || '');
      if (st === 'izin') { toast('Dosya kaydetme izni verip tekrar deneyin.'); return true; }
      return st === 'ok';
    } catch { return false; }
  }
  try {
    const d = window.claude && await claude.use('downloads');
    if (d) { await d.save({ filename: name, data: text, mimeType: mime }); return true; }
  } catch (e) { if (e && /cancel|declin|abort/i.test(e.code || e.message || '')) return false; }
  try { const b = new Blob([text], { type: mime }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); return true; } catch { }
  return false;
}
async function copyText(text, what) { try { await navigator.clipboard.writeText(text); toast(what + ' panoya kopyalandı.'); } catch { toast('Kopyalanamadı.'); } }
async function restoreFrom(file) {
  let j; try { j = JSON.parse(await file.text()); } catch { toast('Dosya okunamadı: geçerli bir JSON değil.'); return; }
  const d = j && j.data; if (!d || j.app !== 'kisisel-finans' || !Array.isArray(d.tx) || !Array.isArray(d.acc)) { toast('Bu dosya bir Bütçem yedeği değil.'); return; }
  if (!(await confirmBox('Yedekten geri yüklensin mi?', `Yedek tarihi: ${new Date(j.at).toLocaleString('tr-TR')}. ${d.tx.length} işlem, ${d.acc.length} hesap. Mevcut bütün veriler bu yedekle değiştirilecek.`, 'Geri yükle'))) return;
  const paths = new Set(['set']);
  for (const k of KINDS) { for (const x of S[k]) paths.add(k + '/' + x.id); for (const x of (d[k] || [])) paths.add(k + '/' + x.id); }
  for (const t of S.tx.concat(d.tx)) paths.add('txm/' + F.ym(t.date));
  for (const k of KINDS) S[k] = Array.isArray(d[k]) ? d[k] : [];
  S.tx = d.tx; S.set = d.set || {};
  paths.forEach(persist); toast('Yedek geri yüklendi.'); changed();
}

/* ===================== Gezinme ve çizim ===================== */
const ICON = { genel: 'M3 12l9-8 9 8M5 10v10h14V10', giderler: 'M4 6h16M4 12h16M4 18h10', odemeler: 'M7 3v4M17 3v4M4 8h16v12H4z', menu: 'M4 6h16M4 12h16M4 18h16' };
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
function nav() {
  const n = reminders().filter(r => r.level !== 'yaklasan').length;
  $('#side').innerHTML = `<div class="brand"><i></i>Bütçem</div>` + NAV.map(([k, l]) => `<a href="#${k}" class="${UI.route === k ? 'on' : ''}"${UI.route === k ? ' aria-current="page"' : ''}>${l}${k === 'odemeler' && n ? `<b>${n}</b>` : ''}</a>`).join('');
  $('#bot').innerHTML = `<a href="#genel" class="${UI.route === 'genel' ? 'on' : ''}">${svg(ICON.genel)}Genel</a><a href="#giderler" class="${UI.route === 'giderler' ? 'on' : ''}">${svg(ICON.giderler)}Giderler</a><button class="plus" data-act="quick" aria-label="Hızlı işlem ekle"><span>+</span></button><a href="#odemeler" class="${UI.route === 'odemeler' ? 'on' : ''}">${svg(ICON.odemeler)}Ödemeler${n ? ` (${n})` : ''}</a><button data-act="menu">${svg(ICON.menu)}Menü</button>`;
}
function paintBanner() { const b = $('#banner'); if (!b) return; const msg = bannerText(); b.hidden = !msg; b.textContent = msg; }
const bannerText = () => Store.err || (Store.mode === 'yerel' ? 'Bulut depolamaya ulaşılamadı: veriler yalnızca bu tarayıcıda saklanıyor. Ayarlar › Yedek indir ile düzenli yedek alın.' : Store.pending.size && !navigator.onLine ? `Çevrimdışısınız: ${Store.pending.size} değişiklik bağlantı gelince gönderilecek.` : '');
function render() {
  applyTheme();
  const h = location.hash.slice(1); UI.route = P[h] ? h : 'genel';
  nav();
  const pg = P[UI.route], fe = document.activeElement, fid = fe && fe.id, sel = fe && fe.selectionStart;
  while (charts.length) charts.pop().destroy();
  $('#main').innerHTML = `<div class="banner" id="banner" hidden></div><div class="top"><h1>${pg.t}</h1>${pg.top ? pg.top() : ''}</div>` + pg.html();
  paintBanner();
  document.title = pg.t + ' · Bütçem';
  try { pg.after && pg.after(); } catch (e) { console.error(e); }
  if (fid && !dlg.open) { const el = document.getElementById(fid); if (el && el !== document.activeElement && $('#main').contains(el)) { el.focus(); try { if (sel != null) el.setSelectionRange(sel, sel); } catch { } } }
}
function applyTheme() { const th = S.set.theme; document.documentElement.style.colorScheme = th === 'acik' ? 'light' : th === 'koyu' ? 'dark' : ''; }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());
addEventListener('hashchange', () => { if (location.hash.slice(1) !== 'hesaplar') UI.accOpen = null; window.scrollTo(0, 0); render(); });

/* ===================== Olaylar ===================== */
function quickMenu() {
  dlg.innerHTML = `<div class="mh"><h3>Hızlı işlem</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="menu-grid">${[['gelir', 'Gelir ekle'], ['gider', 'Gider ekle'], ['transfer', 'Transfer yap'], ['odeme', 'Ödeme ekle'], ['yatirim', 'Yatırım ekle'], ['borc', 'Borç ekle']].map(([k, l]) => `<a href="#" data-act="q" data-k="${k}">${l}</a>`).join('')}</div>`;
  dlg.onclick = e => { if (e.target.closest('[data-x]')) dlg.close(); };
  dlg.showModal();
}
function quick(k) {
  if (dlg.open) dlg.close();
  if (k === 'gelir' || k === 'gider' || k === 'transfer') txForm(k);
  else if (k === 'odeme') payForm();
  else if (k === 'borc') debtForm();
  else if (k === 'yatirim') tradeForm();
}
const ACT = {
  quick: quickMenu, q: e => quick(e.dataset.k),
  menu: () => { dlg.innerHTML = `<div class="mh"><h3>Menü</h3><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></div><div class="menu-grid">${NAV.map(([k, l]) => `<a href="#${k}" class="${UI.route === k ? 'on' : ''}">${l}</a>`).join('')}</div>`; dlg.onclick = e => { if (e.target.closest('[data-x]') || e.target.closest('a')) dlg.close(); }; dlg.showModal(); },
  ym: e => { const d = +e.dataset.d; UI.ym = d ? F.ymAdd(UI.ym, d) : F.ym(T()); render(); },
  gran: e => { UI.gran = e.dataset.k; render(); },
  newTx: e => txForm(e.dataset.k, null, e.dataset.acc ? (e.dataset.k === 'transfer' ? { acc: e.dataset.acc } : { acc: e.dataset.acc }) : {}),
  editTx: e => editTx(e.dataset.id),
  newAcc: e => { accForm(); if (e.dataset.k) { FORM.setV('type', e.dataset.k); FORM.sync(); } },
  accOpen: e => { UI.accOpen = e.dataset.id; render(); window.scrollTo(0, 0); },
  accBack: () => { UI.accOpen = null; render(); },
  accEdit: e => accForm(accOf(e.dataset.id)),
  accAdj: e => adjustForm(accOf(e.dataset.id)),
  rule: e => { const r = S.rule.find(x => x.id === e.dataset.id); ruleForm(r.kind, r); },
  newRule: e => ruleForm(e.dataset.k),
  clrF: () => { UI.f = {}; render(); },
  goCat: e => goCat(e.dataset.id),
  newPay: () => payForm(), payEdit: e => payForm(S.pay.find(p => p.id === e.dataset.id)),
  payDone: e => { const p = allPays().find(p => p.id === e.dataset.id); if (p) payDone(p); },
  ptab: e => { UI.ptab = e.dataset.k; render(); }, hz: e => { UI.hz = +e.dataset.k; render(); },
  cardPay: e => { const a = accOf(e.dataset.id), c = F.card(S, a, T()), d = cardDues().find(p => p.cardId === a.id); if (d) payDone(d); else txForm('transfer', null, { to: a.id, acc: a.payAcc || (accs().find(x => x.type === 'vadesiz') || {}).id, amt: c.total }); },
  newDebt: () => debtForm(), debtEdit: e => debtForm(S.debt.find(d => d.id === e.dataset.id)), extraPay: e => extraPay(S.debt.find(d => d.id === e.dataset.id)),
  newBud: () => budForm(), budEdit: e => budForm(S.bud.find(b => b.id === e.dataset.id)),
  saveTarget: () => { const v = $('#stg').value.trim(); if (v && Number.isNaN(F.dec(v, 6))) return toast('Geçerli bir oran girin.'); setS({ saveTarget: v }); changed(); },
  newGoal: () => goalForm(), goalEdit: e => goalForm(S.goal.find(g => g.id === e.dataset.id)), goalAdd: e => goalAdd(S.goal.find(g => g.id === e.dataset.id)),
  dashEdit: () => { location.hash = 'ayarlar'; },
  dashMv: e => { const o = dashOrder(), i = o.findIndex(x => x.id === e.dataset.id), j = i + +e.dataset.d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setS({ dash: o }); changed(); },
  theme: e => { setS({ theme: e.dataset.k }); changed(); },
  saveRates: () => {
    const r = {}; for (const c of ['USD', 'EUR', 'GBP', 'XAU']) { const v = $('#rt_' + c).value.trim(); if (!v) continue; const x = F.dec(v, 6); if (Number.isNaN(x) || x <= 0) return toast(c + ' kuru geçersiz.'); r[c] = x; }
    setS({ rates: r, ratesAt: new Date().toLocaleString('tr-TR') }); toast('Kurlar kaydedildi.'); changed();
  },
  saveWarn: () => { const v = parseInt($('#bw').value, 10); if (!(v > 0 && v <= 100)) return toast('1-100 arası girin.'); setS({ budWarn: v }); changed(); },
  backup: async () => { if (!(await download('butcem-yedek-' + T() + '.json', backupText(), 'application/json'))) toast('İndirme yapılamadı; “Yedeği kopyala” düğmesini kullanın.'); },
  copyBackup: () => copyText(backupText(), 'Yedek'),
  csv: async () => { if (!REPORT.rows.length) return toast('Dışa aktarılacak veri yok.'); if (!(await download(REPORT.name.replace(/\s+/g, '-').toLowerCase() + '_' + REPORT.from + '_' + REPORT.to + '.csv', '\ufeff' + csvText(), 'text/csv'))) toast('İndirme yapılamadı; “Tabloyu kopyala” kullanın.'); },
  copyRep: () => copyText(csvText('\t'), 'Tablo'),
  repRow: e => repRow(+e.dataset.i),
  restore: e => { const k = e.dataset.k, x = S[k].find(y => y.id === e.dataset.id); const r = { ...x }; delete r.del; if (k === 'tx') putTx(r); else put(k, r); toast('Geri yüklendi.'); changed(); },
  purge: async e => { if (!(await confirmBox('Kalıcı olarak silinsin mi?', 'Bu işlem geri alınamaz.', 'Kalıcı sil'))) return; if (e.dataset.k === 'tx') dropTx(e.dataset.id); else drop(e.dataset.k, e.dataset.id); changed(); },
  sample: async () => { if (live('acc').some(a => !a.sample) && !(await confirmBox('Örnek veriler eklensin mi?', 'Örnek kayıtlar mevcut verilerinizin yanına “örnek” işaretiyle eklenir ve daha sonra tek tuşla silinebilir.', 'Ekle'))) return; sampleData(); runRecurring(); toast('Örnek veriler yüklendi.'); location.hash = 'genel'; changed(); },
  unsample: async () => { if (!(await confirmBox('Örnek veriler silinsin mi?', 'Yalnızca örnek olarak yüklenen kayıtlar silinir; kendi kayıtlarınız kalır.', 'Sil'))) return; unsample(); toast('Örnek veriler silindi.'); changed(); },
  catAdd: e => { const k = e.dataset.k; openForm({ title: (k === 'gelir' ? 'Gelir' : 'Gider') + ' kategorisi ekle', fields: [{ id: 'name', l: 'Kategori adı', t: 'text', req: 1 }, { id: 'subs', l: 'Alt kategoriler (virgülle)', t: 'text', show: () => k === 'gider' }, { id: 'ess', l: 'Zorunlu gider', t: 'check', show: () => k === 'gider' }], onSave: v => put('cat', { id: F.uid('c'), type: k, name: v.name.trim(), subs: (v.subs || '').split(',').map(s => s.trim()).filter(Boolean), ess: !!v.ess }) }); },
  catDel: async e => { const id = e.dataset.id, own = S.cat.find(c => c.id === id); if (!(await confirmBox('Kategori kaldırılsın mı?', 'Eski kayıtlar korunur.', 'Kaldır'))) return; if (own) put('cat', { ...own, del: Date.now() }); else setS({ hiddenCats: [...new Set((S.set.hiddenCats || []).concat(id))] }); changed(); },
  catShow: e => { setS({ hiddenCats: (S.set.hiddenCats || []).filter(x => x !== e.dataset.id) }); changed(); },
  subAdd: e => { const id = e.dataset.id; openForm({ title: 'Alt kategori ekle', fields: [{ id: 'name', l: 'Alt kategori adı', t: 'text', req: 1 }], onSave: v => { const x = { ...(S.set.subExtra || {}) }; x[id] = [...new Set((x[id] || []).concat(v.name.trim()))]; const h = { ...(S.set.subHidden || {}) }; h[id] = (h[id] || []).filter(s => s !== v.name.trim()); setS({ subExtra: x, subHidden: h }); } }); },
  subDel: e => { const id = e.dataset.id, s = e.dataset.s, h = { ...(S.set.subHidden || {}) }; h[id] = [...new Set((h[id] || []).concat(s))]; setS({ subHidden: h }); changed(); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.tagName === 'INPUT') return;
  const fn = ACT[el.dataset.act]; if (!fn) return;
  if (el.tagName === 'A') e.preventDefault();
  fn(el);
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-act]')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('change', e => {
  const el = e.target;
  if (el.matches('[data-act=dashTog]')) { const o = dashOrder().map(x => x.id === el.dataset.id ? { ...x, on: el.checked } : x); setS({ dash: o }); changed(); }
  else if (el.matches('[data-act=essTog]')) { setS({ essOverride: { ...(S.set.essOverride || {}), [el.dataset.id]: el.checked } }); changed(); }
  else if (el.id === 'fcat') { UI.f.cat = el.value; render(); } else if (el.id === 'facc') { UI.f.acc = el.value; render(); }
  else if (el.id === 'rtype') { UI.rep.type = el.value; render(); } else if (el.id === 'rper') { UI.rep.per = el.value; render(); }
  else if (el.id === 'rcat') { UI.rep.cat = el.value; render(); } else if (el.id === 'rfrom') { UI.rep.from = el.value; render(); } else if (el.id === 'rto') { UI.rep.to = el.value; render(); }
  else if (el.id === 'efm') { setS({ efMonths: +el.value }); changed(); }
  else if (el.id === 'imp' && el.files[0]) { restoreFrom(el.files[0]); el.value = ''; }
});
let qT = 0;
document.addEventListener('input', e => { if (e.target.id === 'fq') { clearTimeout(qT); const v = e.target.value; qT = setTimeout(() => { UI.f.q = v; render(); }, 250); } });


