import {
  MAX_BUILDING_COUNT,
  MAX_CREDITS,
  MAX_RESOURCE_AMOUNT,
  SAVE_BACKUP_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  STARTING_CREDITS,
  WRITER_LOCK_NAME,
} from './config.js';
import { createInitialState, isValidAmount } from './engine.js';
import { isStuck } from './market.js';

// Klucz N zawiera funkcję przekształcającą zapis z wersji N do N + 1.
// Przy zmianie schematu: zwiększ SAVE_VERSION i dopisz tu migrację.
const MIGRATIONS = {};

const isRecord = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isValidCount = (value) => Number.isSafeInteger(value) && value >= 0;

function migrate(data) {
  let current = data;
  for (let version = data.saveVersion; version < SAVE_VERSION; version += 1) {
    current = MIGRATIONS[version](current);
  }
  return current;
}

// Przepisuje do świeżego stanu tylko znane i poprawne pola. Brakujące pola
// dostają wartość startową, a wartości ponad limit są do niego przycinane.
// Każda korekta błędnej wartości oznacza zapis jako naprawiony.
export function sanitize(data) {
  const state = createInitialState();
  let repaired = false;

  const copyField = (target, source, key, isValid, max) => {
    const value = source[key];
    if (value === undefined) return;
    if (isValid(value)) target[key] = Math.min(value, max);
    if (target[key] !== value) repaired = true;
  };
  const copyGroup = (group, isValid, max) => {
    if (!isRecord(data[group])) {
      repaired = true;
      return;
    }
    for (const id of Object.keys(state[group])) {
      copyField(state[group], data[group], id, isValid, max);
    }
  };

  copyField(state, data, 'credits', isValidAmount, MAX_CREDITS);
  if (!Number.isInteger(state.credits)) {
    state.credits = Math.floor(state.credits);
    repaired = true;
  }
  copyGroup('resources', isValidAmount, MAX_RESOURCE_AMOUNT);
  copyGroup('buildings', isValidCount, MAX_BUILDING_COUNT);

  if (isStuck(state)) {
    state.credits = STARTING_CREDITS;
    repaired = true;
  }
  return { state, repaired };
}

// Kopiuje surowy zapis, którego nie da się wczytać w całości.
// Zwraca true tylko wtedy, gdy kopia na pewno istnieje.
function backup(raw) {
  try {
    localStorage.setItem(SAVE_BACKUP_KEY, raw);
    return localStorage.getItem(SAVE_BACKUP_KEY) === raw;
  } catch (error) {
    console.error('Nie udało się utworzyć kopii zapisu', error);
    return false;
  }
}

function parseSave(raw) {
  try {
    const data = JSON.parse(raw);
    if (!isRecord(data) || !Number.isInteger(data.saveVersion) || data.saveVersion < 1) {
      throw new Error('Nieprawidłowa struktura zapisu');
    }
    if (data.saveVersion > SAVE_VERSION) return { state: createInitialState(), status: 'newer' };
    const { state, repaired } = sanitize(migrate(data));
    return { state, status: repaired ? 'repaired' : 'loaded' };
  } catch (error) {
    console.error('Nie udało się wczytać zapisu', error);
    return { state: createInitialState(), status: 'corrupted' };
  }
}

// Wyznacza jedną aktywną kartę. onActive rusza od razu albo po zamknięciu karty,
// która grała wcześniej; w tym drugim przypadku najpierw wywoływane jest onWaiting.
// Blokada trwa do zamknięcia karty. Bez Web Locks (np. strona po http) karta
// jest aktywna od razu, a nadpisaniom zapobiega samo isStale().
export async function claimWriter(
  { onActive, onWaiting },
  locks = globalThis.navigator?.locks,
) {
  let active = false;
  const activate = () => {
    active = true;
    onActive();
  };
  const hold = () => {
    activate();
    return new Promise(() => {});
  };

  if (!locks) {
    activate();
    return;
  }
  try {
    await locks.request(WRITER_LOCK_NAME, { ifAvailable: true }, (lock) => lock && hold());
    onWaiting();
    await locks.request(WRITER_LOCK_NAME, hold);
  } catch (error) {
    if (active) throw error;
    console.error('Blokada karty jest niedostępna', error);
    activate();
  }
}

// Dostęp do zapisu z jednej karty.
export function createSaveSession() {
  // Oryginał jest chroniony, gdy nadpisanie mogłoby bezpowrotnie usunąć postęp:
  // nie ma jego kopii albo pochodzi z nowszej wersji gry.
  let originalProtected = false;
  // Treść zapisu ostatnio odczytana lub zapisana przez tę kartę. Pełni rolę
  // rewizji: inna treść w pamięci oznacza, że zapisał ktoś inny.
  let knownRaw = null;

  const isStale = () => localStorage.getItem(SAVE_KEY) !== knownRaw;

  return {
    // Czy zapis zmienił się poza tą kartą.
    isStale() {
      try {
        return isStale();
      } catch {
        return false;
      }
    },

    isOriginalProtected: () => originalProtected,

    // Zgoda gracza na nadpisanie chronionego oryginału.
    allowOverwrite() {
      originalProtected = false;
    },

    // status: 'new' | 'loaded' | 'repaired' | 'corrupted' | 'newer' | 'unavailable'
    // backedUp: czy oryginał niewczytany w całości ma kopię
    load() {
      originalProtected = false;
      knownRaw = null;
      let raw;
      try {
        raw = localStorage.getItem(SAVE_KEY);
      } catch {
        return { state: createInitialState(), status: 'unavailable', backedUp: false };
      }
      knownRaw = raw;
      if (raw === null) return { state: createInitialState(), status: 'new', backedUp: false };

      const { state, status } = parseSave(raw);
      const backedUp = status !== 'loaded' && backup(raw);
      originalProtected = status === 'newer' || (status !== 'loaded' && !backedUp);
      return { state, status, backedUp };
    },

    // Zwraca 'saved' | 'stale' | 'protected' | 'failed'.
    save(state) {
      try {
        if (isStale()) return 'stale';
        if (originalProtected) return 'protected';
        const raw = JSON.stringify({ saveVersion: SAVE_VERSION, ...state });
        localStorage.setItem(SAVE_KEY, raw);
        knownRaw = raw;
        return 'saved';
      } catch (error) {
        console.error('Nie udało się zapisać gry', error);
        return 'failed';
      }
    },

    // Usuwa zapis na wyraźne życzenie gracza. Zwraca 'reset' | 'stale' | 'failed'.
    reset() {
      try {
        if (isStale()) return 'stale';
        localStorage.removeItem(SAVE_KEY);
        knownRaw = null;
      } catch (error) {
        console.error('Nie udało się usunąć zapisu', error);
        return 'failed';
      }
      originalProtected = false;
      return 'reset';
    },
  };
}
