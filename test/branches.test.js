import test from 'node:test';
import assert from 'node:assert/strict';
import { getTreeBranches, prepareTree, regrowTree, SHAPES } from '../src/branches.js';
import { DEFAULT_BPM, INITIAL_TREES, readGarden, SCORE_VERSION, STORE_KEY } from '../src/garden.js';

const original = prepareTree({
  id: 'golden',
  seed: 20261006,
  x: 0.5,
  y: 0.6,
  voice: 'flute',
  shape: 'shape1',
});

test('Для дерева первого модуля воспроизводится тот же набор связанных резонаторов', () => {
  const { branches } = getTreeBranches(original);
  assert.equal(branches.length, 13);
  assert.deepEqual(
    branches.slice(0, 3).map((b) => b.geometryLength),
    [43, 29, 12],
  );
  assert.deepEqual(
    branches.slice(0, 3).map((b) => b.midi),
    [50, 62, 72],
  );
  assert.ok(Math.abs(branches[0].decay - 7.759252971991787) < 1e-9);
  assert.ok(Math.abs(branches[1].bodyGain - 0.3738881926754144) < 1e-9);
  assert.ok(Math.abs(branches[2].pan - 0.1303146414072937) < 1e-9);
  for (const branch of branches.slice(1)) {
    const parent = branches.find((b) => b.id === branch.parentId);
    assert.ok(parent.points.some(([x, y]) => x === branch.points[0][0] && y === branch.points[0][1]));
  }
});

test('Все формы строятся в поле кроны и дают конечные параметры на границах настроек', () => {
  for (const shape of Object.keys(SHAPES)) {
    for (const settings of [
      { height: 1, width: 0.25, density: 1 },
      { height: 0.35, width: 1, density: 0.15 },
    ]) {
      const { branches, root } = getTreeBranches({ ...original, shape, ...settings });
      assert.ok(branches.length >= 1 && branches.length <= 48);
      assert.deepEqual(root, branches[0].points[0]);
      assert.ok(branches.some((branch) => branch.tip));
      for (const branch of branches) {
        assert.ok(Number.isFinite(branch.frequency) && branch.frequency >= 25);
        assert.ok(Number.isFinite(branch.decay) && branch.decay > 0);
        assert.ok(branch.pan >= -1 && branch.pan <= 1);
        assert.ok(branch.points.length >= 1 && branch.points.flat().every((p) => p >= -1e-9 && p <= 100));
      }
    }
  }
});

test('Посадка хранит компактный рецепт, изменение размеров и новый рост меняют геометрию', () => {
  const tree = prepareTree({ id: 'my-tree', x: 0.43, y: 0.7, voice: 'strings' });
  const crown = getTreeBranches(tree);
  assert.equal(crown, getTreeBranches({ ...tree, x: 0.2, y: 0.4, muted: true }));
  for (const updates of [{ shape: 'shape2' }, { height: 0.4 }, { width: 0.4 }, { density: 0.25 }]) {
    assert.notDeepEqual(getTreeBranches({ ...tree, ...updates }).branches, crown.branches);
  }
  const next = regrowTree(tree);
  assert.notEqual(next.seed, tree.seed);
  assert.notDeepEqual(getTreeBranches(next).branches, crown.branches);
  const snapshot = JSON.stringify(tree);
  assert.ok(snapshot.length < 300);
  assert.deepEqual(getTreeBranches(prepareTree(JSON.parse(snapshot))), crown);
});

test('Автосохранение предыдущей версии получает устойчивые семена и сохраняет редактирование и микшер', (t) => {
  const current = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const oldTrees = INITIAL_TREES.slice(0, 2).map(({ id, x, y, voice }) => ({ id, x, y, voice }));
  const old = { trees: oldTrees, bpm: 108, muted: { bass: true }, levels: { harp: 0.25 } };
  let saved = JSON.stringify(old);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key) {
        assert.equal(key, STORE_KEY);
        return saved;
      },
    },
  });
  t.after(() => {
    if (current) Object.defineProperty(globalThis, 'localStorage', current);
    else delete globalThis.localStorage;
  });
  const migrated = readGarden();
  assert.equal(migrated.bpm, 108);
  assert.equal(migrated.levels.harp, 0.25);
  assert.equal(migrated.muted.bass, true);
  assert.deepEqual(migrated.trees, oldTrees.map(prepareTree));
  assert.deepEqual(readGarden(), migrated);
  migrated.trees[0] = { ...regrowTree(migrated.trees[0]), muted: true, height: 0.46 };
  saved = JSON.stringify(migrated);
  assert.deepEqual(readGarden(), migrated);
  saved = JSON.stringify({ ...migrated, trees: [] });
  assert.deepEqual(readGarden().trees, []);
  saved = JSON.stringify({ ...old, bpm: 86 });
  assert.equal(readGarden().bpm, DEFAULT_BPM);
  saved = JSON.stringify({ ...old, scoreVersion: SCORE_VERSION, bpm: 86 });
  assert.equal(readGarden().bpm, 86);
});
