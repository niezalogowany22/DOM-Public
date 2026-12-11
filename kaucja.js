// Paragony kaucyjne — bony z automatu za butelki i puszki, do wykorzystania przy kasie
import * as db from './db.js';
import { state, sb } from './db.js';
import { view, esc, go, back, toast, guard, icon, sugRow, bindSugRow } from './ui.js';
import { fmtMoney, fmtDate, today, monthKey, monthName } from './split.js';
import { shopTabs, FORMATS, guessFormat, drawCode, keepScreenOn, scan, scanImage, stopScan } from './zakupy.js';
import { normalizeCode } from './kody.js';

async function run(p) { const { data, error } = await p; if (error) throw error; return data; }
function online() { if (!navigator.onLine) throw new Error('Brak internetu — ta zmiana wymaga połączenia.'); }
const needSql = () => state.kaucjaReady ? '' : `<section class="card warn"><b>Brak tabeli paragonów kaucyjnych.</b> Uruchom <code>schema-kaucja.sql</code> w Supabase, potem odśwież.</section>`;

export const openReceipts = () => state.receipts.filter(r => !r.used_on);
export const openSum = () => openReceipts().reduce((s, r) => s + Number(r.amount), 0);
const recoveredIn = m => state.receipts.filter(r => r.used_on && monthKey(r.used_on) === m).reduce((s, r) => s + Number(r.amount), 0);
const daysLeft = d => d ? Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5) : null;
const who = id => state.members.find(m => m.user_id === id)?.display_name || '';

function expiryText(r) {
  const n = daysLeft(r.expires_on);
  if (n == null) return '';
  if (n < 0) return `<span class="neg">termin minął ${fmtDate(r.expires_on)}</span>`;
  if (n <= 3) return `<span class="neg">ważny jeszcze ${n === 0 ? 'dziś' : n === 1 ? '1 dzień' : n + ' dni'}</span>`;
  return `ważny do ${fmtDate(r.expires_on)}`;
}

// ------------------------------------------------------------- lista
export function renderKaucja() {
  const open = openReceipts().slice().sort((a, b) => (a.expires_on || '9999').localeCompare(b.expires_on || '9999') || a.issued_on.localeCompare(b.issued_on));
  const m = monthKey(today());
  view.innerHTML = `${shopTabs('kaucja')}${needSql()}
    <a class="btn primary big" href="#kaucja-edytuj">${icon('camera')} Zeskanuj paragon</a>
    ${open.length ? `<a class="money kmoney" href="#kaucja-historia"><span class="main"><span class="mv num">${fmtMoney(openSum())}</span><span class="ml">do odebrania przy kasie, ${open.length} ${open.length === 1 ? 'paragon' : open.length >= 2 && open.length <= 4 ? 'paragony' : 'paragonów'}</span></span></a>` : ''}
    ${open.length ? `<section class="slist">${open.map(r => `
      <div class="voucher">
        <a class="vhead" href="#kaucja-kod?id=${r.id}">
          <span class="ic">${icon('recycle')}</span>
          <span class="tt"><b>${esc(r.shop)}</b><small class="muted">${fmtDate(r.issued_on)}${r.note ? ' · ' + esc(r.note) : ''}${r.expires_on ? ' · ' + expiryText(r) : ''}</small></span>
          <b class="am">${fmtMoney(r.amount)}</b>
        </a>
        <div class="vrow">
          ${r.number ? `<a class="vcode" href="#kaucja-kod?id=${r.id}" aria-label="Pokaż kod paragonu ${esc(r.shop)}" data-code="${r.id}"></a>` : '<span class="muted small">bez kodu — pokaż paragon w kasie</span>'}
          <button class="btn" data-used="${r.id}">${icon('check')} Wykorzystany</button>
        </div>
      </div>`).join('')}</section>`
      : `<p class="muted center pad">Brak paragonów do wykorzystania. Po oddaniu butelek zeskanuj paragon z automatu przyciskiem wyżej.</p>`}
    <a class="link" href="#kaucja-historia">${icon('history', 'ic-svg ic-inline')} Historia wykorzystanych</a>
`;
  view.querySelectorAll('[data-code]').forEach(el => {
    const r = state.receipts.find(x => x.id === el.dataset.code);
    drawCode(el, { number: r.number, format: r.format || guessFormat(r.number) });
  });
  view.querySelectorAll('[data-used]').forEach(b => b.onclick = () => guard(() => setUsed(b.dataset.used, true)));
}

async function setUsed(id, used) {
  online();
  await run(sb.from('deposit_receipts').update(used ? { used_on: today(), used_by: state.user.id } : { used_on: null, used_by: null }).eq('id', id));
  await db.refresh();
  toast(used ? 'Oznaczono jako wykorzystany' : 'Przywrócono');
}

// ------------------------------------------------------------- kod przy kasie
export function renderKaucjaKod(params) {
  const r = state.receipts.find(x => x.id === params.id);
  if (!r) { go('kaucja'); return; }
  view.innerHTML = `
    <section class="card showcard">
      <div class="row between" style="margin:0"><h2 style="margin:0">${esc(r.shop)} · ${fmtMoney(r.amount)}</h2><a class="btn small" href="#kaucja-edytuj?id=${r.id}">Edytuj</a></div>
      ${r.number ? `<div class="code-box" id="code"></div><p class="cardnum">${esc(r.number)}</p>` : '<p class="muted">Ten paragon nie ma zapisanego kodu.</p>'}
      <p class="hint center">${fmtDate(r.issued_on)}${r.expires_on ? ' · ' + expiryText(r) : ''}${r.used_on ? ` · wykorzystany ${fmtDate(r.used_on)}${r.used_by ? ' (' + esc(who(r.used_by)) + ')' : ''}` : ''}</p>
    </section>
    ${r.used_on ? `<button class="btn" id="undo">Przywróć do wykorzystania</button>` : `<button class="btn primary big" id="used">${icon('check')} Wykorzystany</button>`}
    <p class="hint center">Ekran nie zgaśnie, dopóki kod jest otwarty.</p>`;
  if (r.number) drawCode(view.querySelector('#code'), { number: r.number, format: r.format || guessFormat(r.number) });
  keepScreenOn();
  view.querySelector('#used')?.addEventListener('click', () => guard(async () => { await setUsed(r.id, true); back('kaucja'); }));
  view.querySelector('#undo')?.addEventListener('click', () => guard(async () => { await setUsed(r.id, false); back('kaucja'); }));
}

// ------------------------------------------------------------- historia
export function renderKaucjaHistoria() {
  const used = state.receipts.filter(r => r.used_on).sort((a, b) => b.used_on.localeCompare(a.used_on));
  const byMonth = {};
  for (const r of used) (byMonth[monthKey(r.used_on)] ||= []).push(r);
  view.innerHTML = `<h2>Wykorzystane paragony</h2>
    ${Object.entries(byMonth).map(([m, list]) => `
      <h3>${esc(monthName(m))} · ${fmtMoney(list.reduce((s, r) => s + Number(r.amount), 0))}</h3>
      <section class="card flush">${list.map(r => `<a class="xrow" href="#kaucja-kod?id=${r.id}"><span class="ic">${icon('recycle')}</span>
        <span class="tt"><b>${esc(r.shop)}</b><small class="muted">wykorzystany ${fmtDate(r.used_on)}${r.used_by ? ' · ' + esc(who(r.used_by)) : ''}</small></span><b class="am">${fmtMoney(r.amount)}</b></a>`).join('')}</section>`).join('')
      || '<p class="muted center pad">Jeszcze nic nie wykorzystano.</p>'}`;
}

// ------------------------------------------------------------- formularz
export function renderKaucjaForm(params) {
  const r = params.id ? state.receipts.find(x => x.id === params.id) : null;
  const shops = [...new Set([...state.receipts.map(x => x.shop), ...state.cards.map(c => c.name), 'Biedronka', 'Lidl', 'Żabka', 'Kaufland', 'Auchan', 'Carrefour', 'Dino', 'Netto', 'Stokrotka'])];
  view.innerHTML = `
    <form class="card" id="kf" autocomplete="off">
      <h2>${r ? 'Edytuj paragon' : 'Paragon kaucyjny'}</h2>
      <div class="scanrow">
        <button type="button" class="btn primary big" id="scan">${icon('camera')} Aparat</button>
        <button type="button" class="btn big" id="scanImg">${icon('image')} Ze zdjęcia</button>
      </div>
      <input type="file" id="scanFile" accept="image/*" hidden>
      <div id="scanBox"></div>
      <label class="field">Sklep<input name="shop" value="${esc(r?.shop || '')}" placeholder="Biedronka, Lidl…" autocomplete="off" required></label>
      ${sugRow('shopSug', r ? [] : shops.map(s => ({ value: s })))}
      <label class="field">Kwota (zł)<input name="amount" inputmode="decimal" value="${r ? String(r.amount).replace('.', ',') : ''}" placeholder="np. 3,50" required></label>
      <div class="pills quick" id="qa">${[0.5, 1, 2, 5].map(v => `<button type="button" class="pill" data-add="${v}">+${String(v.toFixed(2)).replace('.', ',')}</button>`).join('')}</div>
      <label class="field">Kod z paragonu<input name="number" inputmode="numeric" value="${esc(r?.number ? normalizeCode(r.number, r.format).number : '')}" placeholder="opcjonalnie"></label>
      <label class="field">Format kodu<select name="format">${FORMATS.map(([v, l]) => `<option value="${v}" ${v === (r?.number ? normalizeCode(r.number, r.format).format : (r?.format || 'EAN13')) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div id="prev" class="code-box"></div>
      <div class="row">
        <label class="field" style="flex:1">Data<input type="date" name="issued_on" value="${esc(r?.issued_on || today())}" required></label>
        <label class="field" style="flex:1">Ważny do<input type="date" name="expires_on" value="${esc(r?.expires_on || '')}"></label>
      </div>
      <label class="field">Notatka<input name="note" value="${esc(r?.note || '')}" placeholder="np. 7 butelek"></label>
      <div class="row">
        <button class="btn primary big" style="flex:1">Zapisz</button>
        ${r ? '<button type="button" class="btn danger" id="del">Usuń</button>' : ''}
      </div>
    </form>`;
  const f = view.querySelector('#kf');
  const prev = view.querySelector('#prev');
  const preview = () => { const n = f.number.value.trim(); prev.hidden = !n; if (n) drawCode(prev, { number: n, format: f.format.value }); };
  preview();
  f.number.oninput = () => { f.format.value = guessFormat(f.number.value.trim()); preview(); };
  f.format.onchange = preview;
  view.querySelector('#qa').onclick = e => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    const cur = parseFloat(f.amount.value.replace(',', '.')) || 0;
    f.amount.value = (cur + Number(b.dataset.add)).toFixed(2).replace('.', ',');
  };
  view.querySelector('#scan').onclick = () => guard(() => scan(f, preview));
  const file = view.querySelector('#scanFile');
  view.querySelector('#scanImg').onclick = () => { stopScan(); file.value = ''; file.click(); };
  file.onchange = () => file.files[0] && guard(() => scanImage(file.files[0], f, preview));
  view.querySelector('#del')?.addEventListener('click', () => confirm('Usunąć ten paragon?') && guard(async () => {
    online(); await run(sb.from('deposit_receipts').delete().eq('id', r.id)); await db.refresh(); go('kaucja');
  }));
  f.onsubmit = e => {
    e.preventDefault();
    guard(async () => {
      online();
      const amount = Math.round(parseFloat(f.amount.value.replace(',', '.')) * 100) / 100;
      if (!(amount > 0)) throw new Error('Podaj kwotę');
      const row = { shop: f.shop.value.trim(), amount, number: f.number.value.trim() || null, format: f.number.value.trim() ? f.format.value : null,
        issued_on: f.issued_on.value, expires_on: f.expires_on.value || null, note: f.note.value.trim() || null };
      if (r) await run(sb.from('deposit_receipts').update(row).eq('id', r.id));
      else await run(sb.from('deposit_receipts').insert({ ...row, household_id: state.household.id }));
      stopScan();
      await db.refresh();
      toast('Zapisano'); go('kaucja');
    });
  };
}
