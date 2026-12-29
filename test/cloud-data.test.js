import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ADDED_CLOUDS } from '../src/cloud-data.js';
import { readGarden, STORE_KEY } from '../src/garden.js';
import { parseGrove, serializeGrove } from '../src/grove-file.js';
import { editSession, startSession } from '../src/grove-session.js';
import { moveSummit, updateMountain } from '../src/mountains.js';
import { mountainScore } from '../src/mountain-sound.js';

const garden = readGarden();
const tree = { ...garden.trees[0], id: 'forest:1:tree:0' };
const id = 'a:5440429d-d139-4e70-9ba7-630764522405';
const added = { beat: 119.5, midi: -12, duration: 0.05, voice: 'flute' };
const cloudEdits = {
  [id]: added,
  's:0:bass:0': null,
  's:239:strings:5': { beat: 0, midi: 144 },
  't:forest:1:tree:0:0': { beat: 119.999, duration: 16 },
  't:forest:1:tree:0:5': null,
};
const edited = { ...garden, trees: [tree], cloudEdits };
const snapshot = JSON.parse(serializeGrove(edited));

test('Удаление дерева убирает только его правки, отмена возвращает и дерево, и тучи', () => {
  const other = { ...tree, id: tree.id + ':1' };
  const initial = startSession({
    ...edited,
    trees: [tree, other],
    cloudEdits: { ...cloudEdits, ['t:' + other.id + ':0']: { midi: 42 } },
  });
  const removed = editSession(initial, { type: 'remove', id: tree.id });
  assert.equal(removed.selectedId, other.id);
  assert.deepEqual(removed.garden.cloudEdits, {
    [id]: added,
    's:0:bass:0': null,
    's:239:strings:5': { beat: 0, midi: 144 },
    't:forest:1:tree:0:1:0': { midi: 42 },
  });
  assert.deepEqual(parseGrove(serializeGrove(removed.garden)), removed.garden);
  assert.deepEqual(editSession(removed, { type: 'undo' }), initial);
  const one = startSession({ ...edited, cloudEdits: { ['t:' + tree.id + ':0']: null } });
  const empty = editSession(one, { type: 'remove', id: tree.id });
  assert.ok(!Object.hasOwn(empty.garden, 'cloudEdits'));
  assert.deepEqual(editSession(empty, { type: 'undo' }), one);
});

test('Отмена загрузки восстанавливает рощу с правками туч и без них в обе стороны', () => {
  for (const plain of [garden, { ...garden, cloudEdits: {} }]) {
    for (const [before, after] of [[plain, edited], [edited, plain]]) {
      const initial = startSession(before);
      const loaded = editSession(initial, { type: 'load', garden: after });
      assert.deepEqual(loaded.garden, after === edited ? edited : garden);
      assert.deepEqual(editSession(loaded, { type: 'undo' }), initial);
    }
  }
});

test('Отмена первой правки туч убирает поле и сохраняет последующие настройки темпа', () => {
  const initial = startSession(garden);
  const first = editSession(initial, { type: 'landscape', changes: { cloudEdits: { [id]: added } } });
  const clear = editSession(first, { type: 'landscape', changes: { cloudEdits: {} } });
  assert.deepEqual(clear.garden, garden);
  assert.deepEqual(editSession(clear, { type: 'undo' }), first);
  const faster = editSession(first, { type: 'settings', update: (g) => ({ ...g, bpm: 130 }) });
  const undone = editSession(faster, { type: 'undo' });
  assert.deepEqual(undone.garden, { ...garden, bpm: 130 });
  assert.equal(JSON.parse(serializeGrove(undone.garden)).version, 4);
});

test('Версия 6 сохраняет ручные тучи, переносы, удалённые ноты и двоеточия в имени дерева', () => {
  assert.equal(snapshot.version, 6);
  assert.deepEqual(parseGrove(JSON.stringify(snapshot)), edited);
  const deleted = { ...garden, cloudEdits: { 's:0:bass:0': null } };
  assert.deepEqual(parseGrove(serializeGrove(deleted)), deleted);
});

test('Старые правки баса переходят из туч к вершинам без изменения звучания', () => {
  const legacy = {
    ...snapshot,
    cloudEdits: {
      'm:west': { beat: 1.25, midi: 43, duration: 0.75 },
      'm:mist': null,
      'm:white': { midi: 70 },
      's:0:bass:0': null,
    },
  };
  const loaded = parseGrove(JSON.stringify(legacy));
  assert.deepEqual(loaded.cloudEdits, { 's:0:bass:0': null });
  const peaks = mountainScore(loaded.mountains);
  const { start, end, midi } = peaks.get('west');
  assert.deepEqual([start, end, midi], [1.25, 2, 43]);
  assert.equal(peaks.get('mist').level, 0);
  assert.equal(peaks.get('white').midi, 70);
  assert.equal(garden.mountains.west.midi, 38);
  const saved = serializeGrove(loaded);
  assert.equal(JSON.parse(saved).version, 7);
  assert.deepEqual(parseGrove(saved), loaded);
  assert.throws(() => parseGrove(JSON.stringify({ ...legacy, version: 7 })), /туч/);

  const moved = moveSummit(loaded.mountains, 'west', { x: 65 });
  assert.deepEqual(moved.west.timing, { duration: 0.75 });
  const raised = moveSummit(loaded.mountains, 'west', { y: 100 });
  assert.deepEqual(raised.west.timing, { beat: 1.25, duration: 0.75 });
  assert.deepEqual(updateMountain(loaded.mountains.west, { duration: 1.5 }).timing, { beat: 1.25 });
  const high = moveSummit(loaded.mountains, 'white', { y: 40 });
  assert.deepEqual(parseGrove(serializeGrove({ ...loaded, mountains: high })).mountains, high);
  assert.equal(updateMountain(high.white, { midi: 36 }).extendedMidi, undefined);
});

test('Без правок туч сохраняются версии 4 и 5, неизвестные будущие версии отклоняются', () => {
  const mountains = moveSummit(garden.mountains, 'west', { x: 72 });
  for (const [version, grove] of [[4, garden], [5, { ...garden, mountains }]]) {
    for (const edits of [undefined, {}]) {
      const saved = JSON.parse(serializeGrove({ ...grove, cloudEdits: edits }));
      assert.equal(saved.version, version);
      assert.ok(!Object.hasOwn(saved, 'cloudEdits'));
      assert.deepEqual(parseGrove(JSON.stringify(saved)), grove);
    }
  }
  assert.throws(() => parseGrove(JSON.stringify({ ...snapshot, version: 8 })), /версия/);
  assert.throws(() => parseGrove(JSON.stringify({ ...snapshot, version: 5 })), /туч/);
});

test('Импорт и экспорт отклоняют неверные ссылки, поля, ноты и смещения вне сетки', () => {
  const invalidKeys = [
    's:240:bass:0', 's:-1:harp:0', 's:03:strings:2', 's:1:bass:6', 's:0:constructor:2',
    't:forest:1:tree:0:6', 't:missing:0', 'm:constructor', 'm:missing', 'a:bad', 'bad', '__proto__',
  ];
  const invalidEdits = [
    null, [], 'broken',
    ...invalidKeys.map((key) => ({ [key]: null })),
    { 's:1:harp:0': { beat: 0.25 } },
    ...[null, { ...added, beat: 1.25 }, { ...added, voice: 'wind' }, { ...added, extra: 2 },
      { beat: 1, midi: 65, duration: 1 }].map((value) => ({ [id]: value })),
    ...[{}, { voice: 'bass' }, { beat: -0.1 }, { beat: 120 }, { midi: -13 }, { midi: 145 },
      { midi: 40.5 }, { midi: '70' }, { duration: 0 }, { duration: 16.01 }, { other: 0 }]
      .map((value) => ({ 'm:west': value })),
  ];
  for (const invalid of invalidEdits) {
    assert.throws(() => parseGrove(JSON.stringify({ ...snapshot, cloudEdits: invalid })), /туч/);
    assert.throws(() => serializeGrove({ ...edited, cloudEdits: invalid }), /туч/);
  }
});

test('До 512 новых туч сохраняются вместе с правками остальных партий', () => {
  assert.equal(MAX_ADDED_CLOUDS, 512);
  const edits = { 's:0:bass:0': null };
  for (let i = 0; i < MAX_ADDED_CLOUDS; i++)
    edits['a:bbbbbbbb-1111-4444-8888-' + String(i).padStart(12, '0')] = added;
  const saved = serializeGrove({ ...garden, cloudEdits: edits });
  assert.deepEqual(parseGrove(saved).cloudEdits, edits);
  edits[id] = added;
  assert.throws(() => parseGrove(JSON.stringify({ ...snapshot, cloudEdits: edits })), /512/);
});

test('Автосохранение восстанавливает правки и пропускает повреждённые тучи без потери рощи', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let saved = edited;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => key === STORE_KEY ? JSON.stringify(saved) : null },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  assert.deepEqual(readGarden().cloudEdits, cloudEdits);
  saved = { ...edited, cloudEdits: { ...cloudEdits, 'm:pine': { midi: 300 } } };
  assert.deepEqual(readGarden().cloudEdits, cloudEdits);
  saved = { ...edited, cloudEdits: null };
  assert.ok(!Object.hasOwn(readGarden(), 'cloudEdits'));
  assert.deepEqual(readGarden().trees, [tree]);
});
