// Wydatki: lista miesiąca, formularz (podział, paragon), rozliczenie grupy
import * as db from './db.js';
import { state } from './db.js';
import { view, esc, parseNum, go, back, toast, guard, signCls, pills, bindPills, picked, icon, sugRow, bindSugRow } from './ui.js';
import { keypadHTML, bindKeypad, fmtAmountText } from './keypad.js';
import { wtabs, budgetMonth, jointBalance } from './budzet.js';
import { r2, fmtMoney, fmtDate, fmtDateLong, today, monthKey, monthName, addMonth, inGroupCur, owedBy,
         balances, settle, totalSpent } from './split.js';

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'CZK', 'HUF', 'CHF', 'NOK', 'SEK', 'DKK', 'RON', 'BGN', 'TRY', 'UAH', 'GEL'];

// ------------------------------------------------------------- wiersz wydatku
export function expenseRow(e, g) {
  const c = db.category(e.category_id);
  const cur = g?.currency || 'PLN';
  if (e.kind === 'transfer') {
    const to = (e.shares || [])[0]?.p;
    return `<a class="xrow" href="#wydatek?g=${e.group_id}&id=${e.id}">
      <span class="ic">⇄</span>
      <span class="tt"><b>${esc(db.personName(e.paid_by))} → ${esc(db.personName(to))}</b><small>zwrot · ${fmtDate(e.spent_on)}</small></span>
      <span class="am muted">${fmtMoney(inGroupCur(e), cur)}</span></a>`;
  }
  const who = e.source === 'joint' ? 'konto wspólne' : esc(db.personName(e.paid_by));
  const me = db.mePerson(e.group_id);
  const mine = me && e.source !== 'joint' ? owedBy(e)[me.id] : null;
  const foreign = e.currency !== cur ? ` <small>${fmtMoney(e.amount, e.currency)}</small>` : '';
  return `<a class="xrow" href="#wydatek?g=${e.group_id}&id=${e.id}">
    <span class="ic">${esc(c?.icon || '•')}</span>
    <span class="tt"><b>${esc(e.title || c?.name || 'Wydatek')}</b><small>${who}${mine != null ? ` · mój udział ${fmtMoney(mine, cur)}` : ''}${e.receipt_path ? ` · ${icon('receipt', 'ic-svg ic-inline')}` : ''}</small></span>
    <span class="am">${e._pending ? icon('clock', 'ic-svg ic-inline') + ' ' : ''}${fmtMoney(inGroupCur(e), cur)}${foreign}</span></a>`;
}

export function groupedList(list, g) {
  if (!list.length) return '<p class="muted center pad">Brak wydatków.</p>';
  let out = '', day = null;
  for (const e of list) {
    if (e.spent_on !== day) { day = e.spent_on; out += `<div class="day">${fmtDateLong(day)}</div>`; }
    out += expenseRow(e, g);
  }
  return out;
}

// Karta salda grupy z przyciskiem rozliczenia
export function balanceCard(g, title = 'Saldo') {
  const people = db.peopleOf(g.id);
  const bal = balances(people, db.expensesOf(g.id));
  const tr = settle(bal);
  return `<section class="card">
    <div class="row between"><h2>${title}</h2><a class="btn small" href="#rozlicz?g=${g.id}">Rozlicz</a></div>
    ${tr.length ? tr.map(t => `<div class="kvrow"><span>${esc(db.personName(t.from))} → ${esc(db.personName(t.to))}</span><b>${fmtMoney(t.amount, g.currency)}</b></div>`).join('')
      : '<p class="muted">Wszyscy rozliczeni.</p>'}
  </section>`;
}

// ------------------------------------------------------------- Wydatki → Miesiąc
let showAllCats = false;
export function renderExpenses(params) {
  const g = db.homeGroup();
  if (!g) { view.innerHTML = '<p class="muted center">Ładowanie…</p>'; return; }
  const m = params.m || monthKey(today());
  const cur = m === monthKey(today());
  const withTrips = params.t === '1';
  const catF = params.c ?? null;
  const tripIds = new Set(state.groups.filter(x => x.kind === 'trip' && x.currency === 'PLN').map(x => x.id));
  const inMonth = state.expenses.filter(e => monthKey(e.spent_on) === m && (e.group_id === g.id || (withTrips && tripIds.has(e.group_id))));
  const spend = inMonth.filter(e => e.kind !== 'transfer');
  const total = totalSpent(spend);
  const byCat = {};
  for (const e of spend) byCat[e.category_id || ''] = (byCat[e.category_id || ''] || 0) + inGroupCur(e);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const max = cats[0]?.[1] || 1;
  const q = (mm, t = withTrips, c = null) => `#wydatki?m=${mm}${t ? '&t=1' : ''}${c != null ? '&c=' + encodeURIComponent(c) : ''}`;

  // ile zostało (budżet konta wspólnego) albo ile wydano
  const b = state.budgetReady && state.budget?.monthly_limit != null ? budgetMonth(m) : null;
  let money, forecast = '';
  if (b && b.limit != null) {
    const pct = Math.min(100, Math.max(0, b.spent / b.limit * 100));
    money = `<span class="mv num">${fmtMoney(cur ? b.left : b.spent)}</span><span class="ml">${cur ? `zostało z ${fmtMoney(b.limit)} na koncie wspólnym` : `wydane z konta wspólnego, limit ${fmtMoney(b.limit)}`}</span>
      <span class="mbar" role="img" aria-label="Wykorzystano ${Math.round(pct)}% limitu"><i style="width:${pct}%"></i></span>`;
    if (cur) { const end = r2(b.limit - b.forecast); forecast = end >= 0 ? `do końca miesiąca zostanie ok. ${fmtMoney(Math.round(end))}` : `do końca miesiąca zabraknie ok. ${fmtMoney(Math.round(-end))}`; }
  } else money = `<span class="mv num">${fmtMoney(total)}</span><span class="ml">wydane razem</span>`;
  const tr = settle(balances(db.peopleOf(g.id), db.expensesOf(g.id)));
  const list = catF == null ? inMonth : inMonth.filter(e => e.kind !== 'transfer' && (e.category_id || '') === catF);
  const fc = catF != null ? db.category(catF) : null;

  view.innerHTML = `${wtabs('lista')}
    <a class="fab" href="#wydatek?g=${g.id}" aria-label="Dodaj wydatek">${icon('plus')}<span>Wydatek</span></a>
    <div class="monthnav"><a class="btn small" href="${q(addMonth(m, -1))}" aria-label="Poprzedni miesiąc">‹</a><b>${monthName(m)}</b><a class="btn small" href="${q(addMonth(m, 1))}" aria-label="Następny miesiąc">›</a></div>
    <a class="money mleft" href="#budzet${cur ? '' : '?m=' + m}">${money}</a>
    ${forecast ? `<p class="forecast${forecast.includes('zabraknie') ? ' neg' : ''}">${forecast}</p>` : ''}
    ${cats.length ? `<h2 class="sh">Na co</h2><div class="nacol${showAllCats ? ' all' : ''}">${cats.map(([id, v], i) => { const c = db.category(id);
      return `<a class="cbar${i >= 3 ? ' extra' : ''}${catF === id ? ' on' : ''}" href="${catF === id ? q(m) : q(m, withTrips, id)}" data-name="${esc(c?.name || 'Bez kategorii')}">
        <span class="cn">${esc(c?.icon || '•')} ${esc(c?.name || 'Bez kategorii')}</span><span class="num cv">${fmtMoney(v)}</span><i><b style="width:${Math.max(2, v / max * 100)}%"></b></i></a>`; }).join('')}
      ${cats.length > 3 && !showAllCats ? `<button type="button" class="linkbtn" id="catMoreBars">Pokaż ${cats.length - 3} pozostałe</button>` : ''}</div>` : ''}
    <label class="check small"><input type="checkbox" id="wt" ${withTrips ? 'checked' : ''}> uwzględnij wyjazdy (w zł)</label>
    <div class="jointrow"><span class="tt"><b>Konto wspólne</b><small>${state.budget ? `stan wg aplikacji <span class="num">${fmtMoney(jointBalance())}</span>` : 'ustaw stan i limit w budżecie'}</small></span>
      <a class="btn small" href="#wplata">${icon('plus')} Wpłata</a><a class="btn small" href="#import">Import z banku</a><a class="btn small" href="#budzet">Budżet i limit</a></div>
    <div class="saldo"><span><span class="sl">Saldo</span>${tr.length ? tr.map(t => `<span class="st">${esc(db.personName(t.from))} → ${esc(db.personName(t.to))} <b class="num">${fmtMoney(t.amount, g.currency)}</b></span>`).join('') : '<span class="st">Wszyscy rozliczeni</span>'}</span>
      <a class="btn small" href="#rozlicz?g=${g.id}">Rozlicz</a></div>
    ${fc || catF === '' ? `<p class="catfilter">Tylko: ${esc(fc ? fc.icon + ' ' + fc.name : 'Bez kategorii')} <a class="btn small" href="${q(m)}">Pokaż wszystkie</a></p>` : ''}
    <section class="slist explist">${groupedList(list, g)}</section>
    <a class="btn allexp" href="#szukaj">${icon('search')} Wszystkie wydatki</a>`;
  view.querySelector('#wt').onchange = e => go(q(m, e.target.checked).slice(1));
  view.querySelector('#catMoreBars')?.addEventListener('click', () => { showAllCats = true; view.querySelector('.nacol').classList.add('all'); view.querySelector('#catMoreBars').remove(); });
}

// ------------------------------------------------------------- podpowiedzi sklepów
// Najczęstsze nazwy z historii (ostatnie 12 mies.) z ostatnio użytą kategorią i płatnikiem
export function shopHints(groupId) {
  const since = new Date(Date.now() - 365 * 864e5).toLocaleDateString('sv-SE');
  const map = new Map();
  for (const e of state.expenses) {   // lista jest od najnowszych
    if (e.kind !== 'expense' || !e.title || e.spent_on < since || e.recurring_id) continue;
    const k = e.title.trim().toLowerCase();
    const x = map.get(k) || { title: e.title.trim(), n: 0, cat: e.category_id, payer: e.source === 'joint' ? 'joint' : e.paid_by, group: e.group_id };
    x.n++; map.set(k, x);
  }
  for (const r of state.rules || []) { const k = (r.title || '').trim().toLowerCase(); if (k && !map.has(k)) map.set(k, { title: r.title, n: 0, cat: r.category_id }); }
  return [...map.values()].sort((a, b) => (b.group === groupId) - (a.group === groupId) || b.n - a.n);
}

// ------------------------------------------------------------- formularz
export function renderExpenseForm(params) {
  const g = db.groupById(params.g) || db.homeGroup();
  if (!g) { view.innerHTML = '<p class="muted center">Ładowanie…</p>'; return; }
  const e = params.id ? state.expenses.find(x => x.id === params.id) : null;
  if (params.id && !e) { view.innerHTML = '<p class="muted center">Nie znaleziono wydatku.</p>'; return; }
  if (e?.kind === 'transfer') return renderTransfer(g, e);

  const isHome = g.kind === 'home';
  const people = db.peopleOf(g.id);
  const me = db.mePerson(g.id) || people[0];
  const shareOf = id => (e?.shares || []).find(s => s.p === id);
  const mode0 = e?.split_mode || 'equal';
  const payer0 = e ? (e.source === 'joint' ? 'joint' : e.paid_by) : me?.id;
  const cur0 = e?.currency || g.currency;
  let receiptFile = null, removeReceipt = false;
  const hints = shopHints(g.id);
  const sugItems = hints.map(h => ({ value: h.title, label: `${esc(db.category(h.cat)?.icon || '')} ${esc(h.title)}` }));
  let catTouched = !!(e?.category_id || params.cat), payerTouched = !!e;

  // kategorie: 3 najczęstsze na wierzchu, reszta po „Więcej”
  const since = new Date(Date.now() - 365 * 864e5).toLocaleDateString('sv-SE');
  const use = new Map();
  for (const x of state.expenses) if (x.group_id === g.id && x.category_id && x.spent_on >= since) use.set(x.category_id, (use.get(x.category_id) || 0) + 1);
  const topCats = [...state.categories].sort((a, b) => (use.get(b.id) || 0) - (use.get(a.id) || 0)).slice(0, 3).map(c => c.id);
  const amt0 = e ? String(e.amount).replace('.', ',') : '';

  view.innerHTML = `
    <form id="xf" class="xform" autocomplete="off">
      ${g.kind === 'trip' ? `<p class="muted small" style="margin:0">${esc(g.name)}</p>` : ''}
      <div class="amt-row">
        <div class="amt-big" tabindex="0" role="textbox" aria-label="Kwota" aria-readonly="false" aria-live="polite"><span class="v num">${esc(amt0)}</span><span class="caret" aria-hidden="true"></span></div>
        ${isHome && cur0 === 'PLN' ? '<span class="cur num">zł</span>' : `<select name="currency" aria-label="Waluta">${[...new Set([g.currency, cur0, ...CURRENCIES])].map(c => `<option ${c === cur0 ? 'selected' : ''}>${c}</option>`).join('')}</select>`}
        <input type="hidden" name="amount" value="${esc(amt0)}">
      </div>
      <div class="row" id="rateRow" hidden>
        <label class="field">Kurs → ${g.currency}<input name="rate" inputmode="decimal" value="${e && e.currency !== g.currency ? String(e.rate).replace('.', ',') : ''}"></label>
        <button type="button" class="btn small" id="nbp">Kurs NBP</button>
      </div>
      <label class="field">Gdzie<input name="title" value="${esc(e?.title || params.title || '')}" placeholder="sklep albo opis" autocomplete="off"></label>
      ${sugRow('shopSug', e ? [] : sugItems)}

      <div class="field">Kategoria</div>
      <div class="catbox">${pills('cat', state.categories.map(c => [c.id, `${esc(c.icon)} ${esc(c.name)}`]), e?.category_id || params.cat || null)}
        ${state.categories.length > 3 ? '<button type="button" class="pill more" id="catMore">Więcej</button>' : ''}</div>

      <details class="more"${e ? ' open' : ''}><summary>Więcej szczegółów</summary>
      <label class="field">Data<input type="date" name="spent_on" value="${e?.spent_on || today()}" required></label>
      <div class="field">Zapłacone przez</div>
      ${pills('payer', [...(isHome ? [['joint', 'Konto wspólne']] : []), ...people.map(p => [p.id, esc(p.name)])], payer0)}

      <div id="splitBox">
        <div class="field">Podział</div>
        ${pills('mode', [['equal', 'Po równo'], ['shares', 'Części'], ['amounts', 'Kwoty'], ...(isHome ? [['mine', 'Tylko płacący']] : [])], mode0)}
        <div id="shares">${people.map(p => { const s = shareOf(p.id);
          const on = e ? !!s : true;
          const val = mode0 === 'amounts' ? (s?.a ?? '') : mode0 === 'shares' ? (s?.w ?? 1) : '';
          return `<label class="share" data-p="${p.id}"><input type="checkbox" ${on ? 'checked' : ''}><span>${esc(p.name)}</span>
            <input class="sv" inputmode="decimal" value="${String(val).replace('.', ',')}"><b class="sp"></b></label>`; }).join('')}</div>
        <p class="hint" id="splitHint"></p>
      </div>
      <p class="hint" id="jointHint" hidden>Z konta wspólnego — wydatek liczy się do statystyk, ale nikt nikomu nie jest winien.</p>

      <div class="field">Paragon</div>
      <div id="rcpt"></div>
      <div class="row">
        <label class="btn">${icon('camera')} Zrób zdjęcie<input type="file" accept="image/*" capture="environment" id="cam" hidden></label>
        <label class="btn">${icon('image')} Z galerii<input type="file" accept="image/*" id="gal" hidden></label>
      </div>
      <label class="field">Notatka<input name="note" value="${esc(e?.note || params.note || '')}"></label>
      ${isHome && state.recurring.length ? `<label class="field">Opłata cykliczna<select name="rec" style="width:100%"><option value="">— nie —</option>
        ${state.recurring.map(r => `<option value="${r.id}" ${e?.recurring_id === r.id ? 'selected' : ''}>${esc(r.title)} (${String(r.amount).replace('.', ',')} zł)</option>`).join('')}</select></label>
        <p class="hint">Zaznacz, jeśli ten wydatek to np. czynsz czy internet — wtedy liczy się jako zapłacona stała opłata.</p>` : ''}
      ${e ? `<a class="btn" href="#gwarancja-edytuj?exp=${e.id}">${icon('shield')} Dodaj gwarancję do tego zakupu</a>` : ''}
      ${e ? '<button type="button" class="btn danger" id="del">Usuń wydatek</button>' : ''}
      </details>
      <div class="kpbar">${keypadHTML()}<button type="submit" class="btn primary save">Zapisz</button></div>
    </form>`;

  document.querySelector('header h1').textContent = e ? 'Edytuj wydatek' : 'Nowy wydatek';
  const f = view.querySelector('#xf');
  const amount = () => parseNum(f.amount.value) || 0;
  // kategorie poza 3 najczęstszymi schowane do „Więcej” (wybrana zawsze widoczna)
  f.querySelectorAll('.pills[data-name="cat"] .pill').forEach(p => { if (!topCats.includes(p.dataset.v)) p.classList.add('extra'); });
  f.querySelector('#catMore')?.addEventListener('click', ev => { f.querySelector('.catbox').classList.add('all'); ev.target.remove(); });
  // kwota: własna klawiatura
  const big = f.querySelector('.amt-big .v'), save = f.querySelector('button.save');
  const setAmount = t => {
    f.amount.value = t; big.textContent = t;
    save.textContent = t ? `Zapisz ${cur() === 'PLN' ? fmtAmountText(t) : fmtAmountText(t).replace('zł', cur())}` : 'Zapisz'; save.disabled = !t;
    update();
  };
  const unbindKp = bindKeypad(f, () => f.amount.value, setAmount);
  addEventListener('hashchange', unbindKp, { once: true });
  const cur = () => f.currency?.value || 'PLN';

  function update() {
    const payer = picked(f, 'payer');
    const joint = payer === 'joint';
    view.querySelector('#splitBox').hidden = joint;
    view.querySelector('#jointHint').hidden = !joint;
    const foreign = cur() !== g.currency;
    view.querySelector('#rateRow').hidden = !foreign;
    let mode = picked(f, 'mode');
    const rows = [...f.querySelectorAll('.share')];
    if (mode === 'mine') rows.forEach(r => r.querySelector('input[type=checkbox]').checked = r.dataset.p === payer);
    rows.forEach(r => {
      const sv = r.querySelector('.sv');
      sv.hidden = mode === 'equal' || mode === 'mine';
      sv.placeholder = mode === 'shares' ? '1' : '0,00';
    });
    const sh = readShares();
    const fake = { amount: amount(), rate: 1, split_mode: mode === 'mine' ? 'equal' : mode, shares: sh };
    const owed = owedBy(fake);
    rows.forEach(r => r.querySelector('.sp').textContent = owed[r.dataset.p] != null && r.querySelector('input[type=checkbox]').checked ? fmtMoney(owed[r.dataset.p], cur()) : '');
    const hint = view.querySelector('#splitHint');
    if (mode === 'amounts') {
      const left = r2(amount() - sh.reduce((a, s) => a + (s.a || 0), 0));
      hint.textContent = Math.abs(left) < 0.005 ? 'Kwoty się zgadzają.' : `Do rozdzielenia: ${fmtMoney(left, cur())}`;
      hint.className = 'hint' + (Math.abs(left) < 0.005 ? '' : ' neg');
    } else hint.textContent = '';
  }
  function readShares() {
    const mode = picked(f, 'mode');
    return [...f.querySelectorAll('.share')].filter(r => r.querySelector('input[type=checkbox]').checked).map(r => {
      const v = parseNum(r.querySelector('.sv').value);
      return mode === 'amounts' ? { p: r.dataset.p, a: v || 0 } : mode === 'shares' ? { p: r.dataset.p, w: v ?? 1 } : { p: r.dataset.p, w: 1 };
    });
  }
  function showReceipt(src) {
    const box = view.querySelector('#rcpt');
    box.innerHTML = src ? `<div class="thumb"><a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Paragon"></a>
      <button type="button" class="btn small danger" id="rmR">Usuń zdjęcie</button></div>` : '';
    box.querySelector('#rmR')?.addEventListener('click', () => { receiptFile = null; removeReceipt = true; showReceipt(null); });
  }
  if (e?.receipt_path) db.receiptUrl(e.receipt_path).then(showReceipt).catch(() => showReceipt(null));
  for (const id of ['cam', 'gal']) view.querySelector('#' + id).onchange = ev => {
    const file = ev.target.files[0]; if (!file) return;
    receiptFile = file; removeReceipt = false; showReceipt(URL.createObjectURL(file));
  };

  const setPill = (name, v) => f.querySelectorAll(`.pills[data-name="${name}"] .pill`).forEach(p => p.classList.toggle('on', p.dataset.v === v));
  const applyHint = (h, withPayer) => {
    if (!h) return;
    if (h.cat && !catTouched) setPill('cat', h.cat);
    if (withPayer && h.payer && !payerTouched && f.querySelector(`.pills[data-name="payer"] [data-v="${h.payer}"]`)) setPill('payer', h.payer);
    update();
  };
  f.title.addEventListener('change', () => applyHint(hints.find(h => h.title.toLowerCase() === f.title.value.trim().toLowerCase()), true));
  bindSugRow(f, f.title, 'shopSug', sugItems, v => applyHint(hints.find(h => h.title === v), true));
  bindPills(f, (name, v) => {
    if (name === 'cat') catTouched = true;
    if (name === 'payer') payerTouched = true;
    if (name === 'mode' && v !== 'mine') {
      const rows = [...f.querySelectorAll('.share')];
      if (v === 'shares') rows.forEach(r => { if (!r.querySelector('.sv').value) r.querySelector('.sv').value = '1'; });
      if (v === 'amounts') rows.forEach(r => r.querySelector('.sv').value = '');
      if (rows.every(r => !r.querySelector('input[type=checkbox]').checked)) rows.forEach(r => r.querySelector('input[type=checkbox]').checked = true);
    }
    update();
  });
  f.addEventListener('input', update);
  f.addEventListener('change', update);
  if (f.currency) f.currency.onchange = () => { f.rate.value = ''; setAmount(f.amount.value); };
  view.querySelector('#nbp').onclick = () => guard(async () => {
    const [a, b] = await Promise.all([db.nbpRate(cur(), f.spent_on.value), db.nbpRate(g.currency, f.spent_on.value)]);
    f.rate.value = String(Math.round(a / b * 10000) / 10000).replace('.', ',');
    toast(`1 ${cur()} = ${f.rate.value} ${g.currency}`);
  });
  view.querySelector('#del')?.addEventListener('click', () => confirm('Usunąć wydatek?') && guard(async () => { await db.deleteExpense(e); toast('Usunięto'); back('wydatki'); }));
  setAmount(amt0);

  f.onsubmit = ev => {
    ev.preventDefault();
    guard(async () => {
      const amt = amount();
      if (!(amt > 0)) throw new Error('Podaj kwotę');
      const payer = picked(f, 'payer');
      if (!payer) throw new Error('Wybierz, kto zapłacił');
      let mode = picked(f, 'mode');
      const shares = payer === 'joint' ? [] : readShares();
      if (mode === 'mine') mode = 'equal';
      if (payer !== 'joint') {
        if (!shares.length) throw new Error('Zaznacz, za kogo był wydatek');
        if (mode === 'amounts' && Math.abs(amt - shares.reduce((a, s) => a + s.a, 0)) > 0.005) throw new Error('Kwoty podziału nie sumują się do kwoty wydatku');
        if (mode === 'shares' && !shares.some(s => s.w > 0)) throw new Error('Podaj części większe od zera');
      }
      const foreign = cur() !== g.currency;
      const rate = foreign ? parseNum(f.rate.value) : 1;
      if (foreign && !(rate > 0)) throw new Error(`Podaj kurs ${cur()} → ${g.currency} albo pobierz z NBP`);
      await db.saveExpense({
        id: e?.id, group_id: g.id, title: f.title.value.trim(), amount: amt, currency: cur(), rate,
        spent_on: f.spent_on.value, category_id: picked(f, 'cat'), source: payer === 'joint' ? 'joint' : 'private',
        paid_by: payer === 'joint' ? null : payer, split_mode: mode, shares, receipt_path: e?.receipt_path, note: f.note.value.trim(),
        ...(f.rec ? { recurring_id: f.rec.value || null, period: f.rec.value ? f.spent_on.value.slice(0, 7) : null, _rec: true } : {}),
      }, receiptFile, removeReceipt);
      toast(navigator.onLine ? 'Zapisano' : 'Zapisano w telefonie — wyśle się po powrocie internetu');
      back(g.kind === 'trip' ? 'wyjazd?g=' + g.id : 'wydatki');
    });
  };
}

function renderTransfer(g, e) {
  const to = (e.shares || [])[0]?.p;
  view.innerHTML = `<section class="card">
    <h2>Zwrot</h2>
    <dl class="kv"><dt>Od</dt><dd>${esc(db.personName(e.paid_by))}</dd><dt>Dla</dt><dd>${esc(db.personName(to))}</dd>
      <dt>Kwota</dt><dd>${fmtMoney(e.amount, e.currency)}</dd><dt>Data</dt><dd>${fmtDateLong(e.spent_on)}</dd></dl>
    <div class="row between"><button class="btn danger" id="del">Usuń zwrot</button><button class="btn" id="bk">Wróć</button></div></section>`;
  view.querySelector('#bk').onclick = () => back('wydatki');
  view.querySelector('#del').onclick = () => confirm('Usunąć zwrot? Saldo wróci do stanu sprzed rozliczenia.') && guard(async () => { await db.deleteExpense(e); back('wydatki'); });
}

// ------------------------------------------------------------- rozliczenie
export function renderSettle(params) {
  const g = db.groupById(params.g) || db.homeGroup();
  if (!g) return;
  const people = db.peopleOf(g.id);
  const list = db.expensesOf(g.id);
  const bal = balances(people, list);
  const tr = settle(bal);
  const transfers = list.filter(e => e.kind === 'transfer');
  view.innerHTML = `
    <section class="card">
      <h2>Saldo · ${esc(g.kind === 'home' ? 'Dom' : g.name)}</h2>
      ${people.map(p => `<div class="kvrow"><span>${esc(p.name)}</span><b class="${signCls(bal[p.id])}">${bal[p.id] > 0 ? '+' : ''}${fmtMoney(bal[p.id] || 0, g.currency)}</b></div>`).join('')}
      <p class="hint">Plus — tej osobie się należy. Minus — ta osoba jest winna.</p>
    </section>
    <section class="card">
      <h2>Jak się rozliczyć</h2>
      ${tr.length ? tr.map((t, i) => `<div class="settle"><span><b>${esc(db.personName(t.from))}</b> oddaje <b>${esc(db.personName(t.to))}</b></span>
        <b>${fmtMoney(t.amount, g.currency)}</b><button class="btn small primary" data-i="${i}">Zapisz zwrot</button></div>`).join('')
        : '<p class="muted">Wszyscy rozliczeni.</p>'}
    </section>
    ${transfers.length ? `<section class="card flush"><div class="day">Historia zwrotów</div>${transfers.map(e => expenseRow(e, g)).join('')}</section>` : ''}`;
  view.querySelectorAll('.settle button').forEach(b => b.onclick = () => {
    const t = tr[+b.dataset.i];
    if (!confirm(`Zapisać zwrot ${fmtMoney(t.amount, g.currency)}: ${db.personName(t.from)} → ${db.personName(t.to)}?`)) return;
    guard(async () => { await db.addTransfer(g.id, t.from, t.to, t.amount, g.currency); toast('Zapisano zwrot'); });
  });
}
