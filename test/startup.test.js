import test from 'node:test';
import assert from 'node:assert/strict';
import { readGarden, STORE_KEY } from '../src/garden.js';
import { loadPreset } from './presets.js';

test('В новом браузере открывается авторская роща, при повторном запуске загружается своя версия', (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let saved = null;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: (key) => key === STORE_KEY ? saved : null },
  });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  const initial = loadPreset('current');
  const fresh = readGarden(initial);
  assert.equal(fresh.trees.length, 31);
  assert.equal(Object.keys(fresh.mountains).length, 13);
  assert.equal(fresh.bpm, 80);
  assert.deepEqual(fresh, initial);
  saved = JSON.stringify({ ...initial, trees: [], bpm: 103, muted: { harp: true } });
  const resumed = readGarden(initial);
  assert.deepEqual(resumed.trees, []);
  assert.equal(resumed.bpm, 103);
  assert.equal(resumed.muted.harp, true);
});
