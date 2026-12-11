// Kody kreskowe kart i paragonów kaucyjnych: formaty, odgadywanie formatu, rysowanie.
// Skaner (BarcodeDetector) na części telefonów zwraca kod z prefiksem AIM, np. „]C1…” dla GS1-128.
// Ten prefiks nie jest częścią danych — trzeba go zdjąć, a „]C1” oznacza GS1-128 (Code 128 z FNC1),
// który trzeba narysować z FNC1, inaczej kasa odczyta inne dane i odrzuci paragon.
export const FORMATS = [['EAN13', 'EAN-13'], ['EAN8', 'EAN-8'], ['CODE128', 'Code 128'], ['GS1', 'GS1-128 (paragony kaucyjne)'],
  ['UPC', 'UPC-A'], ['CODE39', 'Code 39'], ['ITF', 'ITF'], ['QR', 'Kod QR']];
const AIM = { C1: 'GS1', C0: 'CODE128', C2: 'CODE128', C4: 'CODE128', E0: 'EAN13', E4: 'EAN8', A0: 'CODE39', I0: 'ITF', I1: 'ITF', Q1: 'QR', Q3: 'QR' };
export const guessFormat = n => /^\]C1/.test(n) ? 'GS1' : /^\d{13}$/.test(n) ? 'EAN13' : /^\d{8}$/.test(n) ? 'EAN8' : /^\d{12}$/.test(n) ? 'UPC' : 'CODE128';
// { number, format } bez prefiksu AIM; „]C1” wygrywa z zapisanym formatem (stare wpisy mają CODE128)
export function normalizeCode(number, format) {
  let n = String(number || '').trim(), f = format || null;
  const m = n.match(/^\]([A-Za-z]\d)/);
  if (m) { n = n.slice(3); if (AIM[m[1]] === 'GS1' || !f) f = AIM[m[1]] || f; }
  return { number: n, format: f || guessFormat(n) };
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function drawCode(el, c) {
  const { number, format } = normalizeCode(c.number, c.format);
  if (format === 'QR') {
    const qr = qrcode(0, 'M'); qr.addData(number); qr.make();
    el.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    return;
  }
  el.innerHTML = '<svg></svg>';
  try {
    JsBarcode(el.querySelector('svg'), number, { format: format === 'GS1' ? 'CODE128' : format, ean128: format === 'GS1',
      displayValue: false, margin: 10, height: 110, width: 2.6, background: '#fff' });
  } catch {
    el.innerHTML = `<p class="neg">Numer nie pasuje do formatu ${esc(format)}. Zmień format w edycji.</p>`;
  }
}
