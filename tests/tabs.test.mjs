import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { SAVE_KEY } from '../js/config.js';
import { buyBuilding, createInitialState } from '../js/engine.js';
import { createSaveSession } from '../js/storage.js';
import { claim, createFakeLocks, createFakeStorage, settle } from './helpers.mjs';

beforeEach(() => {
  console.error = () => {};
  globalThis.localStorage = createFakeStorage();
});

async function openTab(locks) {
  const session = createSaveSession();
  const events = await claim(session, locks);
  return { session, events, state: session.load().state };
}

// Karta z własną blokadą udaje zapisującego, który nie respektuje wspólnej,
// np. kartę ze starszą wersją gry.
const openForeignTab = () => openTab(createFakeLocks());

async function seedSave() {
  const { session, state } = await openForeignTab();
  session.save(state);
}

// Wykonuje action dokładnie między sprawdzeniem aktualności a zapisem.
function interleaveAfterNextRead(action) {
  const { getItem } = localStorage;
  localStorage.getItem = (key) => {
    const value = getItem(key);
    localStorage.getItem = getItem;
    action();
    return value;
  };
}

test('równoczesny zapis z drugiej karty nie cofa zakupu', async () => {
  await seedSave();
  const locks = createFakeLocks();
  const playing = await openTab(locks);
  const older = await openTab(locks);
  buyBuilding(playing.state, 'drill');

  let olderResult;
  interleaveAfterNextRead(() => {
    olderResult = older.session.save(older.state);
  });
  assert.equal(playing.session.save(playing.state), 'saved');
  assert.equal(olderResult, 'readonly');
  assert.equal(older.session.save(older.state), 'readonly');
  assert.equal(older.session.reset(), 'readonly');
  assert.equal(createSaveSession().peek().buildings.drill, 1);
});

test('bez działających blokad żadna karta nie zmienia zapisu', async () => {
  const { session, state } = await openForeignTab();
  buyBuilding(state, 'drill');
  session.save(state);
  const original = localStorage.getItem(SAVE_KEY);

  const rejecting = { request: () => Promise.reject(new Error('SecurityError')) };
  for (const locks of [null, rejecting]) {
    const first = await openTab(locks);
    const second = await openTab(locks);
    assert.deepEqual(first.events, ['unavailable']);

    let secondResult;
    interleaveAfterNextRead(() => {
      secondResult = second.session.save(second.state);
    });
    first.session.isStale();
    assert.equal(secondResult, 'readonly');
    assert.equal(first.session.save(createInitialState()), 'readonly');
    assert.equal(first.session.reset(), 'readonly');
    assert.equal(localStorage.getItem(SAVE_KEY), original);
  }
});

test('podgląd niczego nie zapisuje', () => {
  localStorage.setItem(SAVE_KEY, '{uszkodzony');
  assert.deepEqual(createSaveSession().peek(), createInitialState());
  assert.equal(localStorage.data.size, 1);
});

test('druga karta czeka i przejmuje grę po zamknięciu pierwszej', async () => {
  const locks = createFakeLocks();
  const first = await openTab(locks);
  const second = await openTab(locks);
  assert.deepEqual(first.events, ['active']);
  assert.deepEqual(second.events, ['waiting']);

  locks.release();
  await settle();
  assert.deepEqual(second.events, ['waiting', 'active']);
  assert.equal(second.session.save(second.state), 'saved');
});

test('starsza karta nie cofa zakupu obcego zapisującego', async () => {
  await seedSave();
  const first = await openForeignTab();
  const second = await openForeignTab();
  buyBuilding(first.state, 'drill');
  assert.equal(first.session.save(first.state), 'saved');

  assert.equal(second.session.isStale(), true);
  assert.equal(second.session.save(second.state), 'stale');
  assert.equal(second.session.reset(), 'stale');
  assert.equal(createSaveSession().peek().buildings.drill, 1);
});

test('karta bez zapisu na starcie też wykrywa cudzy zapis', async () => {
  const first = await openForeignTab();
  const second = await openForeignTab();
  first.session.save(first.state);
  assert.equal(second.session.save(second.state), 'stale');
});

test('po wczytaniu aktualnego zapisu karta znów może zapisywać', async () => {
  const first = await openForeignTab();
  const second = await openForeignTab();
  first.session.save(first.state);
  second.state = second.session.load().state;
  buyBuilding(second.state, 'drill');
  assert.equal(second.session.save(second.state), 'saved');
  assert.equal(first.session.save(first.state), 'stale');
});

test('reset w jednej karcie nie jest cofany przez drugą', async () => {
  await seedSave();
  const first = await openForeignTab();
  const second = await openForeignTab();
  assert.equal(first.session.reset(), 'reset');
  assert.equal(second.session.save(second.state), 'stale');
  assert.equal(localStorage.getItem(SAVE_KEY), null);
});
