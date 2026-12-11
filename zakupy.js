// Lista zakupów (wspólna, offline) i karty lojalnościowe
import * as db from './db.js';
import { state } from './db.js';
import { view, esc, go, back, toast, guard, icon, sugRow, bindSugRow } from './ui.js';
import { renderPantry, boughtToPantry } from './dodatki.js';
import { FORMATS, guessFormat, normalizeCode, drawCode } from './kody.js';
export { FORMATS, guessFormat, drawCode };

// ------------------------------------------------------------- działy sklepu
export const AISLES = [
  ['Warzywa i owoce', '🥕', 'pomidor ogór sałat ziemniak cebul czosn marchew pietrusz seler papryk kapust brokuł kalafior cukini bakłażan szpinak rzodk por koperek natk szczypior pieczark grzyb jabł grusz banan pomarańcz mandaryn cytryn limonk winogr trusk malin borówk jagod śliwk brzoskw morel ananas kiwi awokado arbuz melon imbir rukol fasolk awokad'],
  ['Pieczywo', '🥖', 'chleb bułk bagiet rogal chałk tortill pieczyw grahamk kajzerk'],
  ['Nabiał i jajka', '🥛', 'mlek jogurt kefir maślank śmietan masł ser twaróg serek mozzarell parmezan feta jaj jajk margaryn skyr'],
  ['Mięso i ryby', '🥩', 'mięs kurczak filet pierś udk indyk wołow wieprz schab karkówk boczek szynk kiełbas parów salami mielon łosoś dorsz ryb tuńczyk krewet pasztet kabanos'],
  ['Mrożonki', '🧊', 'mrożon lody frytki pizza mrożona pierogi'],
  ['Suche i przyprawy', '🍝', 'makaron ryż kasz mąk cukier sól pieprz przypraw olej oliw ocet płatki musli owsian fasol ciecierz soczewic groch passat koncentrat keczup musztard majonez sos bulion kawa herbat kakao miód dżem konserw puszk drożdż'],
  ['Napoje', '🧃', 'wod sok napój cola piwo wino oranżad lemoniad'],
  ['Słodycze i przekąski', '🍫', 'czekolad cukierk ciastk baton chips orzesz orzech żelk wafl paluszk krakers'],
  ['Chemia', '🧽', 'płyn proszek prania kapsułk zmywark tabletk domestos papier toalet ręcznik papier worki gąbk ścier folia odświeżacz'],
  ['Higiena', '🧴', 'szampon żel mydł pasta szczoteczk dezodorant krem podpask chusteczk wacik patyczk maszynk pianka'],
  ['Inne', '•', ''],
];
const AISLE_ORDER = Object.fromEntries(AISLES.map(([a], i) => [a, i]));
const aisleIcon = a => AISLES.find(x => x[0] === a)?.[1] || '•';
export function guessAisle(name) {
  const k = db.nameKey(name);
  const known = state.known.find(x => x.name_key === k);
  if (known) return known.aisle;
  for (const [a, , words] of AISLES) if (words && words.split(' ').some(w => w && k.includes(w))) return a;
  return 'Inne';
}

let draft = { name: '', qty: '', unit: 'szt', focus: false };
const UNITS = ['szt', 'kg', 'g', 'l', 'ml', 'opak'];
const splitQty = q => { const m = String(q || '').match(/^\s*([\d.,/½¼¾]+)\s*(.*)$/); return m ? { n: m[1], u: m[2].trim() } : { n: '', u: String(q || '').trim() }; };
const unitSelect = (name, v) => `<select name="${name}" class="unit">${[...new Set([...UNITS, ...(v && !UNITS.includes(v) ? [v] : [])])].map(u => `<option ${u === v ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>`;
// „mleko 2 l”, „2l mleko”, „jajka 10”, „woda 6x” → { name, qty }; liczba sklejona z literami („7up”) zostaje nazwą
const UNIT_RE = '(szt|kg|g|l|ml|opak|x|×)';
export function parseShopText(s) {
  const t = String(s || '').trim().replace(/\s+/g, ' ');
  const unit = u => !u || /^(x|×)$/i.test(u) ? 'szt' : u.toLowerCase();
  const num = n => n.replace('.', ',');
  let m = new RegExp(`^(.*\\S)\\s+(\\d+(?:[.,]\\d+)?)\\s*${UNIT_RE}?\\.?$`, 'i').exec(t);
  if (m) return { name: m[1], qty: `${num(m[2])} ${unit(m[3])}` };
  m = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*${UNIT_RE}?\\.?\\s+(.+)$`, 'i').exec(t);
  if (m) return { name: m[3], qty: `${num(m[1])} ${unit(m[2])}` };
  return { name: t, qty: null };
}
export const knownHints = () => state.known.slice(0, 300).map(k => ({ value: k.name }));
export const shopCount = () => state.shop.filter(x => !x.done).length;

const tabs = active => `<div class="subnav"><a href="#zakupy" class="${active === 'lista' ? 'on' : ''}">Lista</a><a href="#spizarnia" class="${active === 'spizarnia' ? 'on' : ''}">Spiżarnia</a><a href="#karty" class="${active === 'karty' ? 'on' : ''}">Karty</a><a href="#kaucja" class="${active === 'kaucja' ? 'on' : ''}">Kaucja</a></div>`;
export const shopTabs = active => tabs(active);
export const renderPantryTab = () => renderPantry(tabs('spizarnia'));
const needSql = () => state.shopReady ? '' : `<section class="card warn"><b>Brak tabel zakupów.</b> Uruchom <code>schema-zakupy.sql</code> w Supabase (SQL Editor), potem odśwież.</section>`;

// ------------------------------------------------------------- LISTA
let editMode = false;
const mine = new Set();            // pozycje odhaczone/odznaczone na tym telefonie (nie animujemy ich jak zdalnych)
let knownDone = null;              // id odhaczonych przy poprzednim rysowaniu
const fresh = new Map();           // id → czas: odhaczone przez drugą osobę, chwilę zostają na miejscu
let touching = false, pendingDraw = false;
const redraw = () => { if (touching) pendingDraw = true; else if (route() === 'zakupy') renderShop(); };
document.addEventListener('pointerdown', e => { if (e.target.closest?.('#view')) touching = true; }, true);
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { touching = false; if (pendingDraw || [...fresh.values()].includes('expired')) { pendingDraw = false; setTimeout(redraw, 0); } }, true);
const route = () => (location.hash.slice(1) || 'start').split('?')[0];
const hasDoneBy = () => state.shop.some(x => 'done_by' in x);
const meId = () => state.user?.id;
const initialOf = uid => (state.members.find(m => m.user_id === uid)?.display_name || '?').trim()[0]?.toUpperCase() || '?';
function tick(item) {
  mine.add(item.id);
  const done = !item.done;
  db.updateShopItem(item, { done, done_at: done ? new Date().toISOString() : null, ...(hasDoneBy() ? { done_by: done ? meId() || null : null } : {}) });
  if (done) toast(`Odhaczono: ${item.name}`, false, { label: 'Cofnij', fn: () => { const it = state.shop.find(x => x.id === item.id); if (it?.done) tick(it); } });
}
let sel = (() => { try { return localStorage.getItem('dom:shoplist') ?? '*'; } catch { return '*'; } })();
const setSel = v => { sel = v; try { localStorage.setItem('dom:shoplist', v); } catch {} };
const listNames = () => [...new Set([...state.lists.map(l => l.name), ...state.shop.map(x => x.list).filter(Boolean)])];
const LIST_ICON = { '🪑': 'sofa', '📦': 'box', '🔨': 'hammer', '💊': 'pill', '🛍️': 'bag', '🛒': 'cart' };
const listIcon = n => icon(LIST_ICON[state.lists.find(l => l.name === n)?.icon] || 'bag', 'ic-svg ic-inline');
const byAisle = items => { let a = null; return items.map(x => { let h = ''; if (x.aisle !== a) { a = x.aisle; h = `<div class="day">${aisleIcon(a)} ${esc(a)}</div>`; } return h + itemRow(x); }).join(''); };

export function renderShop() {
  const names = listNames();
  if (sel !== '*' && sel !== '' && !names.includes(sel)) setSel('*');
  const inSel = x => sel === '*' || (x.list || '') === sel;
  // zdalne odhaczenia: zostają chwilę na miejscu (szare), potem zjeżdżają do koszyka
  const now = Date.now();
  if (knownDone) for (const x of state.shop) if (x.done && !knownDone.has(x.id) && !mine.has(x.id) && !fresh.has(x.id)) {
    fresh.set(x.id, now); setTimeout(() => { fresh.set(x.id, 'expired'); redraw(); }, 1500);
  }
  // wygasłe przenosimy dopiero, gdy nikt nie trzyma palca na ekranie
  if (!touching) for (const [id, v] of [...fresh]) if (v === 'expired') fresh.delete(id);
  knownDone = new Set(state.shop.filter(x => x.done).map(x => x.id));
  for (const id of [...mine]) if (!state.shop.some(x => x.id === id)) mine.delete(id);
  const isFresh = x => fresh.has(x.id);
  const todo = state.shop.filter(x => (!x.done || isFresh(x)) && inSel(x))
    .sort((a, b) => (AISLE_ORDER[a.aisle] ?? 99) - (AISLE_ORDER[b.aisle] ?? 99) || a.created_at.localeCompare(b.created_at));
  const done = state.shop.filter(x => x.done && !isFresh(x) && inSel(x)).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
  const pending = db.shopQueue().length;
  const cnt = n => state.shop.filter(x => !x.done && (n === '*' || (x.list || '') === n)).length;
  const general = todo.filter(x => !x.list);
  let rows = '';
  if (sel === '*') {
    rows = byAisle(general);
    for (const n of names) { const it = todo.filter(x => x.list === n); if (it.length) rows += `<div class="day listhdr">${listIcon(n)} ${esc(n)}</div>` + it.map(itemRow).join(''); }
  } else rows = sel === '' ? byAisle(todo) : todo.map(itemRow).join('');
  const target = sel === '*' || sel === '' ? 'ogólnej' : sel;

  view.innerHTML = `
    ${tabs('lista')}${needSql()}
    <div class="row between shophead"><span></span><button type="button" class="btn small" id="editList" aria-pressed="${editMode}">${editMode ? 'Gotowe' : `${icon('edit')} Edytuj listę`}</button></div>
    <div class="pills listbar">
      ${[['*', 'Wszystkie'], ['', `${icon('cart', 'ic-svg ic-inline')} Ogólna`], ...names.map(n => [n, `${listIcon(n)} ${esc(n)}`])].map(([v, l]) =>
        `<button type="button" class="pill${v === sel ? ' on' : ''}" data-l="${esc(v)}">${l}${cnt(v) ? ` <small>${cnt(v)}</small>` : ''}</button>`).join('')}
      <button type="button" class="pill" id="newList" aria-label="Nowa lista">＋ lista</button>
    </div>
    <form class="qadd" id="af" autocomplete="off">
      <label class="qin">${icon('cart')}<input name="name" placeholder="Dopisz, np. mleko 2 l" aria-label="Dopisz do listy: ${esc(target)}" enterkeyhint="done" value="${esc(draft.name)}"></label>
      <button class="qplus" aria-label="Dodaj do listy">${icon('plus')}</button>
    </form>
    ${sugRow('knownSug', knownHints())}
    ${pending ? `<p class="hint">${state.online ? 'Wysyłanie…' : `Offline — ${pending} zmian wyśle się po powrocie sieci.`}</p>` : ''}
    <section class="slist${editMode ? ' editing' : ''}">${rows || '<p class="muted center pad">Lista jest pusta. Dopisz coś w polu wyżej.</p>'}</section>
    ${done.length ? `<section class="slist basket" aria-label="W koszyku"><div class="bhead"><span>W koszyku (${done.length})</span></div>${done.map(itemRow).join('')}</section>
      <div class="row between">
        <button class="btn" id="clr">Wyczyść koszyk</button>
        <button class="btn primary" id="toExp">Zapisz jako wydatek</button>
      </div>` : ''}
    ${sel !== '*' && sel !== '' ? `<button class="btn danger small" id="delList">Usuń listę „${esc(sel)}”</button>` : ''}`;

  view.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { setSel(b.dataset.l); renderShop(); });
  view.querySelector('#newList').onclick = () => {
    const n = prompt('Nazwa nowej listy (np. IKEA, Internet, Budowlany, Apteka):'); if (!n?.trim()) return;
    guard(async () => { await db.saveList(n.trim(), /ikea|dom|mebl/i.test(n) ? '🪑' : /internet|allegro|amazon|online/i.test(n) ? '📦' : /bud|castor|leroy|obi/i.test(n) ? '🔨' : /aptek/i.test(n) ? '💊' : '🛍️');
      setSel(n.trim()); renderShop(); });
  };
  view.querySelector('#delList')?.addEventListener('click', () => confirm(`Usunąć listę „${sel}”? Jej pozycje trafią do ogólnej.`) &&
    guard(async () => { const n = sel; setSel('*'); await db.deleteList(n); }));

  const f = view.querySelector('#af');
  // tekst w polu przetrwa odświeżenie listy (np. gdy druga osoba coś odhaczy)
  f.oninput = f.onchange = () => { draft.name = f.name.value; };
  bindSugRow(view, f.name, 'knownSug', knownHints(), () => { draft.name = f.name.value; f.requestSubmit(); });
  view.querySelector('#editList').onclick = () => { editMode = !editMode; renderShop(); };
  f.name.onfocus = () => draft.focus = true;
  f.name.onblur = () => setTimeout(() => { if (document.activeElement?.closest('#af') == null) draft.focus = false; }, 0);
  if (draft.focus) f.name.focus();
  f.onsubmit = e => {
    e.preventDefault();
    const { name, qty } = parseShopText(f.name.value); if (!name) return;
    draft = { name: '', qty: '', unit: 'szt', focus: true };
    db.addShopItem(name, qty || '', guessAisle(name), sel !== '*' && sel !== '' ? sel : null);
  };
  view.querySelectorAll('.sitem').forEach(el => {
    const item = state.shop.find(x => x.id === el.dataset.id);
    el.querySelector('.tick').onclick = () => editMode ? go('produkt?id=' + item.id) : fresh.has(item.id) ? null : tick(item);
  });
  view.querySelector('#clr')?.addEventListener('click', () => {
    if (!confirm(`Usunąć ${done.length} kupionych pozycji z listy?`)) return;
    const food = done.filter(x => !x.list);
    if (food.length && state.extrasReady && state.online && confirm('Dodać kupione z listy ogólnej do spiżarni?'))
      guard(async () => { await boughtToPantry(food); db.clearBought(done); toast('Dodano do spiżarni'); });
    else db.clearBought(done);
  });
  view.querySelector('#toExp')?.addEventListener('click', () => {
    const g = db.homeGroup(); if (!g) return;
    const custom = sel !== '*' && sel !== '';
    const cat = custom ? null : state.categories.find(c => c.name === 'Spożywcze');
    go(`wydatek?g=${g.id}${cat ? '&cat=' + cat.id : ''}${custom ? '&title=' + encodeURIComponent(sel) : ''}&note=${encodeURIComponent(done.map(x => x.name).join(', ').slice(0, 300))}`);
  });
}

function itemRow(x) {
  const fade = fresh.has(x.id);
  const who = x.done && x.done_by && x.done_by !== meId() ? `<span class="who" aria-label="odhaczone przez ${esc(state.members.find(m => m.user_id === x.done_by)?.display_name || 'drugą osobę')}">${esc(initialOf(x.done_by))}</span>` : '';
  return `<div class="sitem${x.done && !fade ? ' is-done' : ''}${fade ? ' fading' : ''}${x._pending ? ' pending' : ''}" data-id="${x.id}">
    <button class="tick" role="${editMode ? 'link' : 'checkbox'}" ${editMode ? `aria-label="Edytuj: ${esc(x.name)}"` : `aria-checked="${!!x.done}"`}><span class="box">${x.done ? icon('check') : editMode ? icon('edit') : ''}</span>
      <span class="nm">${esc(x.name)}</span>${who}${x.qty ? `<small class="q">${esc(x.qty)}</small>` : ''}</button></div>`;
}

export function renderShopItem(params) {
  const x = state.shop.find(i => i.id === params.id);
  if (!x) { go('zakupy'); return; }
  view.innerHTML = `
    <form class="card" id="ef">
      <h2>Produkt</h2>
      <label class="field">Nazwa<input name="name" value="${esc(x.name)}" required></label>
      <div class="field">Ilość</div>
      <div class="qtyrow"><button type="button" class="btn" id="qm">−</button><input name="qty" inputmode="decimal" value="${esc(splitQty(x.qty).n)}">
        ${unitSelect('unit', splitQty(x.qty).u || 'szt')}<button type="button" class="btn" id="qp">+</button></div>
      <label class="field">Lista<select name="list" style="width:100%"><option value="">Ogólna</option>${listNames().map(n => `<option ${n === x.list ? 'selected' : ''} value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label>
      <label class="field">Dział<select name="aisle" style="width:100%">${AISLES.map(([a, i]) => `<option ${a === x.aisle ? 'selected' : ''} value="${esc(a)}">${i} ${esc(a)}</option>`).join('')}</select></label>
      <p class="hint">Zmiana działu zostanie zapamiętana dla tego produktu.</p>
      <div class="row between"><button type="button" class="btn danger" id="del">Usuń</button>
        <div class="row" style="margin:0"><button type="button" class="btn" id="cancel">Anuluj</button><button class="btn primary">Zapisz</button></div></div>
    </form>`;
  const f = view.querySelector('#ef');
  const step = d => { const v = parseFloat((f.qty.value || '0').replace(',', '.')) || 0; const s = ['kg', 'l'].includes(f.unit.value) ? 0.5 : ['g', 'ml'].includes(f.unit.value) ? 100 : 1;
    f.qty.value = String(Math.max(0, Math.round((v + d * s) * 100) / 100)).replace('.', ','); };
  view.querySelector('#qm').onclick = () => step(-1);
  view.querySelector('#qp').onclick = () => step(1);
  f.onsubmit = e => { e.preventDefault(); const q = f.qty.value.trim();
    db.updateShopItem(x, { name: f.name.value.trim(), qty: q && q !== '0' ? `${q} ${f.unit.value}` : null, aisle: f.aisle.value, ...(f.list.value || x.list ? { list: f.list.value || null } : {}) }); back('zakupy'); };
  view.querySelector('#cancel').onclick = () => back('zakupy');
  view.querySelector('#del').onclick = () => { db.deleteShopItem(x); back('zakupy'); };
}

// ------------------------------------------------------------- KARTY
const COLORS = ['#2f6f62', '#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2471a3', '#8e44ad', '#34495e', '#d81b60', '#6d4c41'];
// stary niebieski #2980b9 dawał za słaby kontrast z białym tekstem (4,3:1) — zapisane karty dostają ciemniejszy odcień
const cardColor = c => c === '#2980b9' ? '#2471a3' : c;
const COLOR_NAMES = ['morski', 'czerwony', 'pomarańczowy', 'żółty', 'zielony', 'niebieski', 'fioletowy', 'grafitowy', 'różowy', 'brązowy'];
const textOn = hex => {
  const n = parseInt(hex.slice(1), 16), ch = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  const L = .2126 * ch(n >> 16) + .7152 * ch(n >> 8 & 255) + .0722 * ch(n & 255);
  return (L + .05) / (0.0175 + .05) > 1.05 / (L + .05) ? '#1d2523' : '#fff';   // #1d2523 ≈ luminancja 0,0175
};

export function renderCards() {
  view.innerHTML = `${tabs('karty')}${needSql()}
    <div class="cards">${state.cards.map(c => `<a class="lcard" href="#karta?id=${c.id}" style="background:${esc(cardColor(c.color))};color:${textOn(cardColor(c.color))}">
      <b>${esc(c.name)}</b><small>${esc(c.number.slice(-4).padStart(Math.min(c.number.length, 8), '•'))}</small></a>`).join('')}
      <a class="lcard add" href="#karta-edytuj">+ Dodaj kartę</a></div>
    <p class="hint">Karty działają też bez internetu.</p>`;
}

let wakeLock = null;
export const keepScreenOn = () => navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }).catch(() => {});
export function renderCard(params) {
  const c = state.cards.find(x => x.id === params.id);
  if (!c) { go('karty'); return; }
  view.innerHTML = `
    <section class="card showcard">
      <div class="row between" style="margin:0"><h2 style="margin:0">${esc(c.name)}</h2><a class="btn small" href="#karta-edytuj?id=${c.id}">Edytuj</a></div>
      <div class="code-box" id="code"></div>
      <p class="cardnum">${esc(c.number.replace(/(.{4})/g, '$1 ').trim())}</p>
      ${c.note ? `<p class="hint center">${esc(c.note)}</p>` : ''}
    </section>
    <p class="hint center">Ekran nie zgaśnie, dopóki karta jest otwarta. Jeśli kasa nie czyta kodu — podgłośnij jasność ekranu.</p>
    <a class="btn" href="#karty">← Karty</a>`;
  drawCode(view.querySelector('#code'), c);
  navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }).catch(() => {});
}
window.addEventListener('hashchange', () => { if (!/^#(karta|kaucja-kod)\?/.test(location.hash)) { wakeLock?.release().catch(() => {}); wakeLock = null; } });

export function renderCardForm(params) {
  const c = params.id ? state.cards.find(x => x.id === params.id) : null;
  let color = (c && cardColor(c.color)) || COLORS[state.cards.length % COLORS.length];
  view.innerHTML = `
    <form class="card" id="cf" autocomplete="off">
      <h2>${c ? 'Edytuj kartę' : 'Nowa karta'}</h2>
      <div class="scanrow">
        <button type="button" class="btn primary big" id="scan">${icon('camera')} Aparat</button>
        <button type="button" class="btn big" id="scanImg">${icon('image')} Ze zdjęcia</button>
      </div>
      <input type="file" id="scanFile" accept="image/*" hidden>
      <p class="hint">Masz kartę w aplikacji sklepu? Zrób zrzut ekranu z kodem i wybierz go przyciskiem „Ze zdjęcia”.</p>
      <div id="scanBox"></div>
      <label class="field">Sklep<input name="name" value="${esc(c?.name || '')}" placeholder="Biedronka, Rossmann…" required></label>
      <label class="field">Numer karty<input name="number" value="${esc(c?.number || '')}" required inputmode="text"></label>
      <label class="field">Format kodu<select name="format" style="width:100%">${FORMATS.map(([v, l]) => `<option value="${v}" ${v === (c?.format || 'CODE128') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="code-box small" id="prev"></div>
      <div class="field">Kolor</div>
      <div class="swatches">${COLORS.map(x => `<button type="button" class="sw${x === color ? ' on' : ''}" data-c="${x}" style="background:${x}" aria-label="Kolor ${COLOR_NAMES[COLORS.indexOf(x)] || x}" aria-pressed="${x === color}"></button>`).join('')}</div>
      <label class="field">Notatka<input name="note" value="${esc(c?.note || '')}" placeholder="np. karta Oli"></label>
      <div class="row between">
        ${c ? '<button type="button" class="btn danger" id="del">Usuń</button>' : '<span></span>'}
        <div class="row" style="margin:0"><button type="button" class="btn" id="cancel">Anuluj</button><button class="btn primary">Zapisz</button></div>
      </div>
    </form>`;
  const f = view.querySelector('#cf');
  const preview = () => { const n = f.number.value.trim(); const box = view.querySelector('#prev'); if (n) drawCode(box, { number: n, format: f.format.value }); else box.innerHTML = ''; };
  f.number.oninput = () => { if (!c) f.format.value = guessFormat(f.number.value.trim()); preview(); };
  f.format.onchange = preview;
  preview();
  view.querySelectorAll('.sw').forEach(b => b.onclick = () => { color = b.dataset.c; view.querySelectorAll('.sw').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); });
  view.querySelector('#scan').onclick = () => guard(() => scan(f, preview));
  const file = view.querySelector('#scanFile');
  view.querySelector('#scanImg').onclick = () => { stopScan(); file.value = ''; file.click(); };
  file.onchange = () => file.files[0] && guard(() => scanImage(file.files[0], f, preview));
  view.querySelector('#cancel').onclick = () => { stopScan(); back('karty'); };
  view.querySelector('#del')?.addEventListener('click', () => confirm(`Usunąć kartę ${c.name}?`) && guard(async () => { await db.deleteCard(c.id); go('karty'); }));
  f.onsubmit = e => {
    e.preventDefault();
    guard(async () => {
      stopScan();
      await db.saveCard({ id: c?.id, name: f.name.value.trim(), number: f.number.value.trim(), format: f.format.value, color, note: f.note.value.trim() });
      toast('Zapisano'); go('karty');
    });
  };
}

// --- skanowanie aparatem (Chrome na Androidzie: BarcodeDetector)
const DET_FORMATS = { ean_13: 'EAN13', ean_8: 'EAN8', code_128: 'CODE128', upc_a: 'UPC', code_39: 'CODE39', itf: 'ITF', qr_code: 'QR' };
let stream = null, scanning = false;
export function stopScan() {
  scanning = false;
  stream?.getTracks().forEach(t => t.stop()); stream = null;
  const box = document.getElementById('scanBox'); if (box) box.innerHTML = '';
}
window.addEventListener('hashchange', stopScan);
async function detector() {
  if (!('BarcodeDetector' in window)) throw new Error('Ta przeglądarka nie umie skanować kodów — wpisz numer ręcznie.');
  const supported = await BarcodeDetector.getSupportedFormats();
  return new BarcodeDetector({ formats: Object.keys(DET_FORMATS).filter(x => supported.includes(x)) });
}
function fillCode(f, code, onDone) {
  // prefiks AIM (np. „]C1”) zdejmujemy; „]C1” = GS1-128
  const c = normalizeCode(code.rawValue, /^\]C1/.test(code.rawValue) ? null : DET_FORMATS[code.format]);
  f.number.value = c.number;
  f.format.value = c.format;
  navigator.vibrate?.(80);
  onDone(); toast('Odczytano kod');
}
// Kod ze zdjęcia lub zrzutu ekranu: próbuje całe zdjęcie, potem obrócone (kody pionowe) i pomniejszone (bardzo duże zdjęcia)
export async function scanImage(file, f, onDone) {
  const det = await detector();
  const img = await createImageBitmap(file);
  const tries = [{ rot: 0, max: 0 }, { rot: 90, max: 0 }, { rot: 0, max: 1600 }, { rot: 90, max: 1600 }];
  for (const t of tries) {
    let src = img;
    if (t.rot || (t.max && Math.max(img.width, img.height) > t.max)) {
      const k = t.max ? Math.min(1, t.max / Math.max(img.width, img.height)) : 1;
      const w = Math.round(img.width * k), h = Math.round(img.height * k);
      const c = document.createElement('canvas');
      c.width = t.rot ? h : w; c.height = t.rot ? w : h;
      const ctx = c.getContext('2d');
      if (t.rot) { ctx.translate(h, 0); ctx.rotate(Math.PI / 2); }
      ctx.drawImage(img, 0, 0, w, h);
      src = c;
    }
    const codes = await det.detect(src).catch(() => []);
    if (codes.length) { fillCode(f, codes[0], onDone); img.close?.(); return; }
  }
  img.close?.();
  throw new Error('Nie znalazłem kodu na zdjęciu. Przytnij zdjęcie do samego kodu albo wpisz numer ręcznie.');
}
export async function scan(f, onDone) {
  const det = await detector();
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
  const track = stream.getVideoTracks()[0];
  const caps = track.getCapabilities?.() || {};
  if (caps.focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  const box = view.querySelector('#scanBox');
  box.innerHTML = '<video class="scanvid" playsinline muted></video><p class="hint center">Skieruj aparat na kod kreskowy karty</p>';
  const video = box.querySelector('video');
  video.srcObject = stream; await video.play();
  scanning = true;
  while (scanning) {
    const codes = await det.detect(video).catch(() => []);
    if (codes.length) {
      stopScan(); fillCode(f, codes[0], onDone);
      return;
    }
    await new Promise(r => setTimeout(r, 200));
  }
}
