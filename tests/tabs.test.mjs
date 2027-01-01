import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { SAVE_KEY } from '../js/config.js';
import { buyBuilding, createInitialState } from '../js/engine.js';
import { claimWriter, createSaveSession } from '../js/storage.js';
import { createFakeStorage } from './helpers.mjs';

beforeEach(() => {
  console.error = () => {};
  globalThis.localStorage = createFakeStorage();
});

function openTab() {
  const session = createSaveSession();
  return { session, state: session.load().state };
}

test('starsza karta nie cofa zakupu z nowszej', () => {
  createSaveSession().save(createInitialState());
  const first = openTab();
  const second = openTab();

  buyBuilding(first.state, 'drill');
  assert.equal(first.session.save(first.state), 'saved');

  assert.equal(second.session.isStale(), true);
  assert.equal(second.session.save(second.state), 'stale');
  assert.equal(second.session.reset(), 'stale');
  assert.equal(openTab().state.buildings.drill, 1);
});

test('karta bez zapisu na starcie też wykrywa cudzy zapis', () => {
  const first = openTab();
  const second = openTab();
  first.session.save(first.state);
  assert.equal(second.session.save(second.state), 'stale');
});

test('po wczytaniu aktualnego zapisu karta znów może zapisywać', () => {
  const first = openTab();
  const second = openTab();
  first.session.save(first.state);
  second.state = second.session.load().state;
  buyBuilding(second.state, 'drill');
  assert.equal(second.session.save(second.state), 'saved');
  assert.equal(first.session.save(first.state), 'stale');
});

test('reset w jednej karcie nie jest cofany przez drugą', () => {
  createSaveSession().save(createInitialState());
  const first = openTab();
  const second = openTab();
  assert.equal(first.session.reset(), 'reset');
  assert.equal(second.session.save(second.state), 'stale');
  assert.equal(localStorage.getItem(SAVE_KEY), null);
});

// Atrapa Web Locks z jedną blokadą; release() odpowiada zamknięciu karty.
function createFakeLocks() {
  let held = false;
  const queue = [];
  const grant = (callback) => {
    held = true;
    return callback({});
  };
  return {
    async request(name, ...args) {
      const callback = args.pop();
      if (!held) return grant(callback);
      if (args[0]?.ifAvailable) return callback(null);
      return new Promise((resolve) => {
        queue.push(() => resolve(grant(callback)));
      });
    },
    release() {
      held = false;
      queue.shift()?.();
    },
  };
}

test('druga karta czeka i przejmuje grę po zamknięciu pierwszej', async () => {
  const locks = createFakeLocks();
  const events = [];
  const open = (name) =>
    claimWriter(
      {
        onActive: () => events.push(`${name} aktywna`),
        onWaiting: () => events.push(`${name} czeka`),
      },
      locks,
    );
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  open('A');
  await settle();
  open('B');
  await settle();
  assert.deepEqual(events, ['A aktywna', 'B czeka']);

  locks.release();
  await settle();
  assert.deepEqual(events, ['A aktywna', 'B czeka', 'B aktywna']);
});

test('bez działających blokad gra i tak rusza', async () => {
  const rejecting = { request: () => Promise.reject(new Error('SecurityError')) };
  for (const locks of [null, rejecting]) {
    let starts = 0;
    await claimWriter({ onActive: () => (starts += 1), onWaiting: assert.fail }, locks);
    assert.equal(starts, 1);
  }
});
