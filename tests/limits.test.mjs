import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BUILDINGS,
  MAX_BUILDING_COUNT,
  MAX_CREDITS,
  MAX_RESOURCE_AMOUNT,
  RESOURCES,
} from '../js/config.js';
import {
  buyBuilding,
  canAffordBuilding,
  createInitialState,
  getBuildingCost,
  tick,
} from '../js/engine.js';
import { getSaleQuote, sellResource } from '../js/market.js';

test('limity z config.js zapewniają dokładne obliczenia', () => {
  assert.ok(Number.isSafeInteger(MAX_CREDITS));
  for (const { basePrice } of Object.values(RESOURCES)) {
    assert.ok(Number.isSafeInteger(MAX_RESOURCE_AMOUNT * basePrice));
  }
  for (const id of Object.keys(BUILDINGS)) {
    const state = createInitialState();
    state.buildings[id] = MAX_BUILDING_COUNT - 1;
    assert.ok(getBuildingCost(state, id) <= MAX_CREDITS, id);
  }
});

test('zakup przy maksymalnym saldzie pobiera dokładny koszt', () => {
  const state = createInitialState();
  state.credits = MAX_CREDITS;
  const cost = getBuildingCost(state, 'drill');
  assert.equal(buyBuilding(state, 'drill'), true);
  assert.equal(MAX_CREDITS - state.credits, cost);
});

test('saldo poza bezpiecznym zakresem nie pozwala na darmowy zakup', () => {
  const state = createInitialState();
  state.credits = 1e20;
  assert.equal(buyBuilding(state, 'drill'), false);
  assert.equal(state.buildings.drill, 0);
});

test('nie da się przekroczyć limitu liczby budynków', () => {
  const state = createInitialState();
  state.credits = MAX_CREDITS;
  state.buildings.factory = MAX_BUILDING_COUNT;
  assert.equal(canAffordBuilding(state, 'factory'), false);
  assert.equal(buyBuilding(state, 'factory'), false);
  assert.ok(Number.isFinite(getBuildingCost(state, 'factory')));
});

test('oferta sprzedaży jest zawsze skończona i równa rozliczeniu', () => {
  for (const amount of [1e308, MAX_RESOURCE_AMOUNT, 2.5, 0, NaN, -3]) {
    for (const credits of [0, MAX_CREDITS - 100, MAX_CREDITS]) {
      const state = createInitialState();
      state.credits = credits;
      state.resources.electronics = amount;
      const quote = getSaleQuote(state, 'electronics');
      assert.ok(Number.isSafeInteger(quote.value), `${amount}/${credits}`);
      const sale = sellResource(state, 'electronics');
      assert.deepEqual(sale, quote.quantity > 0 ? quote : null);
      assert.equal(state.credits - credits, quote.value);
      assert.ok(state.credits <= MAX_CREDITS);
    }
  }
});

test('produkcja zatrzymuje się na limicie magazynu', () => {
  const state = createInitialState();
  state.buildings.drill = MAX_BUILDING_COUNT;
  state.resources.ore = MAX_RESOURCE_AMOUNT - 1;
  tick(state, 60);
  assert.equal(state.resources.ore, MAX_RESOURCE_AMOUNT);
});
