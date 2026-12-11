// Dom — ekrany główne, routing, logowanie
import * as db from './db.js';
import { state } from './db.js';
import { renderLiczniki, licznikiBillDue, licznikiReadingsDue, warmLiczniki } from './l-app.js';
import { onChange as lOnChange } from './l-db.js';
const LICZNIKI_URL = '#l-start', GRAFIK_URL = '#grafik';
import { view, esc, go, toast, guard, a11yPass, icon, pills, bindPills, getTheme, applyTheme, back, initHistory, sugRow, bindSugRow } from './ui.js';
import { fmtMoney, today, monthKey, monthName, inGroupCur, totalSpent, fmtDate, balances, settle } from './split.js';
import { renderExpenses, renderExpenseForm, renderSettle, balanceCard, expenseRow } from './wydatki.js';
import { renderTrips, renderTrip, renderTripForm, activeTrips, tripCard } from './wyjazdy.js';
import { renderShop, renderShopItem, renderCards, renderCard, renderCardForm, shopCount, renderPantryTab, parseShopText, knownHints, guessAisle } from './zakupy.js';
import { renderBudget, renderDepositForm, renderRecurringList, renderRecurringForm, budgetMonth, dueReminders, payReminder, runAutoRecurring } from './budzet.js';
import { renderImport, backupCard, bindBackup } from './import.js';
import { renderLiczBills, renderWarranties, renderWarrantyForm, renderPantryForm, pantryExpiring, warrantiesEnding, warrantyEnd } from './dodatki.js';
import { renderReport } from './raport.js';
import { renderSearch } from './szukaj.js';
import { renderGrafik, renderGrafikSettings, isPainting } from './gr.js';
import { onGr } from './gr-data.js';
import { notifyCard, bindNotify } from './powiadomienia.js';
import { shiftsOn, shiftLabel, refreshShifts, grafikReady } from './grafik-dzis.js';
import { renderMenu, renderMealForm, renderMenuShop, renderRecipes, renderRecipe, renderRecipeForm, todayMeals } from './kuchnia.js';
import { renderKaucja, renderKaucjaKod, renderKaucjaHistoria, renderKaucjaForm, openSum, openReceipts } from './kaucja.js';
import { renderPlants, renderPlant, renderPlantForm, renderPlantSettings, plantsDue, dueIn as plantDueIn, waterPlant, unwaterPlant } from './rosliny.js';

// nazwy dla przycisków z samym symbolem — po każdej zmianie widoku (także w Licznikach)
let a11yT; new MutationObserver(() => { clearTimeout(a11yT); a11yT = setTimeout(() => a11yPass(view), 50); }).observe(view, { childList: true, subtree: true });
const FORMS = new Set(['wydatek', 'wyjazd-edytuj', 'kategorie', 'produkt', 'karta-edytuj', 'karta', 'posilek', 'przepis-edytuj', 'menu-lista', 'przepis', 'wplata', 'cykliczny-edytuj', 'gwarancja-edytuj', 'spizarnia-edytuj', 'szukaj', 'grafik-ustawienia', 'kaucja-edytuj', 'roslina-edytuj', 'rosliny-ustawienia']);
function route() {
  const [name, qs] = (location.hash.slice(1) || 'start').split('?');
  return { name, params: Object.fromEntries(new URLSearchParams(qs || '')) };
}
db.onChange(() => { runAutoRecurring(); updateStatus(); const n = route().name; if (!FORMS.has(n) && !n.startsWith('l-') && !(n === 'grafik' && isPainting())) render(); });
onGr(() => { const n = route().name; if ((n === 'grafik' && !isPainting()) || n === 'start' || n === 'menu' || n === 'kuchnia') render(); });

function updateStatus() {
  const el = document.getElementById('sync');
  const q = db.shopQueue().length + db.expQueue().length;
  if (el) { el.className = 'sync' + (state.online ? (q ? ' wait' : '') : ' off'); el.textContent = state.online ? (q ? `wysyłanie ${q}…` : '') : `offline${q ? ` · ${q} do wysłania` : ''}`; }
  if (state.syncError) { toast(state.syncError, true); state.syncError = null; }
  const badge = document.getElementById('shopBadge');
  if (badge) { const n = shopCount(); badge.textContent = n || ''; badge.hidden = !n; }
}
// aplikacje ze skrótów na Starcie podświetlają Start; Ustawienia (wiecej) to tylko ustawienia
const TAB = { grafik: 'grafik', 'grafik-ustawienia': 'grafik', szukaj: 'wydatki', raport: 'wydatki', 'rachunki-licz': 'wydatki', gwarancje: 'start', 'gwarancja-edytuj': 'start', spizarnia: 'zakupy', 'spizarnia-edytuj': 'zakupy', import: 'wydatki', wydatek: 'wydatki', rozlicz: 'wydatki', budzet: 'wydatki', wplata: 'wydatki', cykliczne: 'wydatki', 'cykliczny-edytuj': 'wydatki', wyjazdy: 'start', wyjazd: 'start', 'wyjazd-edytuj': 'start', kategorie: 'wiecej',
              kaucja: 'zakupy', 'kaucja-kod': 'zakupy', 'kaucja-historia': 'zakupy', 'kaucja-edytuj': 'zakupy',
              rosliny: 'start', roslina: 'start', 'roslina-edytuj': 'start', 'rosliny-ustawienia': 'start',
              kuchnia: 'start', menu: 'start', posilek: 'start', 'menu-lista': 'start', przepisy: 'start', przepis: 'start', 'przepis-edytuj': 'start',
              produkt: 'zakupy', karty: 'zakupy', karta: 'zakupy', 'karta-edytuj': 'zakupy' };
function setNav(name, params) {
  let active = name.startsWith('l-') ? 'start' : TAB[name] || name;
  if ((name === 'wydatek' || name === 'rozlicz') && db.groupById(params.g)?.kind === 'trip') active = 'start';
  document.querySelectorAll('nav a').forEach(a => { const on = a.dataset.tab === active; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  // przycisk wstecz na ekranach podrzędnych (formularze, szczegóły)
  const roots = new Set(['start', 'wydatki', 'zakupy', 'grafik', 'wiecej']);
  const hb = document.getElementById('hback');
  if (hb) { hb.hidden = roots.has(name); hb.onclick = () => back(active); }
  document.querySelector('nav').hidden = false;
}

const SCREENS = {
  start: renderStart, wydatki: renderExpenses, wydatek: renderExpenseForm, rozlicz: renderSettle,
  wyjazdy: renderTrips, wyjazd: renderTrip, 'wyjazd-edytuj': renderTripForm,
  wiecej: renderMore, kategorie: renderCategories,
  budzet: renderBudget, wplata: renderDepositForm, cykliczne: renderRecurringList, 'cykliczny-edytuj': renderRecurringForm,
  import: renderImport, raport: renderReport, szukaj: renderSearch, grafik: renderGrafik, 'grafik-ustawienia': renderGrafikSettings, 'rachunki-licz': renderLiczBills, gwarancje: renderWarranties, 'gwarancja-edytuj': renderWarrantyForm,
  spizarnia: renderPantryTab, 'spizarnia-edytuj': renderPantryForm,
  kuchnia: renderMenu, menu: renderMenu, posilek: renderMealForm, 'menu-lista': renderMenuShop,
  przepisy: renderRecipes, przepis: renderRecipe, 'przepis-edytuj': renderRecipeForm,
  zakupy: renderShop, produkt: renderShopItem, karty: renderCards, karta: renderCard, 'karta-edytuj': renderCardForm,
  kaucja: renderKaucja, 'kaucja-kod': renderKaucjaKod, 'kaucja-historia': renderKaucjaHistoria, 'kaucja-edytuj': renderKaucjaForm,
  rosliny: renderPlants, roslina: renderPlant, 'roslina-edytuj': renderPlantForm, 'rosliny-ustawienia': renderPlantSettings,
};
const TITLES = { start: '', wiecej: 'Ustawienia', kategorie: 'Ustawienia', rosliny: 'Rośliny', roslina: 'Rośliny', 'roslina-edytuj': 'Rośliny', 'rosliny-ustawienia': 'Rośliny',
  wyjazdy: 'Wyjazdy', wyjazd: 'Wyjazdy', 'wyjazd-edytuj': 'Wyjazdy', gwarancje: 'Gwarancje', 'gwarancja-edytuj': 'Gwarancje',
  wydatki: 'Wydatki', budzet: 'Budżet', raport: 'Raport', cykliczne: 'Stałe opłaty', 'cykliczny-edytuj': 'Stała opłata', szukaj: 'Wszystkie wydatki', rozlicz: 'Rozliczenie', wplata: 'Wpłata', import: 'Import z banku',
  zakupy: 'Zakupy', produkt: 'Produkt', spizarnia: 'Spiżarnia', 'spizarnia-edytuj': 'Spiżarnia', karty: 'Karty', karta: 'Karta', 'karta-edytuj': 'Karta',
  kaucja: 'Kaucja', 'kaucja-kod': 'Kaucja', 'kaucja-historia': 'Kaucja', 'kaucja-edytuj': 'Kaucja', 'rachunki-licz': 'Rachunki',
  kuchnia: 'Kuchnia', menu: 'Kuchnia', posilek: 'Kuchnia', 'menu-lista': 'Kuchnia', przepisy: 'Przepisy', przepis: 'Przepis', 'przepis-edytuj': 'Przepis' };
function render() {
  if (!state.household) return;
  const { name, params } = route();
  setNav(name, params);
  view.dataset.route = name;
  document.querySelector('header h1').textContent = name.startsWith('l-') ? 'Liczniki' : name.startsWith('grafik') ? 'Grafik' : (name in TITLES ? TITLES[name] : SCREENS[name] ? 'Dom' : '');
  if (name.startsWith('l-')) { renderLiczniki(); return; }
  const y = window.scrollY;
  view.innerHTML = '';
  if (!state.loaded) { view.innerHTML = '<p class="muted center">Ładowanie…</p>'; return; }
  (SCREENS[name] || renderStart)(params);
  if (!FORMS.has(name)) window.scrollTo(0, y);
  updateStatus();
}

// ------------------------------------------------------------- START
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const pl = (n, one, few, many) => n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;

// Lista „na dziś”: wszystko, co czeka na reakcję; zaległe na górze
export function todayRows() {
  const t = today();
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  const rows = [];
  if (grafikReady()) {
    const day = d => shiftsOn(d).map(s => `${s.name} ${shiftLabel(s)}`).join(', ');
    rows.push({ key: 'shift', icon: 'calendar', tone: 'ter', title: day(t) || 'Dziś bez zmian', sub: day(tm.toLocaleDateString('sv-SE')) ? 'jutro: ' + day(tm.toLocaleDateString('sv-SE')) : '', href: GRAFIK_URL });
  } else rows.push({ key: 'shift', icon: 'calendar', tone: 'ter', title: 'Grafik nie jest skonfigurowany', sub: 'otwórz i zaimportuj ustawienia', href: GRAFIK_URL });
  for (const x of dueReminders())
    rows.push({ key: 'rem-' + x.r.id + x.period, icon: 'repeat', tone: 'err', title: x.r.title, sub: `${fmtMoney(Number(x.r.amount))}, ${x.overdue ? `po terminie, ${fmtDate(x.date)}` : `termin ${fmtDate(x.date)}`}`,
      late: x.overdue, action: { label: 'Opłać', run: () => payReminder(x) } });
  const byRoom = new Map();
  for (const p of plantsDue()) { const r = p.room || ''; byRoom.set(r, [...(byRoom.get(r) || []), p]); }
  for (const [room, ps] of byRoom) {
    const n = ps.reduce((a, p) => a + Math.max(1, Number(p.qty) || 1), 0);
    rows.push({ key: 'plants-' + room, icon: 'leaf', tone: 'pri', title: ps.length === 1 && n === 1 ? `Podlej: ${ps[0].name}` : `${n} ${pl(n, 'roślina', 'rośliny', 'roślin')} do podlania`,
      sub: room || 'bez pokoju', late: ps.some(p => plantDueIn(p) < 0), href: '#rosliny', action: { label: 'Podlane', run: () => waterRoom(ps) } });
  }
  for (const p of pantryExpiring(2))
    rows.push({ key: 'pan-' + p.id, icon: 'jar', tone: 'warn', title: p.name, sub: p.expires < t ? 'po terminie' : p.expires === t ? 'termin dziś' : `do ${fmtDate(p.expires)}`, late: p.expires < t, href: '#spizarnia' });
  for (const w of warrantiesEnding())
    rows.push({ key: 'war-' + w.id, icon: 'shield', tone: 'sec', title: w.name, sub: `gwarancja do ${fmtDate(warrantyEnd(w))}`, href: `#gwarancja-edytuj?id=${w.id}` });
  for (const g of activeTrips().filter(g => (!g.start_date || g.start_date <= t) && (!g.end_date || g.end_date >= t)))
    rows.push({ key: 'trip-' + g.id, icon: 'plane', tone: 'warn', title: g.name, sub: 'wyjazd trwa', href: `#wyjazd?g=${g.id}` });
  const rd = licznikiReadingsDue();
  if (rd) rows.push({ key: 'readings', icon: 'meter', tone: 'warn', title: `Czas na odczyty: ${rd.label}`, sub: `brakuje: ${rd.missing.join(', ')}`, href: '#l-odczyt' });
  const bill = licznikiBillDue();
  if (bill) rows.push({ key: 'bill', icon: 'meter', tone: 'warn', title: 'Rachunek za prąd: wpisz kwotę', sub: `odczyt za ${bill.label}`, href: `#l-odczyt?m=${bill.month}&full=1` });
  const meals = todayMeals();
  if (meals.length) rows.push({ key: 'meal', icon: 'kitchen', tone: 'sec', title: meals.map(p => p.title || '—').join(', '), sub: 'dziś w menu', href: '#menu' });
  return [...rows.filter(r => r.late), ...rows.filter(r => !r.late)];
}

function waterRoom(ps) {
  guard(async () => {
    const before = ps.map(p => ({ ...p }));
    const days = [];
    for (const p of ps) days.push(await waterPlant(p));
    await db.refresh(); render();
    toast(ps.length === 1 ? `Podlano: ${ps[0].name}` : `Podlano ${ps.length} ${pl(ps.length, 'roślinę', 'rośliny', 'roślin')}`, false,
      { label: 'Cofnij', fn: () => guard(async () => { for (let i = 0; i < before.length; i++) await unwaterPlant(before[i], days[i]); await db.refresh(); render(); }) });
  });
}

function moneyBlock(g) {
  const b = state.budgetReady && state.budget?.monthly_limit != null ? budgetMonth() : null;
  let main;
  if (b) main = `<span class="mv num">${fmtMoney(b.left)}</span><span class="ml">zostało z ${fmtMoney(b.limit)} limitu</span>`;
  else {
    const m = monthKey(today());
    const spent = totalSpent(state.expenses.filter(e => e.group_id === g?.id && e.kind !== 'transfer' && monthKey(e.spent_on) === m));
    main = `<span class="mv num">${fmtMoney(spent)}</span><span class="ml">wydane w tym miesiącu</span>`;
  }
  const tr = g ? settle(balances(db.peopleOf(g.id), db.expensesOf(g.id)))[0] : null;
  const side = tr ? `<a class="side" href="#rozlicz?g=${g.id}" aria-label="Saldo: ${esc(db.personName(tr.from))} oddaje ${fmtMoney(tr.amount, g.currency)} — rozlicz"><span class="sv num">${fmtMoney(tr.amount, g.currency)}</span><span class="ml">${esc(db.personName(tr.from))} → ${esc(db.personName(tr.to))}</span></a>` : '';
  return `<div class="money"><a class="main" href="${b ? '#budzet' : '#wydatki'}" aria-label="Pieniądze w tym miesiącu">${main}</a>${side}</div>`;
}

let lastAdd = null;   // ostatnie dopisanie ze Startu (do „Cofnij”, także po przerysowaniu)
const quick = { text: '', focus: false };   // pole przetrwa przerysowanie Startu (np. gdy druga osoba coś zmieni)
function renderStart() {
  const g = db.homeGroup();
  const t = today();
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  const dateLabel = cap(new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }));
  const rows = todayRows();
  const row = (r, i) => `<div class="trow${r.late ? ' late' : ''}">
      ${r.href ? `<a class="tlink" href="${r.href}">` : '<span class="tlink">'}<span class="ti t-${r.tone}">${icon(r.icon)}</span>
      <span class="tt"><b>${esc(r.title)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${r.href ? '</a>' : '</span>'}
      ${r.action ? `<button type="button" class="btn small${r.late ? ' primary' : ''}" data-act="${i}">${esc(r.action.label)}</button>` : ''}</div>`;
  view.innerHTML = `
    <h1 class="day">${esc(dateLabel)}</h1>
    <section class="today" aria-label="Na dziś">${rows.map(row).join('')}</section>
    ${moneyBlock(g)}
    ${appsGrid(t)}
    <section class="quick" aria-label="Szybki wpis">
      ${sugRow('quickSug', knownHints())}
      <form class="qrow" id="qf" autocomplete="off">
        <label class="qin">${icon('cart')}<input name="item" placeholder="Dopisz do listy…" aria-label="Dopisz do listy zakupów" enterkeyhint="done" value="${esc(quick.text)}"></label>
        ${g ? `<a class="btn qexp" href="#wydatek?g=${g.id}">${icon('plus')}<span>Wydatek</span></a>` : ''}
      </form>
    </section>`;
  view.querySelectorAll('[data-act]').forEach(b => b.onclick = () => rows[+b.dataset.act].action.run());
  const f = view.querySelector('#qf');
  bindSugRow(view, f.item, 'quickSug', knownHints(), () => f.requestSubmit());
  f.item.addEventListener('input', () => { quick.text = f.item.value; });
  f.item.onfocus = () => { quick.focus = true; };
  f.item.onblur = () => setTimeout(() => { if (!document.activeElement?.closest('.quick')) quick.focus = false; }, 0);
  if (quick.focus) f.item.focus({ preventScroll: true });
  f.onsubmit = e => {
    e.preventDefault();
    const { name, qty } = parseShopText(f.item.value);
    if (!name) return;
    const res = db.addShopItem(name, qty, guessAisle(name));
    lastAdd = res;
    quick.focus = true;
    f.item.value = ''; f.item.dispatchEvent(new Event('input')); f.item.focus();
    toast(`Dodano: ${name}`, false, { label: 'Cofnij', fn: () => undoAdd(res) });
  };
  fitQuick();
  refreshShifts([t, tm.toLocaleDateString('sv-SE')]).then(ch => { if (ch && route().name === 'start') render(); });
}
function undoAdd(res) {
  const it = state.shop.find(x => x.id === res.id);
  if (!it) return;
  if (res.prev) db.updateShopItem(it, { qty: res.prev.qty });
  else db.deleteShopItem(it);
  if (lastAdd === res) lastAdd = null;
}
// dolny odstęp strony = wysokość przypiętego bloku, żeby nic się pod nim nie chowało; snackbar nad blokiem
let quickObs = null;
function fitQuick() {
  const q = view.querySelector('.quick'); if (!q) return;
  const set = () => {
    const h = q.getBoundingClientRect().height, nav = document.querySelector('nav')?.getBoundingClientRect().height || 0;
    document.documentElement.style.setProperty('--quick-h', `${Math.ceil(h + nav + 12)}px`);
    document.documentElement.style.setProperty('--snack-bottom', `${Math.ceil(h + nav + 8)}px`);
  };
  set();
  quickObs?.disconnect(); quickObs = new ResizeObserver(set); quickObs.observe(q);
}

// Skróty do aplikacji na Starcie (plakietka = coś czeka)
function appsGrid() {
  const dueP = plantsDue().length;
  const expW = warrantiesEnding().length;
  const nRec = openReceipts().length;
  const tile = (href, ic, label, badge) => `<a href="${href}">${badge ? `<b class="nbadge" aria-label="${badge} do zrobienia">${badge}</b>` : ''}<span class="ai">${icon(ic)}</span>${label}</a>`;
  return `<section class="apps2" aria-label="Moduły">
    ${tile('#menu', 'kitchen', 'Kuchnia')}
    ${tile('#rosliny', 'leaf', 'Rośliny', dueP)}
    ${tile(LICZNIKI_URL, 'meter', 'Liczniki')}
    ${tile('#wyjazdy', 'plane', 'Wyjazdy')}
    ${tile('#gwarancje', 'shield', 'Gwarancje', expW)}
    ${tile('#kaucja', 'recycle', 'Kaucja', nRec)}
  </section>`;
}

// ------------------------------------------------------------- USTAWIENIA (dawniej Więcej)
function renderMore() {
  const h = state.household;
  const me = state.members.find(m => m.user_id === state.user?.id);
  view.innerHTML = `
    <section class="card">
      <h2>Wygląd</h2>
      ${pills('theme', [['auto', 'Jak w telefonie'], ['light', 'Jasny'], ['dark', 'Ciemny']], getTheme())}
    </section>
    ${notifyCard()}
    ${backupCard()}
    <section class="card">
      <h2>Kategorie wydatków</h2>
      <div class="catlist">${state.categories.map(c => `<a class="cline" href="#kategorie"><span class="ci">${esc(c.icon)}</span><span>${esc(c.name)}</span></a>`).join('')}</div>
      <a class="btn" href="#kategorie">Edytuj kategorie</a>
    </section>
    <section class="card">
      <h2>${esc(h.name)}</h2>
      <p>Kod zaproszenia: <b class="code">${esc(h.invite_code)}</b> <button class="btn small" id="cp">Kopiuj</button></p>
      <p class="muted">Członkowie: ${state.members.map(m => esc(m.display_name)).join(', ')}</p>
      <form class="row" id="nm"><input name="dn" value="${esc(me?.display_name || '')}" placeholder="Twoje imię"><button class="btn">Zmień imię</button></form>
      <p class="muted small">Zalogowano: ${esc(state.user?.email)}</p>
      <button class="btn danger" id="out">Wyloguj</button>
    </section>`;
  bindBackup();
  bindNotify();
  bindPills(view.querySelector('.pills[data-name="theme"]').parentElement, (n, v) => applyTheme(v));
  view.querySelector('#cp').onclick = () => navigator.clipboard?.writeText(h.invite_code).then(() => toast('Skopiowano'));
  view.querySelector('#nm').onsubmit = e => { e.preventDefault(); guard(async () => { await db.renameMe(e.target.dn.value.trim()); await db.refresh(); toast('Zapisano'); }); };
  view.querySelector('#out').onclick = () => {
    const n = db.pendingLocal();
    const msg = n ? `Na tym telefonie czeka ${n} niewysłanych zmian — po wylogowaniu przepadną. Wylogować mimo to?`
      : 'Wylogować? Kopia danych zapisana na tym telefonie zostanie usunięta (w bazie wszystko zostaje).';
    if (confirm(msg)) guard(async () => { await db.signOut(); boot(); });
  };
}

function renderCategories() {
  const used = id => state.expenses.filter(e => e.category_id === id).length;
  view.innerHTML = `
    <section class="card">
      <h2>Kategorie</h2>
      ${state.categories.map(c => `<form class="catrow" data-id="${c.id}">
        <input name="icon" value="${esc(c.icon)}" maxlength="4"><input name="name" value="${esc(c.name)}" required>
        <button class="btn small">Zapisz</button><button type="button" class="btn small danger" data-del>✕</button></form>
        <p class="hint" style="margin:-4px 0 6px">${used(c.id)} wydatków</p>`).join('')}
    </section>
    <form class="card catrow" id="nc"><input name="icon" placeholder="🙂" maxlength="4"><input name="name" placeholder="Nazwa" aria-label="Nazwa nowej kategorii" required><button class="btn small primary">Dodaj</button></form>
    <a class="btn" href="#wiecej">← Wróć</a>`;
  view.querySelectorAll('form.catrow').forEach(f => {
    f.onsubmit = e => { e.preventDefault(); guard(async () => { await db.saveCategory({ id: f.dataset.id, name: f.name.value.trim(), icon: f.icon.value.trim() }); toast('Zapisano'); render(); }); };
    f.querySelector('[data-del]')?.addEventListener('click', () => {
      const n = used(f.dataset.id);
      if (confirm(n ? `Usunąć kategorię? ${n} wydatków zostanie bez kategorii.` : 'Usunąć kategorię?')) guard(async () => { await db.deleteCategory(f.dataset.id); render(); });
    });
  });
}

// ------------------------------------------------------------- logowanie
function bare(html) { document.querySelector('nav').hidden = true; view.innerHTML = html; }

function renderLogin() {
  bare(`<form class="card" id="lf">
      <h2>Zaloguj się</h2>
      <p class="hint">To samo konto co w Licznikach.</p>
      <label class="field">E-mail<input type="email" name="email" required autocomplete="username"></label>
      <label class="field">Hasło<input type="password" name="pass" required minlength="6" autocomplete="current-password"></label>
      <div class="row"><button class="btn" type="button" id="su">Załóż konto</button><button class="btn primary">Zaloguj</button></div>
    </form>`);
  const f = view.querySelector('#lf');
  f.onsubmit = e => { e.preventDefault(); guard(async () => { await db.signIn(f.email.value, f.pass.value); boot(); }); };
  view.querySelector('#su').onclick = () => { if (!f.reportValidity()) return; guard(async () => {
    const ok = await db.signUp(f.email.value, f.pass.value);
    if (ok) boot(); else toast('Konto założone — potwierdź adres w mailu i zaloguj się.');
  }); };
}

function renderOnboarding() {
  bare(`<section class="card"><h2>Witaj!</h2><p>Załóż wspólny dom albo dołącz kodem od drugiej osoby.</p></section>
    <form class="card" id="cf"><h2>Nowy dom</h2>
      <label class="field">Nazwa<input name="name" value="Mieszkanie"></label>
      <label class="field">Twoje imię<input name="dn" required></label>
      <button class="btn primary">Załóż</button></form>
    <form class="card" id="jf"><h2>Dołącz kodem</h2>
      <label class="field">Kod zaproszenia<input name="code" required maxlength="6" style="text-transform:uppercase"></label>
      <label class="field">Twoje imię<input name="dn" required></label>
      <button class="btn primary">Dołącz</button></form>
    <button class="btn" id="out">Wyloguj</button>`);
  view.querySelector('#cf').onsubmit = e => { e.preventDefault(); guard(async () => { await db.createHousehold(e.target.name.value, e.target.dn.value); boot(); }); };
  view.querySelector('#jf').onsubmit = e => { e.preventDefault(); guard(async () => { await db.joinHousehold(e.target.code.value, e.target.dn.value); boot(); }); };
  view.querySelector('#out').onclick = () => guard(async () => { await db.signOut(); boot(); });
}

let lWired = false;
async function boot() {
  if (!db.configured || db.initError) {
    bare(`<section class="card warn"><h2>Brak konfiguracji</h2><p>Uzupełnij <code>config.js</code> (adres i klucz z Supabase).</p></section>`);
    return;
  }
  try {
    const h = await db.loadHousehold();
    if (!state.user) return renderLogin();
    if (!h) return renderOnboarding();
    render();
    await db.refresh();
    db.subscribe();
    warmLiczniki();
    if (!lWired) { lWired = true; lOnChange(() => { if (route().name === 'start') render(); }); }
    db.flushExpenses();
  } catch (e) {
    console.error(e);
    if (state.loaded) { render(); toast(e.message, true); return; }
    bare(`<section class="card warn"><h2>Błąd</h2><p>${esc(e.message)}</p><button class="btn" id="retry">Spróbuj ponownie</button></section>`);
    document.getElementById('retry')?.addEventListener('click', () => location.reload());
  }
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
applyTheme();
initHistory(render);
boot();
