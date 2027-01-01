# CLAUDE.md — Zasady pracy (Programista)

## O projekcie
Przeglądarkowa gra 2D idle/tycoon w stylu terminala/pulpitu sterowniczego.
Priorytet: retencja długoterminowa (30+ dni), czysta ekonomia bez PvP, dynamiczny rynek i postęp offline.

## Stack technologiczny
- **Czysty HTML5, CSS3 i Vanilla JavaScript (ES Modules)** — zero zewnętrznych frameworków (React, Three.js itp.) i zero bibliotek z npm bez wyraźnej zgody właściciela projektu.
- Docelowy hosting: statyczna strona (np. GitHub Pages). Gra musi działać bezpośrednio w przeglądarce bez kroku budowania (no build step).
- Zapis stanu: `localStorage` z wersjonowaniem schematu zapisu (pole `saveVersion`) i obsługą migracji.

## Struktura katalogów
- `/index.html` — główny szkielet UI (pulpit sterowniczy).
- `/css/style.css` — stylizacja (ciemny motyw terminalowy, responsywność pod telefon i desktop).
- `/js/config.js` — **jedyne źródło prawdy** dla liczb: surowce, budynki, koszty bazowe, mnożniki, parametry rynku i prestiżu.
- `/js/engine.js` — pętla gry (`tick`), obliczanie produkcji i postępu offline.
- `/js/market.js` — algorytm dynamicznych cen surowców (zmiany w czasie, historia cen).
- `/js/storage.js` — zapis, odczyt, walidacja i reset stanu w `localStorage` (w tym zabezpieczenie przed uszkodzonym JSON-em).
- `/js/ui.js` — wyłącznie renderowanie DOM i obsługa zdarzeń użytkownika (zero logiki ekonomicznej w plikach UI).

## Zasady implementacji
1. **Separacja logiki od UI:** Wszystkie formuły matematyczne muszą znajdować się w `/js/config.js`, `/js/engine.js` lub `/js/market.js`.
2. **Brak „magic numbers”:** Nie wpisuj kosztów, mnożników ani limitów czasu na sztywno w funkcjach. Definiuj je jako stałe w `config.js`.
3. **Bezpieczeństwo obliczeń:**
   - Zawsze sprawdzaj, czy wartości nie są `NaN`, `Infinity` ani ujemne przed aktualizacją stanu.
   - Postęp offline musi mieć twardy limit maksymalnego czasu (np. `MAX_OFFLINE_SECONDS`) i ignorować ujemną różnicę czasu (ochrona przed cofnięciem zegara systemowego).
4. **Małe, atomic commity / PR-y:** Implementuj tylko jedno zadanie naraz (np. osobny PR dla rynku, osobny dla zapisu offline). Nigdy nie przepisuj działających modułów bez wyraźnej prośby.
5. **Nie nadpisuj zasad audytora:** Nie modyfikuj pliku `AGENTS.md`.
