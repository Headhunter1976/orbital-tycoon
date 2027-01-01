import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { SAVE_BACKUP_KEY, SAVE_KEY, SAVE_VERSION } from '../js/config.js';
import { createInitialState } from '../js/engine.js';
import { createSaveSession } from '../js/storage.js';
import { claim, createFakeLocks, createFakeStorage } from './helpers.mjs';

const NEWER_SAVE = JSON.stringify({ saveVersion: SAVE_VERSION + 1, data: 'x'.repeat(300) });
const CORRUPTED_SAVE = `{${'x'.repeat(300)}`;
// Mieści oryginał, ale nie jego kopię.
const TIGHT_QUOTA = 500;

beforeEach(() => {
  console.error = () => {};
});

async function open(raw, options) {
  globalThis.localStorage = createFakeStorage(options);
  if (raw !== null) localStorage.setItem(SAVE_KEY, raw);
  const session = createSaveSession();
  await claim(session, createFakeLocks());
  return { session, loaded: session.load() };
}

test('zapis i odczyt zachowują stan', async () => {
  const { session } = await open(null);
  const state = createInitialState();
  state.credits = 77;
  state.buildings.drill = 3;
  assert.equal(session.save(state), 'saved');
  assert.deepEqual(createSaveSession().load(), { state, status: 'loaded', backedUp: false });
});

test('bez udanej kopii oryginał nie jest nadpisywany', async () => {
  for (const [raw, status] of [[NEWER_SAVE, 'newer'], [CORRUPTED_SAVE, 'corrupted']]) {
    const { session, loaded } = await open(raw, { quota: TIGHT_QUOTA });
    assert.equal(loaded.status, status);
    assert.equal(loaded.backedUp, false);
    assert.equal(session.save(loaded.state), 'protected');
    assert.equal(localStorage.getItem(SAVE_KEY), raw);
  }
});

test('nowszy zapis jest chroniony nawet wtedy, gdy ma kopię', async () => {
  const { session, loaded } = await open(NEWER_SAVE);
  assert.equal(loaded.backedUp, true);
  assert.equal(session.save(loaded.state), 'protected');
  assert.equal(localStorage.getItem(SAVE_KEY), NEWER_SAVE);
});

test('zgoda gracza odblokowuje nadpisanie', async () => {
  const { session, loaded } = await open(NEWER_SAVE, { quota: TIGHT_QUOTA });
  session.allowOverwrite();
  assert.equal(session.save(loaded.state), 'saved');
  assert.notEqual(localStorage.getItem(SAVE_KEY), NEWER_SAVE);
});

test('uszkodzony zapis z udaną kopią nie blokuje nowej gry', async () => {
  for (const raw of [CORRUPTED_SAVE, '', 'null', '[]', '{}', '{"saveVersion":0}']) {
    const { session, loaded } = await open(raw);
    assert.equal(loaded.status, 'corrupted');
    assert.equal(loaded.backedUp, true);
    assert.equal(localStorage.getItem(SAVE_BACKUP_KEY), raw);
    assert.equal(session.save(loaded.state), 'saved');
  }
});

test('reset usuwa chroniony zapis i przywraca zapisywanie', async () => {
  const { session } = await open(NEWER_SAVE);
  assert.equal(session.reset(), 'reset');
  assert.equal(localStorage.getItem(SAVE_KEY), null);
  assert.equal(session.save(createInitialState()), 'saved');
});

test('zablokowany localStorage nie przerywa gry', async () => {
  const fail = () => {
    throw new Error('SecurityError');
  };
  globalThis.localStorage = { getItem: fail, setItem: fail, removeItem: fail };
  const session = createSaveSession();
  await claim(session, createFakeLocks());
  assert.equal(session.load().status, 'unavailable');
  assert.equal(session.save(createInitialState()), 'failed');
  assert.equal(session.reset(), 'failed');
});
