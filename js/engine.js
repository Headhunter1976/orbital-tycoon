import {
  BUILDINGS,
  MAX_BUILDING_COUNT,
  MAX_CREDITS,
  MAX_RESOURCE_AMOUNT,
  MAX_TICK_SECONDS,
  RESOURCES,
  STARTING_CREDITS,
  TICK_INTERVAL_MS,
} from './config.js';

export function isValidAmount(value) {
  return Number.isFinite(value) && value >= 0;
}

// Kredyty są zawsze liczbą całkowitą w bezpiecznym zakresie, dzięki czemu
// każda zmiana salda jest dokładna.
export function isValidCredits(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_CREDITS;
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

export function isBuildingMaxed(state, buildingId) {
  return state.buildings[buildingId] >= MAX_BUILDING_COUNT;
}

export function canAffordBuilding(state, buildingId) {
  if (isBuildingMaxed(state, buildingId)) return false;
  const cost = getBuildingCost(state, buildingId);
  return isValidCredits(cost) && isValidCredits(state.credits) && state.credits >= cost;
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
    if (isValidAmount(next)) state.resources[id] = Math.min(next, MAX_RESOURCE_AMOUNT);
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
