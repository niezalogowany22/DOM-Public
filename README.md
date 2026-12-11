# Dom — wspólna aplikacja domowa

Jedna aplikacja na telefon (PWA, Android) dla dwóch osób prowadzących wspólny dom: wydatki z rozliczaniem jak w Tricount, budżet wspólnego konta, lista zakupów, karty lojalnościowe, paragony kaucyjne, przepisy i menu, rośliny z przypomnieniami o podlewaniu, wyjazdy ze znajomymi, grafik pracy i liczniki mediów.

Działa za darmo na **Supabase** (baza, logowanie, zdjęcia) i **Vercel** (hosting, powiadomienia). Interfejs po polsku, jasny i ciemny motyw, duże czytelne kwoty i szybki wpis z ekranu startowego.

![Przegląd ekranów](docs/przeglad.png)

> Dane na zrzutach są przykładowe. Zrzuty pokazują jeszcze poprzedni wygląd — zmiany opisuje [`CHANGELOG.md`](CHANGELOG.md).

## Funkcje

- **Start**: lista spraw na dziś (zmiany w grafiku, opłaty do zapłacenia, rośliny do podlania, odczyty liczników), ile zostało w budżecie, saldo i przypięty szybki wpis: dopisanie do listy zakupów albo nowy wydatek
- **Wydatki**: kwota najpierw na klawiaturze ekranowej, konto wspólne lub prywatne, kategorie, podział po równo / częściami / kwotami, zdjęcie paragonu, rozliczenie minimalną liczbą przelewów, wyszukiwarka, działanie bez internetu
- **Budżet**: limit miesięczny konta wspólnego, saldo konta, prognoza do końca miesiąca, opłaty cykliczne z przypomnieniami, raport miesiąca
- **Import z banku**: wyciąg CSV z Millennium. Plik jest czytany tylko w telefonie, do bazy trafiają wybrane transakcje, bez numerów kont
- **Zakupy**: wspólna lista na żywo, tryb „w sklepie” (odhaczone zjeżdżają do koszyka, z „Cofnij”), jednostki, osobne listy (np. IKEA, Internet), spiżarnia z terminami ważności
- **Karty lojalnościowe**: kod kreskowy / QR, skan aparatem albo ze zrzutu ekranu
- **Paragony kaucyjne**: bony z automatu za butelki z kodem do pokazania przy kasie (także GS1-128), suma do odebrania, historia, przypomnienie o terminie ważności
- **Rośliny**: wbudowana polska baza ok. 175 roślin doniczkowych, ziół i balkonowych (światło, woda, wilgotność, temperatura, toksyczność wg ASPCA), kilka sztuk na jednej karcie albo osobno; sugerowany okres podlewania zmienia się z sezonem i dopasowuje do Waszych podlewań; poranne przypomnienie i termin w Kalendarzu Google
- **Kuchnia**: przepisy (także import z adresu strony), menu tygodnia, składniki na listę zakupów
- **Wyjazdy**: wspólne koszty z gośćmi bez konta, link tylko do odczytu dla znajomych
- **Grafik**: osobny grafik każdej osoby, automatyczna synchronizacja z Kalendarzem Google, podgląd grafiku drugiej osoby
- **Liczniki**: odczyty prądu, wody i CO krok po kroku, przypomnienie o odczytach na Starcie, taryfy, koszty i rozliczenia, eksport do Excela
- **Gwarancje**, **powiadomienia push**, **kopia zapasowa** (JSON)

## Uruchomienie własnej kopii

### 1. Supabase (baza)

1. Załóż darmowy projekt na [supabase.com](https://supabase.com).
2. **SQL Editor → New query**: wklej i uruchom **po kolei** każdy plik:
   1. `schema-liczniki.sql` (gospodarstwo domowe, członkowie, liczniki)
   2. `schema-dom.sql` (wydatki, wyjazdy, zdjęcia paragonów)
   3. `schema-zakupy.sql`
   4. `schema-kuchnia.sql`
   5. `schema-budzet.sql`
   6. `schema-dodatki.sql`
   7. `schema-import.sql`
   8. `schema-powiadomienia.sql`
   9. `schema-grafik.sql`
   10. `schema-kaucja.sql`
   11. `schema-rosliny.sql`
   12. `schema-etap22.sql` (opcjonalnie: inicjał osoby, która odhaczyła produkt na liście)
3. **Project Settings → API Keys**: skopiuj adres projektu i klucz **publishable** (anon).

### 2. Kod i hosting

1. Zrób **fork** tego repozytorium (albo pobierz ZIP i wrzuć do własnego repo).
2. W `config.js` wpisz adres i klucz publishable z Supabase.
3. [vercel.com](https://vercel.com) → **Add New → Project** → wybierz repozytorium.
   W **Environment Variables** dodaj `SUPABASE_URL` i `SUPABASE_ANON_KEY` (te same, co w `config.js`). Potrzebuje ich import przepisów, żeby wpuszczać tylko zalogowanych → **Deploy**.
4. **Zalecane:** w `vercel.json`, w nagłówku `Content-Security-Policy`, zamień `*.supabase.co` na adres swojego projektu (np. `abcd1234.supabase.co`). Wtedy aplikacja może wysyłać dane wyłącznie do Twojej bazy.
5. Na telefonie otwórz adres aplikacji w Chrome → menu → **Zainstaluj aplikację**.

### 3. Konta

1. Obie osoby zakładają konto w aplikacji (e-mail i hasło).
2. Pierwsza osoba tworzy dom, druga dołącza **kodem zaproszenia** (Ustawienia → Dom).
3. **Ważne:** potem wyłącz rejestrację: Supabase → Authentication → Sign In / Providers → *Allow new users to sign up* → **off**.

### 4. Powiadomienia (opcjonalnie)

1. Wygeneruj klucze: `npx web-push generate-vapid-keys`.
2. Klucz **publiczny** wpisz do `config.js` (`VAPID_PUBLIC_KEY`).
3. Vercel → Settings → **Environment Variables**:
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (np. `mailto:ty@example.com`)
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_KEY` (Supabase → API Keys → *secret*)
   - `WEBHOOK_SECRET` i `CRON_SECRET` (długie losowe ciągi, min. 20 znaków; **bez nich powiadomienia nie ruszą**)

   Potem **Redeploy**.
4. Skopiuj `push-trigger.example.sql` **poza repozytorium**, wpisz adres aplikacji i `WEBHOOK_SECRET`, uruchom w Supabase.

Codzienne przypomnienia (opłaty, gwarancje, spiżarnia, liczniki) wysyła cron Vercela (`vercel.json`).

### 5. Grafik → Kalendarz Google (opcjonalnie)

Bez tego kroku grafik i rośliny działają normalnie, tylko w aplikacji. Żeby zmiany w grafiku same trafiały do Kalendarza Google, a terminy podlewania pojawiały się w kalendarzu (Rośliny → Kalendarz Google):

1. [script.google.com](https://script.google.com) → **Nowy projekt** → wklej `apps-script/Code.gs`.
2. Ustawienia projektu → zaznacz „Pokaż plik manifestu” → wklej treść `apps-script/appsscript.json`.
3. Ustawienia projektu → **Właściwości skryptu** → dodaj `API_KEY` = długi losowy ciąg (30+ znaków).
4. **Wdróż → Nowe wdrożenie → Aplikacja internetowa**: *Wykonaj jako*: Ja, *Kto ma dostęp*: Każdy → autoryzuj → skopiuj adres `/exec`.
5. W Dom: Grafik → ustawienia → wklej adres i klucz → **Testuj połączenie** → **Pobierz kalendarze** → wybierz ID kalendarza dla każdej osoby.
6. Kalendarz drugiej osoby musi być udostępniony osobie, która wdrożyła skrypt, z prawem **„Wprowadzanie zmian w wydarzeniach”**.

Skrypt nie ma w kodzie żadnych ID kalendarzy, bo dostaje je z aplikacji. Zmienia tylko wydarzenia, które sam utworzył, albo te, których tytuł pasuje do kategorii grafiku. Inne wydarzenia w kalendarzu zostają nietknięte. Po zmianie `Code.gs`: Wdróż → Zarządzaj wdrożeniami → edytuj → Wersja: **Nowa** (adres zostaje ten sam).

## Zmiany

Historia zmian: [`CHANGELOG.md`](CHANGELOG.md). Aktualizując istniejącą kopię, wgraj wszystkie pliki i uruchom SQL wymieniony przy danej wersji.

## Bezpieczeństwo

**Co chroni dane**
- **RLS w bazie**: każdy widzi wyłącznie dane swojego domu. Klucz publishable w `config.js` jest publiczny z założenia i bez zalogowania nic nie odczyta.
- **Nagłówki (`vercel.json`)**: Content-Security-Policy pozwala uruchamiać tylko skrypty z aplikacji i wysyłać dane tylko do Supabase (oraz Apps Script dla grafiku). Wstrzyknięty skrypt nie wyśle danych na obcy serwer. Do tego: brak osadzania w ramkach (`frame-ancestors 'none'`), `Referrer-Policy: no-referrer`, HSTS, `nosniff`, aparat tylko dla aplikacji.
- **Brak zasobów z zewnątrz**: biblioteki i font są w repozytorium (bez CDN). Zdjęcia importowanych przepisów kopiują się do Twojego Supabase, więc cudze strony nie widzą, kiedy otwierasz przepis.
- **Funkcje serwera**: `api/przepis` przyjmuje tylko zalogowanych (token sesji) i nie łączy się z adresami prywatnymi ani lokalnymi, także po przekierowaniu. `api/push` bez ustawionych sekretów odrzuca każde wywołanie.
- **Telefon**: wylogowanie usuwa kopię offline, kolejki i zdjęcia czekające na wysłanie oraz wyłącza powiadomienia na tym urządzeniu. Link do podglądu wyjazdu trzyma token po `#`, więc nie trafia do logów serwera.
- **Zdjęcia paragonów**: prywatny bucket, dostęp tylko dla członków domu przez linki ważne godzinę.
- **Wyciąg z banku** nie opuszcza telefonu.

**Sekrety** (`secret` / `service_role`, prywatny klucz VAPID, `WEBHOOK_SECRET`, `CRON_SECRET`, `API_KEY` skryptu) trzymaj **tylko** w zmiennych Vercela albo właściwościach Apps Script. Nigdy w plikach repozytorium.

**Lista kontrolna Supabase**
- Authentication → *Allow new users to sign up* → **off** (po założeniu kont).
- Authentication → Passwords: minimum 10–12 znaków; *leaked password protection*, jeśli dostępna.
- Database → Settings: **Enforce SSL**.
- Sprawdzenie RLS (pusty wynik = dobrze):
  ```sql
  select tablename from pg_tables where schemaname = 'public' and not rowsecurity;
  ```

Znalazłeś problem z bezpieczeństwem? Zgłoś go prywatnie (GitHub → *Security → Report a vulnerability*), nie w publicznym Issue.

## Technologia

Czysty JavaScript (moduły ES), bez frameworka i bez kroku budowania. Wszystkie pliki leżą w jednym folderze. Supabase (Postgres, Auth, Realtime, Storage), funkcje Vercela (`api/`), Service Worker z kolejką offline. System wyglądu opisuje [`DESIGN.md`](DESIGN.md), a tokeny są w `tokens.css`.

Biblioteki zewnętrzne: [`THIRD-PARTY.md`](THIRD-PARTY.md). Licencja: [MIT](LICENSE).
