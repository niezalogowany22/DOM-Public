// Klawiatura kwoty na ekranie (zamiast systemowej): kwota najpierw, duże cyfry, przecinek
const MAX_INT = 7, MAX_DEC = 2;

// Jeden klawisz → nowy tekst kwoty. key: '0'–'9', ',' (lub '.'), 'back'
export function applyKey(text, key, { maxDec = MAX_DEC, maxInt = MAX_INT } = {}) {
  const t = String(text || '');
  if (key === 'back') return t.slice(0, -1);
  if (key === '.' ) key = ',';
  if (key === ',') {
    if (t.includes(',')) return t;
    return (t || '0') + ',';
  }
  if (!/^[0-9]$/.test(key)) return t;
  const [int, dec] = t.split(',');
  if (dec !== undefined) return dec.length >= maxDec ? t : t + key;
  if (int === '0') return key;
  if (int.length >= maxInt) return t;
  return t + key;
}

// Tekst kwoty → „46,80 zł” do przycisku (spacje niełamliwe)
export function fmtAmountText(text) {
  if (!text) return '';
  const [int, dec = ''] = String(text).split(',');
  const i = (int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${i},${(dec + '00').slice(0, 2)} zł`;
}

export const keypadHTML = () => `<div class="kp" role="group" aria-label="Klawiatura kwoty">${
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'].map(k => k === 'back'
    ? '<button type="button" data-k="back" aria-label="Usuń cyfrę">⌫</button>'
    : `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>`;

// Dotyk i klawiatura sprzętowa (gdy fokus nie jest w polu tekstowym). Zwraca funkcję odpinającą.
export function bindKeypad(root, get, set, opts) {
  const press = k => set(applyKey(get(), k, opts));
  root.querySelector('.kp')?.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  const onKey = e => {
    const a = document.activeElement;
    if (a && (a.matches('input:not([type=hidden]), textarea, select') || a.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key === 'Backspace' ? 'back' : e.key;
    if (k === 'back' || k === ',' || k === '.' || /^[0-9]$/.test(k)) { e.preventDefault(); press(k); }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
