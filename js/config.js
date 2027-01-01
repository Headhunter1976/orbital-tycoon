// Jedyne źródło prawdy dla liczb gry. Żaden inny moduł nie definiuje
// kosztów, mnożników ani limitów czasu.

// --- Pętla gry ---
export const TICK_INTERVAL_MS = 250;
// Limit czasu rozliczanego w jednym ticku. Musi przekraczać 60 s, bo tyle
// wynosi odstęp między timerami, gdy przeglądarka dławi kartę w tle.
export const MAX_TICK_SECONDS = 120;

// --- Zapis ---
export const SAVE_VERSION = 1;
export const SAVE_KEY = 'orbital-tycoon.save';
export const SAVE_BACKUP_KEY = 'orbital-tycoon.save.backup';
// Blokada wyznaczająca jedyną kartę, która gra i zapisuje.
export const WRITER_LOCK_NAME = 'orbital-tycoon.writer';
export const AUTOSAVE_INTERVAL_MS = 10_000;

// --- Ekonomia ---
// Musi wystarczyć na najtańszy budynek, inaczej nowa gra nie ma ruchu.
export const STARTING_CREDITS = 15;
// Górne limity trzymają obliczenia w zakresie dokładnych liczb całkowitych
// (Number.MAX_SAFE_INTEGER, ok. 9e15).
export const MAX_CREDITS = 1e15;
export const MAX_RESOURCE_AMOUNT = 1e12;
// Koszt ostatniej dozwolonej sztuki każdego budynku musi mieścić się w MAX_CREDITS.
export const MAX_BUILDING_COUNT = 190;

// basePrice: kredyty za jednostkę
export const RESOURCES = {
  ore: { name: 'Ruda', basePrice: 1 },
  fuel: { name: 'Paliwo', basePrice: 6 },
  electronics: { name: 'Elektronika', basePrice: 40 },
};

// baseCost: koszt pierwszej sztuki w kredytach
// costGrowth: mnożnik kosztu każdej kolejnej sztuki
// ratePerSecond: produkcja jednej sztuki na sekundę
export const BUILDINGS = {
  drill: {
    name: 'Wiertnica asteroid',
    produces: 'ore',
    ratePerSecond: 0.5,
    baseCost: 15,
    costGrowth: 1.15,
  },
  refinery: {
    name: 'Rafineria paliwa',
    produces: 'fuel',
    ratePerSecond: 0.5,
    baseCost: 180,
    costGrowth: 1.15,
  },
  factory: {
    name: 'Fabryka elektroniki',
    produces: 'electronics',
    ratePerSecond: 0.5,
    baseCost: 2400,
    costGrowth: 1.15,
  },
};

// --- Interfejs ---
export const LOCALE = 'pl-PL';
export const LOG_MAX_ENTRIES = 30;
// Progi formatu liczb: pełny zapis -> skrót (mln, mld) -> notacja wykładnicza
export const COMPACT_NUMBER_FROM = 1e6;
export const SCIENTIFIC_NUMBER_FROM = 1e15;
