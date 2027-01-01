import {
  MAX_BUILDING_COUNT,
  MAX_CREDITS,
  MAX_RESOURCE_AMOUNT,
  SAVE_BACKUP_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  STARTING_CREDITS,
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

// Surowy zapis, którego nie da się wczytać w całości, trafia do kopii,
// zanim autozapis go nadpisze.
function backup(raw) {
  try {
    localStorage.setItem(SAVE_BACKUP_KEY, raw);
  } catch (error) {
    console.error('Nie udało się utworzyć kopii zapisu', error);
  }
}

// status: 'new' | 'loaded' | 'repaired' | 'corrupted' | 'newer' | 'unavailable'
export function loadGame() {
  let raw;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch {
    return { state: createInitialState(), status: 'unavailable' };
  }
  if (raw === null) return { state: createInitialState(), status: 'new' };

  try {
    const data = JSON.parse(raw);
    if (!isRecord(data) || !Number.isInteger(data.saveVersion) || data.saveVersion < 1) {
      throw new Error('Nieprawidłowa struktura zapisu');
    }
    if (data.saveVersion > SAVE_VERSION) {
      backup(raw);
      return { state: createInitialState(), status: 'newer' };
    }
    const { state, repaired } = sanitize(migrate(data));
    if (repaired) backup(raw);
    return { state, status: repaired ? 'repaired' : 'loaded' };
  } catch (error) {
    console.error('Nie udało się wczytać zapisu', error);
    backup(raw);
    return { state: createInitialState(), status: 'corrupted' };
  }
}

export function saveGame(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ saveVersion: SAVE_VERSION, ...state }));
    return true;
  } catch (error) {
    console.error('Nie udało się zapisać gry', error);
    return false;
  }
}

// Usuwa zapis i zwraca świeży stan.
export function resetGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.error('Nie udało się usunąć zapisu', error);
  }
  return createInitialState();
}
