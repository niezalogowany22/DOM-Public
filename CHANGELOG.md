# Zmiany

## 2026-12-11 — nowy wygląd, szybki wpis, poprawki kodów kaucyjnych (`dom-v32`)

**Aktualizacja istniejącej kopii**
- Wgraj wszystkie pliki (doszły `keypad.js`, `kody.js`, `schema-etap22.sql`; zmieniła się czcionka — podmień oba `roboto-flex-*.woff2`).
- SQL: opcjonalnie `schema-etap22.sql`. Vercel: bez zmian.
- Service worker podbity do `dom-v32`, telefony pobiorą nową wersję same po ponownym otwarciu aplikacji.

### Start i nawigacja
- Dolny pasek: Start, Wydatki, Zakupy, **Grafik**, Ustawienia. Kuchnia i pozostałe moduły są w rzędzie skrótów na Starcie.
- Start: lista „na dziś” (zmiany z grafiku, opłaty z przyciskiem „Opłać”, rośliny z „Podlane”, kończące się produkty i gwarancje, trwający wyjazd, menu, czas na odczyty liczników, brakująca kwota rachunku za prąd), kwota „zostało” z budżetu, saldo z „Rozlicz”.
- Przypięty na dole blok szybkiego wpisu: podpowiedzi, „Dopisz do listy…” (np. „mleko 2 l”) i „Wydatek”. Dopisanie i podlanie można cofnąć.
- Powiadomienia w aplikacji jako pasek z „Cofnij”.

### Wydatki
- Nowy wydatek: najpierw kwota na klawiaturze ekranowej, potem „Gdzie” i kategoria; reszta pól w „Więcej szczegółów”.
- Zakładki Miesiąc / Stałe opłaty / Raport. Miesiąc: ile zostało, prognoza opisana słowami, „Na co” z filtrem kategorii, konto wspólne (wpłata, import z banku, budżet i limit), saldo, wydatki po dniach.
- Rozwijane listy podpowiedzi zastąpione rzędem przycisków pod polem — nic nie zasłania formularza.
- Kwoty nie łamią się przed „zł”.

### Zakupy, karty, kaucja
- Lista w trybie „w sklepie”: jedno pole „Dopisz”, cały rząd odhacza, odhaczone zjeżdżają do „W koszyku”, „Cofnij”, „Edytuj listę”. Odhaczenia drugiej osoby widać na żywo, nic nie przeskakuje pod palcem; opcjonalnie inicjał osoby, która odhaczyła (`schema-etap22.sql`).
- **Poprawka**: kody GS1-128 z paragonów kaucyjnych (skaner telefonu zwraca je z prefiksem `]C1`) były rysowane razem z prefiksem i kasa ich nie przyjmowała. Teraz prefiks jest zdejmowany, a kod rysowany jako GS1-128 z FNC1. Zapisane wcześniej paragony poprawiają się same przy wyświetleniu. Nowy format „GS1-128” do wyboru ręcznie.

### Grafik
- Zmiany zapisują się od razu i same wysyłają do Kalendarza Google po kilku sekundach (bez przycisku „Zapisz”), „Cofnij” po każdej zmianie, przyciski zmian na dole, bilans w jednym rzędzie.

### Rośliny
- „Dziś do podlania” z „Podlane” i „Cofnij”, „Za 2 dni”, wszystkie po pokojach; ostrzeżenia na górze karty rośliny.

### Liczniki
- Przegląd zaczyna się od kwoty; „Dodaj odczyt” prowadzi po kolei przez liczniki z klawiaturą i zużyciem na żywo, ostrzega przy dziwnej wartości.
- Koszty na jednym ekranie, „Dodaj kwotę” jako przycisk; widoczne wejście do stawek; naprawiony dymek wykresu.

### Pozostałe ekrany i dostępność
- Kaucja, Gwarancje, Wyjazd, Kuchnia, Ustawienia, Karty, Spiżarnia: mniej kart, nagłówki sekcji, kategorie jako lista.
- Czcionka Roboto Flex z osią szerokości (wąskie cyfry w kwotach).
- Etykiety pól, cele dotyku min. 44 px, kontrast, widoczny fokus, poprawki na wąskich ekranach.

## 2026-11-24 — pierwsza publiczna wersja (`dom-v23`)
