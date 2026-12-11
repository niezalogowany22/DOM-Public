// Rośliny — lista, podlewanie, sugerowany okres (sezon + dopasowanie do Waszych podlewań), Kalendarz Google
import * as db from './db.js';
import { state, sb } from './db.js';
import { view, esc, go, back, toast, guard, icon, pills, bindPills, sugRow, bindSugRow } from './ui.js';
import { fmtDate, fmtDateLong, today } from './split.js';
import { SPECIES, LIGHT, WATER, HUM, searchSpecies, speciesByKey, careFromSpecies } from './rosliny-baza.js';
import { G, api, grEnsure } from './gr-data.js';

async function run(p) {
  const { data, error } = await p;
  if (error) throw /qty/.test(error.message || '') ? new Error('Brak kolumny „qty” — uruchom ponownie schema-rosliny.sql w Supabase.') : error;
  return data;
}
function online() { if (!navigator.onLine) throw new Error('Brak internetu — ta zmiana wymaga połączenia.'); }
const needSql = () => state.plantsReady ? '' : `<section class="card warn"><b>Brak tabel roślin.</b> Uruchom <code>schema-rosliny.sql</code> w Supabase, potem odśwież.</section>`;

// ------------------------------------------------------------- daty i okres podlewania
const addDays = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE'); };
const diffDays = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
export const isWinter = d => { const m = +d.slice(5, 7); return m >= 10 || m <= 3; };   // październik–marzec
const range = (p, d) => (isWinter(d) ? p.care?.winter : p.care?.summer) || null;
const mid = r => Math.max(1, Math.round((r[0] + r[1]) / 2));
export function suggested(p, d = today(), withFactor = true) {
  const r = range(p, d);
  return r ? Math.max(1, Math.round(mid(r) * (withFactor ? Number(p.factor || 1) : 1))) : null;
}
export const interval = (p, d = today()) => p.interval_days || suggested(p, d) || 7;
export const dueIn = p => p.next_due ? diffDays(today(), p.next_due) : 0;   // <0 po terminie, 0 dziś
export const plantsDue = () => state.plants.filter(p => dueIn(p) <= 0);
const statusText = p => { const n = dueIn(p); return n < -1 ? `<b class="neg">${-n} dni po terminie</b>` : n === -1 ? '<b class="neg">1 dzień po terminie</b>' : n === 0 ? 'dziś' : n === 1 ? 'jutro' : `za ${n} dni`; };
const waterings = pid => state.waterings.filter(w => w.plant_id === pid).sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at));
const plural = n => n === 1 ? 'roślina' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? 'rośliny' : 'roślin';
const qtyOf = p => Math.max(1, Number(p.qty) || 1);
const label = p => p.name + (qtyOf(p) > 1 ? ` ×${qtyOf(p)}` : '');
const who = id => state.members.find(m => m.user_id === id)?.display_name || '';

// Dopasowanie do Waszych podlewań: mediana ostatnich odstępów (min. 3), gdy różni się od obecnego okresu o 2+ dni
export function learned(p) {
  const days = [...new Set(waterings(p.id).map(w => w.day))].sort();
  const gaps = [];
  for (let i = 1; i < days.length; i++) gaps.push(diffDays(days[i - 1], days[i]));
  const last = gaps.slice(-4);
  if (last.length < 3) return null;
  const m = [...last].sort((a, b) => a - b)[Math.floor(last.length / 2)];
  const cur = interval(p);
  if (Math.abs(m - cur) < 2) return null;
  try { if (JSON.parse(localStorage.getItem('dom:plantnope') || '{}')[p.id] === m) return null; } catch {}
  return m;
}

// ------------------------------------------------------------- zapisy
async function syncCalendar(p, date) {
  const cal = state.plantSettings?.calendar_id;
  if (!cal || !p.calendar) return;
  try {
    await grEnsure();
    if (!G.settings?.api_url) return;
    const r = await api('event', { calendarId: cal, eventId: p.cal_event_id || null, date: date || null,
      title: `Podlej: ${label(p)}`, description: [p.room, p.latin].filter(Boolean).join(' · ') + '\nDodane przez aplikację Dom' });
    const id = r.eventId || null;
    if (id !== (p.cal_event_id || null)) await run(sb.from('plants').update({ cal_event_id: id }).eq('id', p.id));
  } catch (e) {
    toast('Kalendarz: ' + (/Nieznana akcja/.test(e.message) ? 'zaktualizuj skrypt Apps Script (apps-script/Code.gs).' : e.message), true);
  }
}
async function water(p, day = today()) {
  online();
  await run(sb.from('plant_waterings').insert({ household_id: state.household.id, plant_id: p.id, day }));
  const last = !p.last_watered || day >= p.last_watered ? day : p.last_watered;
  const next = addDays(last, interval(p, last));
  await run(sb.from('plants').update({ last_watered: last, next_due: next }).eq('id', p.id));
  syncCalendar({ ...p, last_watered: last }, next);
}
// Start: „Podlane” z możliwością cofnięcia (p = stan rośliny sprzed podlania)
export async function waterPlant(p) { const day = today(); await water(p, day); return day; }
export async function unwaterPlant(p, day) {
  online();
  await run(sb.from('plant_waterings').delete().eq('plant_id', p.id).eq('day', day));
  await run(sb.from('plants').update({ last_watered: p.last_watered || null, next_due: p.next_due || null }).eq('id', p.id));
  syncCalendar(p, p.next_due);
}
async function recompute(p) {
  const list = waterings(p.id);
  const last = list[0]?.day || null;
  const next = last ? addDays(last, interval(p, last)) : today();
  await run(sb.from('plants').update({ last_watered: last, next_due: next }).eq('id', p.id));
  syncCalendar(p, next);
}

// ------------------------------------------------------------- lista
let room = (() => { try { return localStorage.getItem('dom:plantroom') || ''; } catch { return ''; } })();
const rooms = () => [...new Set(state.plants.map(p => p.room).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl'));
const avatar = p => `<span class="ic plant-av" data-photo="${esc(p.photo_path || '')}">${p.photo_path ? '' : icon('leaf')}</span>`;

function plantRow(p, withWater) {
  return `<div class="xrow plant-row">
    <a class="plant-link" href="#roslina?id=${p.id}">${avatar(p)}<span class="tt"><b>${esc(p.name)}${qtyOf(p) > 1 ? ` <span class="badge">×${qtyOf(p)}</span>` : ''}</b><small class="muted">${[p.room, statusText(p)].filter(Boolean).join(' · ')}</small></span></a>
    ${withWater ? `<button class="btn icon-only water" data-water="${p.id}" aria-label="Podlej: ${esc(label(p))}">${icon('drop')}</button>` : ''}
  </div>`;
}

const pl3 = (n, one, few, many) => n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;
function roomRow(p) {
  return `<div class="prow${dueIn(p) < 0 ? ' late' : ''}"><a class="plant-link" href="#roslina?id=${p.id}">${avatar(p)}<span class="tt"><b>${esc(p.name)}${qtyOf(p) > 1 ? ` <span class="badge">×${qtyOf(p)}</span>` : ''}</b><small>${statusText(p)}</small></span></a></div>`;
}
function dueRow(p) {
  const late = dueIn(p) < 0;
  return `<div class="prow${late ? ' late' : ''}">
    <a class="plant-link" href="#roslina?id=${p.id}">${avatar(p)}<span class="tt"><b>${esc(p.name)}${qtyOf(p) > 1 ? ` <span class="badge">×${qtyOf(p)}</span>` : ''}</b><small>${[p.room && esc(p.room), statusText(p)].filter(Boolean).join(', ')}</small></span></a>
    <button type="button" class="btn small${late ? ' primary' : ''}" data-water="${p.id}" aria-label="Podlane: ${esc(label(p))}">Podlane</button></div>`;
}
async function waterWithUndo(ps) {
  const before = ps.map(p => ({ ...p })), days = [];
  for (const p of ps) { days.push(today()); await water(p); }
  await db.refresh();
  toast(ps.length === 1 ? `Podlano: ${label(ps[0])}` : `Podlano ${ps.length} ${pl3(ps.length, 'roślinę', 'rośliny', 'roślin')}`, false,
    { label: 'Cofnij', fn: () => guard(async () => { for (let i = 0; i < before.length; i++) await unwaterPlant(before[i], days[i]); await db.refresh(); }) });
}
export function renderPlants() {
  const all = [...state.plants].sort((a, b) => dueIn(a) - dueIn(b) || a.name.localeCompare(b.name, 'pl'));
  const due = all.filter(p => dueIn(p) <= 0);
  const soon = all.filter(p => dueIn(p) > 0 && dueIn(p) <= 2);
  const byRoom = new Map();
  for (const p of [...state.plants].sort((a, b) => a.name.localeCompare(b.name, 'pl'))) { const r = p.room || 'Bez pokoju'; byRoom.set(r, [...(byRoom.get(r) || []), p]); }
  const roomNames = [...byRoom.keys()].sort((a, b) => a.localeCompare(b, 'pl'));
  const nDue = due.reduce((a, p) => a + qtyOf(p), 0);
  view.innerHTML = `${needSql()}
    ${state.plants.length ? `
      <div class="row between" style="margin:0"><h2 class="ptoday">Dziś do podlania (${nDue})</h2><a class="btn small" href="#rosliny-ustawienia">${icon('calendar', 'ic-svg ic-inline')} Kalendarz: ${state.plantSettings?.calendar_id ? 'wł.' : 'wył.'}</a></div>
      ${due.length ? `<section class="pdue">${due.map(dueRow).join('')}</section>
        ${due.length > 1 ? `<button class="btn" id="all">${icon('drop')} Podlej wszystkie</button>` : ''}`
        : `<p class="muted">Wszystko podlane.${all[0] ? ` Następne: ${esc(all[0].name)}, ${statusText(all[0])}.` : ''}</p>`}
      ${soon.length ? `<p class="psoon"><b>Za ${dueIn(soon[soon.length - 1]) === 1 ? '1 dzień' : '2 dni'}:</b> ${soon.map(p => esc(p.name)).join(', ')}</p>` : ''}
      <h2 class="sh">Wszystkie po pokojach</h2>
      <section class="prooms">${roomNames.map(r => `<h3>${esc(r)}</h3>${byRoom.get(r).map(p => roomRow(p)).join('')}`).join('')}</section>
      <a class="fab" href="#roslina-edytuj" aria-label="Dodaj roślinę">${icon('plus')}<span>Roślina</span></a>`
    : `<p><a class="link" href="#rosliny-ustawienia">${icon('calendar', 'ic-svg ic-inline')} Kalendarz Google: ${state.plantSettings?.calendar_id ? 'włączony' : 'wyłączony'}</a></p><section class="pempty center pad"><p>${icon('leaf')}</p><p><b>Dodaj pierwszą roślinę.</b></p><p class="muted">Wpisz nazwę po polsku albo po łacinie — wymagania i co ile podlewać uzupełnią się same.</p>
        <a class="btn primary" href="#roslina-edytuj">${icon('plus')} Dodaj roślinę</a></section>`}
`;
  loadPhotos();
  view.querySelectorAll('[data-water]').forEach(b => b.onclick = () => guard(() => waterWithUndo([state.plants.find(x => x.id === b.dataset.water)])));
  view.querySelector('#all')?.addEventListener('click', () => guard(() => waterWithUndo(plantsDue())));
}

function loadPhotos() {
  view.querySelectorAll('[data-photo]').forEach(el => {
    if (el.dataset.photo) db.receiptUrl(el.dataset.photo).then(u => { el.style.backgroundImage = `url("${u}")`; el.classList.add('has-photo'); }).catch(() => {});
  });
}

// ------------------------------------------------------------- szczegóły
const tile = (ic, label, val, cls) => `<div class="ptile ${cls}"><span class="cap">${icon(ic, 'ic-svg ic-inline')} ${label}</span><b>${esc(val || '—')}</b></div>`;

export function renderPlant(params) {
  const p = state.plants.find(x => x.id === params.id);
  if (!p) { go('rosliny'); return; }
  const c = p.care || {};
  const hist = waterings(p.id);
  const lrn = learned(p);
  const s = c.summer, w = c.winter;
  view.innerHTML = `
    <div class="plant-hero" data-photo="${esc(p.photo_path || '')}" role="img" aria-label="${esc(p.name)}">${p.photo_path ? '' : icon('leaf')}</div>
    <div class="row between" style="align-items:flex-end;margin:12px 0 4px">
      <div><h2 style="margin:0">${esc(p.name)}${qtyOf(p) > 1 ? ` <span class="badge">×${qtyOf(p)}</span>` : ''}</h2><p class="muted small" style="margin:0"><i>${esc(p.latin || '')}</i>${p.room ? ' · ' + esc(p.room) : ''}</p></div>
      <span class="badge">${c.source === 'dom' ? 'baza Dom' : c.source === 'perenual' ? 'Perenual' : 'ręcznie'}</span>
    </div>
    ${c.toxic || c.tip || (c.toxic === null && c.source === 'dom') ? `<section class="pwarn" aria-label="Ważne">
      ${c.toxic ? `<p class="pw danger">${icon('paw', 'ic-svg ic-inline')} <b>Trująca dla kotów i psów</b> — stawiaj poza ich zasięgiem.</p>` : c.toxic === null && c.source === 'dom' ? `<p class="pw">${icon('paw', 'ic-svg ic-inline')} Toksyczność dla zwierząt: brak pewnych danych — jeśli macie kota lub psa, stawiaj poza ich zasięgiem.</p>` : ''}
      ${c.tip ? `<p class="pw">${icon('leaf', 'ic-svg ic-inline')} <b>Porada:</b> ${esc(c.tip)}</p>` : ''}</section>` : ''}
    <div class="ptiles">
      ${tile('sun', 'Światło', LIGHT[c.light], 't-sun')}
      ${tile('drop', 'Podlewanie', WATER[c.water], 't-water')}
      ${tile('humid', 'Wilgotność', HUM[c.hum], 't-hum')}
      ${tile('temp', 'Temperatura', c.temp, 't-temp')}
    </div>
    <section class="card">
      <div class="row between" style="margin:0">
        <span><span class="cap muted">Następne podlewanie, co ${interval(p)} dni</span><br><b>${p.next_due ? esc(fmtDateLong(p.next_due)) : 'dziś'}</b> <span class="muted small">(${statusText(p)})</span></span>
        ${state.plantSettings?.calendar_id && p.calendar ? `<span class="muted small">${icon('calendar', 'ic-svg ic-inline')} w kalendarzu</span>` : ''}
      </div>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" id="w" style="flex:1">${icon('drop')} Podlej teraz</button>
        <button class="btn" id="mv">Przesuń o dzień</button>
      </div>
      <p class="muted small" style="margin:10px 0 0">${p.interval_days ? `Okres ustawiony ręcznie: co ${p.interval_days} dni.` :
        `Sugerowany okres: ${isWinter(today()) ? 'zimą' : 'latem'} co ${suggested(p)} dni${Number(p.factor || 1) !== 1 ? ' (dopasowany do Was)' : ''}.`}
        ${s && w ? ` Z bazy: lato ${s[0]}–${s[1]}, zima ${w[0]}–${w[1]} dni.` : ''}</p>
    </section>
    ${lrn ? `<section class="card tonal">
      <p style="margin:0 0 10px"><b>Zwykle podlewacie co ${lrn} dni</b> — obecnie co ${interval(p)}. Dopasować?</p>
      <div class="row"><button class="btn primary" id="fit">Dopasuj do ${lrn} dni</button><button class="btn" id="nope">Zostaw</button></div>
    </section>` : ''}
    <h3>Historia</h3>
    ${hist.length ? `<section class="card flush">${hist.slice(0, 12).map(h => `<div class="xrow"><span class="ic">${icon('drop')}</span>
      <span class="tt"><b>${esc(fmtDateLong(h.day))}</b><small class="muted">${h.user_id ? 'podlewa: ' + esc(who(h.user_id)) : ''}</small></span>
      <button class="btn small icon-only" data-del="${h.id}" aria-label="Usuń wpis z ${esc(fmtDate(h.day))}">${icon('close')}</button></div>`).join('')}</section>`
      : '<p class="muted">Jeszcze nie podlewano.</p>'}
    <div class="row"><a class="btn" href="#roslina-edytuj?id=${p.id}">${icon('edit')} Edytuj</a>
      ${qtyOf(p) > 1 ? `<button class="btn" id="split">Rozdziel na ${qtyOf(p)} osobne</button>` : ''}</div>`;
  loadPhotos();
  view.querySelector('#w').onclick = () => guard(async () => { await water(p); await db.refresh(); toast('Podlano'); });
  view.querySelector('#mv').onclick = () => guard(async () => {
    online();
    const next = addDays(p.next_due && p.next_due > today() ? p.next_due : today(), 1);
    await run(sb.from('plants').update({ next_due: next }).eq('id', p.id));
    syncCalendar(p, next); await db.refresh(); toast('Przesunięto na ' + fmtDate(next));
  });
  view.querySelector('#fit')?.addEventListener('click', () => guard(async () => {
    online();
    const ch = p.interval_days ? { interval_days: lrn } : { factor: Math.min(3, Math.max(0.3, Math.round(lrn / (suggested(p, today(), false) || lrn) * 100) / 100)) };
    await run(sb.from('plants').update(ch).eq('id', p.id));
    const upd = { ...p, ...ch };
    if (upd.last_watered) { const next = addDays(upd.last_watered, interval(upd, upd.last_watered)); await run(sb.from('plants').update({ next_due: next }).eq('id', p.id)); syncCalendar(upd, next); }
    await db.refresh(); toast('Dopasowano');
  }));
  view.querySelector('#split')?.addEventListener('click', () => confirm(`Rozdzielić „${p.name}” na ${qtyOf(p)} osobne rośliny? Każda dostanie własny termin; historia zostanie przy pierwszej.`) && guard(async () => {
    online();
    const n = qtyOf(p), base = p.name;
    await run(sb.from('plants').update({ qty: 1, name: `${base} 1` }).eq('id', p.id));
    syncCalendar({ ...p, qty: 1, name: `${base} 1` }, p.next_due);
    for (let i = 2; i <= n; i++) {
      const id = crypto.randomUUID();
      const row = { id, household_id: state.household.id, name: `${base} ${i}`, latin: p.latin, room: p.room, species: p.species, care: p.care,
        interval_days: p.interval_days, factor: p.factor, last_watered: p.last_watered, next_due: p.next_due, calendar: p.calendar, note: p.note, qty: 1 };
      await run(sb.from('plants').insert(row));
      if (p.last_watered) await run(sb.from('plant_waterings').insert({ household_id: state.household.id, plant_id: id, day: p.last_watered }));
      syncCalendar(row, p.next_due);
    }
    await db.refresh(); toast(`Rozdzielono na ${n}`); go('rosliny');
  }));
  view.querySelector('#nope')?.addEventListener('click', () => {
    try { const o = JSON.parse(localStorage.getItem('dom:plantnope') || '{}'); o[p.id] = lrn; localStorage.setItem('dom:plantnope', JSON.stringify(o)); } catch {}
    renderPlant(params);
  });
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = () => confirm('Usunąć ten wpis podlewania?') && guard(async () => {
    online();
    await run(sb.from('plant_waterings').delete().eq('id', b.dataset.del));
    state.waterings = state.waterings.filter(w => w.id !== b.dataset.del);
    await recompute(p); await db.refresh();
  }));
}

// ------------------------------------------------------------- dodawanie / edycja
const DEFAULT_ROOMS = ['Salon', 'Sypialnia', 'Kuchnia', 'Łazienka', 'Pokój dziecka', 'Biuro', 'Balkon'];

export function renderPlantForm(params) {
  const p = params.id ? state.plants.find(x => x.id === params.id) : null;
  let toxUnknown = p?.care?.toxic === null, care = p ? { ...p.care } : null, species = p?.species || null, photoFile = null, removePhoto = false;
  const allRooms = [...new Set([...rooms(), ...DEFAULT_ROOMS])];
  view.innerHTML = `
    <form class="card" id="pf" autocomplete="off">
      <h2>${p ? 'Edytuj roślinę' : 'Nowa roślina'}</h2>
      ${p ? '' : `<label class="searchbar plant-search">${icon('search')}<input id="q" placeholder="np. skrzydłokwiat" aria-label="Szukaj rośliny po nazwie"></label>
      <div id="sug"></div>`}
      <div id="carebox"></div>
      <label class="field">Nazwa<input name="name" value="${esc(p?.name || '')}" required placeholder="np. Monstera w salonie"></label>
      <label class="field">Nazwa łacińska<input name="latin" value="${esc(p?.latin || '')}"></label>
      <div class="field">Ile sztuk</div>
      <div class="row qty-row">
        <button type="button" class="btn icon-only" id="qm" aria-label="Mniej">${icon('minus')}</button>
        <input name="qty" inputmode="numeric" class="qty-in" value="${p ? qtyOf(p) : 1}" aria-label="Liczba sztuk">
        <button type="button" class="btn icon-only" id="qp" aria-label="Więcej">${icon('plus')}</button>
        <span class="muted small" id="qtyhint"></span>
      </div>
      ${p ? '' : `<div id="qtymode" hidden>${pills('mode', [['razem', 'Razem, jedna karta'], ['osobno', 'Osobne karty']], 'razem')}</div>`}
      <span class="field">Pokój</span>
      ${pills('room', allRooms.map(r => [r, esc(r)]), p?.room || '')}
      <label class="field">Inny pokój<input name="room2" placeholder="wpisz, jeśli nie ma na liście"></label>
      <div class="row">
        <label class="field" style="flex:1">Podlewaj co (dni)<input name="interval" inputmode="numeric" value="${p?.interval_days || ''}" placeholder="auto"></label>
        <label class="field" style="flex:1">Ostatnio podlana<input type="date" name="last" value="${esc(p?.last_watered || today())}"></label>
      </div>
      <p class="hint" id="ivhint"></p>
      <label class="check"><input type="checkbox" name="calendar" ${p ? (p.calendar ? 'checked' : '') : 'checked'}> Termin w Kalendarzu Google ${state.plantSettings?.calendar_id ? '' : '<span class="muted small">(najpierw wybierz kalendarz w ustawieniach roślin)</span>'}</label>
      <details ${p ? '' : 'open'} id="caredet"><summary>Wymagania (możesz poprawić)</summary>
        <label class="field">Światło<select name="light">${Object.entries(LIGHT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="field">Podlewanie<select name="water">${Object.entries(WATER).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="field">Wilgotność powietrza<select name="hum">${Object.entries(HUM).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="field">Temperatura<input name="temp" placeholder="np. 18–25 °C"></label>
        <div class="row">
          <label class="field" style="flex:1">Lato: co (dni)<input name="s" placeholder="np. 5-7"></label>
          <label class="field" style="flex:1">Zima: co (dni)<input name="w" placeholder="np. 10-14"></label>
        </div>
        <label class="check"><input type="checkbox" name="toxic" id="toxic"> Trująca dla kotów i psów</label>
      </details>
      <div class="row photo-row">
        <label class="btn">${icon('camera')} Zdjęcie<input type="file" accept="image/*" capture="environment" id="ph" hidden></label>
        <label class="btn">${icon('image')} Z galerii<input type="file" accept="image/*" id="ph2" hidden></label>
        ${p?.photo_path ? '<button type="button" class="btn" id="rmP">Usuń zdjęcie</button>' : ''}
      </div>
      <label class="field">Notatka<input name="note" value="${esc(p?.note || '')}"></label>
      <div class="row">
        <button class="btn primary big" style="flex:1">${p ? 'Zapisz' : 'Dodaj roślinę'}</button>
        ${p ? '<button type="button" class="btn danger" id="del">Usuń</button>' : ''}
      </div>
    </form>`;
  const f = view.querySelector('#pf');
  bindPills(f, n => { if (n === 'room') f.room2.value = ''; qtyUi(); });
  const qtyVal = () => Math.min(50, Math.max(1, parseInt(f.qty.value, 10) || 1));
  const mode = () => f.querySelector('.pills[data-name="mode"] .pill.on')?.dataset.v || 'razem';
  const qtyUi = () => {
    const n = qtyVal(), box = view.querySelector('#qtymode');
    if (box) box.hidden = n < 2;
    view.querySelector('#qtyhint').textContent = n < 2 ? '' : (p || mode() === 'razem') ? `${n} szt. na jednej karcie — jeden termin i jedno podlewanie dla wszystkich`
      : `${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'powstaną' : 'powstanie'} ${n} ${plural(n)} z numerami (np. „${f.name.value.trim() || 'Roślina'} 1”), każda z własnym terminem`;
  };
  view.querySelector('#qm').onclick = () => { f.qty.value = Math.max(1, qtyVal() - 1); qtyUi(); };
  view.querySelector('#qp').onclick = () => { f.qty.value = Math.min(50, qtyVal() + 1); qtyUi(); };
  f.qty.oninput = qtyUi; f.name.addEventListener('input', qtyUi); qtyUi();
  const rangeStr = r => r ? (r[0] === r[1] ? String(r[0]) : `${r[0]}-${r[1]}`) : '';
  const parseRange = v => { const m = String(v || '').match(/(\d+)\s*(?:[-–]\s*(\d+))?/); if (!m) return null; const a = +m[1], b = +(m[2] || m[1]); return [Math.min(a, b), Math.max(a, b)]; };
  const fillCare = () => {
    if (!care) return;
    f.light.value = care.light || 'bright'; f.water.value = care.water || 'moist'; f.hum.value = care.hum || 'mid';
    f.temp.value = care.temp || ''; f.s.value = rangeStr(care.summer); f.w.value = rangeStr(care.winter); f.toxic.checked = !!care.toxic; toxUnknown = care.toxic === null;
    view.querySelector('#carebox').innerHTML = `<div class="chips-info">
      <span class="t-sun">${icon('sun', 'ic-svg ic-inline')} ${esc(LIGHT[care.light] || '')}</span>
      <span class="t-water">${icon('drop', 'ic-svg ic-inline')} ${esc(WATER[care.water] || '')}</span>
      ${care.toxic ? `<span class="t-tox">${icon('paw', 'ic-svg ic-inline')} trująca</span>` : ''}</div>`;
    hint();
  };
  const currentCare = () => ({ ...(care || {}), light: f.light.value, water: f.water.value, hum: f.hum.value, temp: f.temp.value.trim() || null,
    summer: parseRange(f.s.value), winter: parseRange(f.w.value) || parseRange(f.s.value), toxic: f.toxic.checked ? true : toxUnknown ? null : false, source: care?.source || 'manual' });
  const hint = () => {
    const c = currentCare();
    const tmp = { care: c, factor: p?.factor || 1 };
    const sg = suggested(tmp);
    view.querySelector('#ivhint').textContent = f.interval.value ? 'Okres ustawiony ręcznie — sezon i dopasowanie nie będą go zmieniać.'
      : sg ? `Sugerowany okres: ${isWinter(today()) ? 'zimą' : 'latem'} co ${sg} dni; zmienia się sam z sezonem.` : 'Uzupełnij zakresy dni dla lata i zimy albo wpisz okres ręcznie.';
  };
  f.toxic.addEventListener('change', () => { toxUnknown = false; });
  f.interval.oninput = hint; f.s.oninput = hint; f.w.oninput = hint;
  if (p) fillCare(); else hint();

  // podpowiedzi z bazy Dom
  const q = view.querySelector('#q'), sug = view.querySelector('#sug');
  const pick = sp => { species = sp.k; care = careFromSpecies(sp); f.name.value = sp.n.replace(/\s*\(.*\)$/, ''); f.latin.value = sp.l; q.value = sp.n; sug.innerHTML = ''; fillCare(); };
  const showSug = () => {
    const list = searchSpecies(q.value);
    sug.innerHTML = q.value.trim().length < 2 ? '' : `${list.length ? '<section class="card flush">' : ''}${list.map(sp => `<button type="button" class="xrow sug" data-k="${sp.k}">
        <span class="ic">${icon('leaf')}</span><span class="tt"><b>${esc(sp.n)}</b><small class="muted"><i>${esc(sp.l)}</i></small></span><span class="badge">BAZA DOM</span></button>`).join('')}${list.length ? '</section>' : ''}${list.length ? '' : '<p class="muted small">Nie ma w bazie Dom — wpisz nazwę poniżej i ustaw wymagania ręcznie.</p>'}`;
    sug.querySelectorAll('[data-k]').forEach(b => b.onclick = () => pick(speciesByKey(b.dataset.k)));
  };
  if (q) { q.oninput = showSug; q.focus(); }

  // zdjęcie
  const onPhoto = file => { photoFile = file; removePhoto = true; toast('Zdjęcie dodane — zapisz roślinę'); };
  view.querySelector('#ph').onchange = e => e.target.files[0] && onPhoto(e.target.files[0]);
  view.querySelector('#ph2').onchange = e => e.target.files[0] && onPhoto(e.target.files[0]);
  view.querySelector('#rmP')?.addEventListener('click', () => { photoFile = null; removePhoto = true; toast('Zdjęcie zostanie usunięte po zapisaniu'); });

  view.querySelector('#del')?.addEventListener('click', () => confirm(`Usunąć roślinę „${p.name}” i jej historię?`) && guard(async () => {
    online();
    if (p.cal_event_id) await syncCalendar(p, null);
    if (p.photo_path && !state.plants.some(x => x.id !== p.id && x.photo_path === p.photo_path)) await sb.storage.from('receipts').remove([p.photo_path]);
    await run(sb.from('plants').delete().eq('id', p.id));
    await db.refresh(); go('rosliny');
  }));

  f.onsubmit = e => {
    e.preventDefault();
    guard(async () => {
      online();
      const roomVal = f.room2.value.trim() || f.querySelector('.pills[data-name="room"] .pill.on')?.dataset.v || null;
      const iv = parseInt(f.interval.value, 10);
      const id = p?.id || crypto.randomUUID();
      let photo_path = p?.photo_path || null;
      if (removePhoto && photo_path && !photoFile) { await sb.storage.from('receipts').remove([photo_path]); photo_path = null; }
      if (photoFile) {
        const blob = await db.compressImage(photoFile, 1200, 0.75);
        const path = `${state.household.id}/rosliny/${id}-${Date.now()}.jpg`;
        const { error } = await sb.storage.from('receipts').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw new Error('Nie udało się wysłać zdjęcia: ' + error.message);
        if (p?.photo_path) sb.storage.from('receipts').remove([p.photo_path]);
        photo_path = path;
      }
      const row = { name: f.name.value.trim(), latin: f.latin.value.trim() || null, room: roomVal, species, care: currentCare(),
        interval_days: iv > 0 ? Math.min(120, iv) : null, calendar: f.calendar.checked, photo_path, note: f.note.value.trim() || null };
      const n = qtyVal(), many = !p && n > 1 && mode() === 'osobno';
      if (p ? qtyOf(p) !== n : n > 1 && !many) row.qty = n;
      const last = f.last.value || null;
      const tmp = { ...p, ...row };
      row.last_watered = last;
      row.next_due = last ? addDays(last, interval(tmp, last)) : today();
      if (many) {
        for (let i = 1; i <= n; i++) {
          const pid = i === 1 ? id : crypto.randomUUID();
          const r = { ...row, id: pid, name: `${row.name} ${i}`, household_id: state.household.id };
          await run(sb.from('plants').insert(r));
          if (last) await run(sb.from('plant_waterings').insert({ household_id: state.household.id, plant_id: pid, day: last }));
          if (r.calendar) await syncCalendar({ ...r, cal_event_id: null }, r.next_due);
        }
        await db.refresh(); toast(`Dodano ${n} ${plural(n)}`); go('rosliny'); return;
      }
      if (p) await run(sb.from('plants').update(row).eq('id', p.id));
      else {
        await run(sb.from('plants').insert({ ...row, id, household_id: state.household.id }));
        if (last) await run(sb.from('plant_waterings').insert({ household_id: state.household.id, plant_id: id, day: last }));
      }
      const saved = { ...tmp, ...row, id, cal_event_id: p?.cal_event_id || null };
      if (row.calendar) await syncCalendar(saved, row.next_due);
      else if (p?.cal_event_id) await syncCalendar({ ...saved, calendar: true }, null);
      await db.refresh();
      toast('Zapisano'); go('roslina?id=' + id);
    });
  };
}

// ------------------------------------------------------------- ustawienia (kalendarz)
export function renderPlantSettings() {
  const cur = state.plantSettings?.calendar_id || '';
  let cals = [];
  const draw = () => {
    view.innerHTML = `
      <section class="card">
        <h2>Kalendarz Google</h2>
        <p class="muted">Terminy podlewania trafiają jako wydarzenia całodniowe „Podlej: …” do wybranego kalendarza. Po podlaniu termin sam się przesuwa.
        Działa przez ten sam skrypt Apps Script co Grafik (adres i klucz z ustawień grafiku).</p>
        ${G.settings?.api_url ? '' : '<p class="card warn">Najpierw skonfiguruj skrypt w ustawieniach Grafiku.</p>'}
        <form id="cf">
          <label class="field">ID kalendarza<input name="cal" value="${esc(cur)}" placeholder="puste = bez kalendarza" autocomplete="off"></label>
          ${sugRow('calSug', cals.map(c => ({ value: c.id, label: esc(c.name) })))}
          <div class="row"><button type="button" class="btn" id="load">Pobierz kalendarze</button><button class="btn primary">Zapisz</button></div>
        </form>
        <p class="hint">Jeśli zapis do kalendarza zgłasza „zaktualizuj skrypt”, wklej nowy <code>apps-script/Code.gs</code> do projektu Apps Script i wdróż nową wersję (adres się nie zmieni).</p>
      </section>`;
    bindSugRow(view, view.querySelector('#cf [name=cal]'), 'calSug', cals.map(c => ({ value: c.id, label: esc(c.name) })));
    view.querySelector('#load').onclick = () => guard(async () => { await grEnsure(); cals = (await api('calendars')).calendars; draw(); toast(`${cals.length} kalendarzy — wybierz pod polem`); });
    view.querySelector('#cf').onsubmit = e => {
      e.preventDefault();
      guard(async () => {
        online();
        const v = e.target.cal.value.trim() || null;
        // zmiana kalendarza: usuń terminy ze starego
        if (cur && cur !== v) {
          await grEnsure();
          for (const pl of state.plants.filter(x => x.cal_event_id)) {
            try { await api('event', { calendarId: cur, eventId: pl.cal_event_id, date: null }); } catch {}
            await run(sb.from('plants').update({ cal_event_id: null }).eq('id', pl.id));
          }
        }
        await run(sb.from('plant_settings').upsert({ household_id: state.household.id, calendar_id: v, updated_at: new Date().toISOString() }));
        await db.refresh();
        if (v) for (const pl of state.plants.filter(x => x.calendar && x.next_due)) await syncCalendar(pl, pl.next_due);
        await db.refresh();
        toast('Zapisano'); back('rosliny');
      });
    };
  };
  grEnsure()?.then?.(() => { if (location.hash.startsWith('#rosliny-ustawienia')) draw(); });
  draw();
}
