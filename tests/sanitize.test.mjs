import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_BUILDING_COUNT,
  MAX_CREDITS,
  MAX_RESOURCE_AMOUNT,
  STARTING_CREDITS,
} from '../js/config.js';
import { buyBuilding } from '../js/engine.js';
import { sanitize } from '../js/storage.js';

const save = (credits, resources = {}, buildings = {}) => ({
  saveVersion: 1,
  credits,
  resources,
  buildings,
});

test('naprawiony zapis bez ruchu odzyskuje kapitał startowy', () => {
  const { state, repaired } = sanitize(save(0, {}, { drill: null }));
  assert.equal(repaired, true);
  assert.equal(state.credits, STARTING_CREDITS);
  assert.equal(buyBuilding(state, 'drill'), true);
});

test('ułamki jednostek nie liczą się jako środki na pierwszy budynek', () => {
  const { state } = sanitize(save(14, { ore: 0.9 }));
  assert.equal(state.credits, STARTING_CREDITS);
});

test('gracz, który ma jeszcze ruch, nie dostaje kapitału', () => {
  for (const data of [
    save(0, {}, { drill: 1 }), // ma produkcję
    save(5, { ore: 10 }), // saldo i sprzedaż wystarczą na wiertnicę
    save(3, { fuel: 2 }),
  ]) {
    const { state, repaired } = sanitize(data);
    assert.equal(state.credits, data.credits);
    assert.equal(repaired, false);
  }
});

test('wartości ponad limit są przycinane, a niebezpieczne liczniki odrzucane', () => {
  const { state, repaired } = sanitize(
    save(1e20, { ore: 1e308 }, { drill: 5100, factory: 1e300 }),
  );
  assert.equal(repaired, true);
  assert.equal(state.credits, MAX_CREDITS);
  assert.equal(state.resources.ore, MAX_RESOURCE_AMOUNT);
  assert.equal(state.buildings.drill, MAX_BUILDING_COUNT);
  assert.equal(state.buildings.factory, 0);
});
