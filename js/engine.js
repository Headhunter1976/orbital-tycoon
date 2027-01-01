import {
  BUILDINGS,
  MAX_TICK_SECONDS,
  RESOURCES,
  STARTING_CREDITS,
  TICK_INTERVAL_MS,
} from './config.js';

export function isValidAmount(value) {
  return Number.isFinite(value) && value >= 0;
}

export function createInitialState() {
  return {
    credits: STARTING_CREDITS,
    resources: Object.fromEntries(Object.keys(RESOURCES).map((id) => [id, 0])),
    buildings: Object.fromEntries(Object.keys(BUILDINGS).map((id) => [id, 0])),
  };
}

// Koszt jest zaokrąglany w górę, żeby cena na ekranie była dokładnie tą pobieraną.
export function getBuildingCost(state, buildingId) {
  const { baseCost, costGrowth } = BUILDINGS[buildingId];
  return Math.ceil(baseCost * costGrowth ** state.buildings[buildingId]);
}

export function canAffordBuilding(state, buildingId) {
  const cost = getBuildingCost(state, buildingId);
  return isValidAmount(cost) && state.credits >= cost;
}

export function buyBuilding(state, buildingId) {
  if (!canAffordBuilding(state, buildingId)) return false;
  state.credits -= getBuildingCost(state, buildingId);
  state.buildings[buildingId] += 1;
  return true;
}

// Produkcja wszystkich surowców w jednostkach na sekundę.
export function getProductionRates(state) {
  const rates = Object.fromEntries(Object.keys(RESOURCES).map((id) => [id, 0]));
  for (const [id, building] of Object.entries(BUILDINGS)) {
    rates[building.produces] += state.buildings[id] * building.ratePerSecond;
  }
  return rates;
}

// Przesuwa grę o podany czas. Ujemny lub nieprawidłowy czas jest ignorowany,
// zbyt długi przycinany do MAX_TICK_SECONDS.
export function tick(state, deltaSeconds) {
  if (!isValidAmount(deltaSeconds)) return;
  const seconds = Math.min(deltaSeconds, MAX_TICK_SECONDS);
  for (const [id, rate] of Object.entries(getProductionRates(state))) {
    const next = state.resources[id] + rate * seconds;
    if (isValidAmount(next)) state.resources[id] = next;
  }
}

// performance.now() jest monotoniczne, więc zmiana zegara systemowego
// nie wpływa na produkcję.
export function startLoop(onTick) {
  let last = performance.now();
  return setInterval(() => {
    const now = performance.now();
    const deltaSeconds = (now - last) / 1000;
    last = now;
    onTick(deltaSeconds);
  }, TICK_INTERVAL_MS);
}
