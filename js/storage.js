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

// Dostęp do zapisu z jednej karty. Bez wyłącznej blokady sesja tylko czyta:
// localStorage nie pozwala niepodzielnie sprawdzić i nadpisać zapisu.
export function createSaveSession() {
  // Oryginał jest chroniony, gdy nadpisanie mogłoby bezpowrotnie usunąć postęp:
  // nie ma jego kopii albo pochodzi z nowszej wersji gry.
  let originalProtected = false;
  let hasWriterLock = false;
  // Treść zapisu ostatnio odczytana lub zapisana przez tę kartę. Pełni rolę
  // rewizji: inna treść w pamięci oznacza, że zapisał ktoś inny.
  let knownRaw = null;

  const isStale = () => localStorage.getItem(SAVE_KEY) !== knownRaw;

  return {
    // Ubiega się o wyłączne prawo do zapisu, ważne do zamknięcia karty.
    // onActive: karta ma blokadę i może zapisywać
    // onWaiting: gra działa w innej karcie, onActive nadejdzie po jej zamknięciu
    // onUnavailable: przeglądarka nie daje blokad, karta pozostaje tylko do odczytu
    async claimWriter(
      { onActive, onWaiting, onUnavailable },
      locks = globalThis.navigator?.locks,
    ) {
      if (!locks) {
        onUnavailable();
        return;
      }
      const hold = () => {
        hasWriterLock = true;
        onActive();
        return new Promise(() => {});
      };
      try {
        await locks.request(WRITER_LOCK_NAME, { ifAvailable: true }, (lock) => lock && hold());
        onWaiting();
        await locks.request(WRITER_LOCK_NAME, hold);
      } catch (error) {
        hasWriterLock = false;
        console.error('Blokada zapisu jest niedostępna', error);
        onUnavailable();
      }
    },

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

    // Odczytuje stan do podglądu, niczego nie zapisując.
    peek() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        return raw === null ? createInitialState() : parseSave(raw).state;
      } catch {
        return createInitialState();
      }
    },

    // Wczytuje grę w aktywnej karcie i w razie potrzeby tworzy kopię oryginału.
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

    // Zwraca 'saved' | 'readonly' | 'stale' | 'protected' | 'failed'.
    save(state) {
      if (!hasWriterLock) return 'readonly';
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

    // Usuwa zapis na wyraźne życzenie gracza. Zwraca 'reset' | 'readonly' | 'stale' | 'failed'.
    reset() {
      if (!hasWriterLock) return 'readonly';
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
