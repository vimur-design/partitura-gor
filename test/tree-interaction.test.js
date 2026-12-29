import test from 'node:test';
import assert from 'node:assert/strict';
import { getTreeBranches, prepareTree } from '../src/branches.js';
import { startSession, editSession } from '../src/grove-session.js';
import { INITIAL_TREES, INITIAL_LEVELS } from '../src/garden.js';

const garden = () => ({ trees: INITIAL_TREES, bpm: 86, levels: INITIAL_LEVELS, muted: {} });

test('Лиственные деревья имеют восходящие боковые ветви и прикреплённые к стволу развилки', () => {
  for (const tree of INITIAL_TREES.filter((t) => t.voice !== 'bass')) {
    const { branches } = getTreeBranches(tree);
    const parents = new Map(branches.map((limb) => [limb.id, limb]));
    for (const limb of branches.slice(1)) {
      assert.ok(limb.points.at(-1)[1] <= limb.points[0][1]);
      const [x, y] = limb.points[0];
      assert.ok(parents.get(limb.parentId).points.some(([px, py]) => px === x && py === y));
    }
    const leader = branches[0].points;
    assert.ok(leader[0][1] - leader.at(-1)[1] > 55);
  }
});

test('У ели одна высокая вершина и более широкие нижние ярусы', () => {
  const fir = INITIAL_TREES.find((t) => t.voice === 'bass');
  const { branches } = getTreeBranches(fir);
  const leader = branches[0];
  const boughs = branches
    .filter((l) => l.parentId === leader.id)
    .sort((a, b) => b.points[0][1] - a.points[0][1]);
  const width = (b) => Math.abs(b.points.at(-1)[0] - b.points[0][0]);
  assert.ok(boughs.length > 3);
  assert.ok(width(boughs[0]) > 1.5 * width(boughs.at(-1)));
  assert.ok(branches.every((l) => l.points.every(([, y]) => y >= leader.points.at(-1)[1])));
});

test('Пересадка и приглушение откатываются с тем же рисунком кроны, независимо от микшера', () => {
  let session = startSession(garden());
  const tree = session.garden.trees[0];
  const crown = getTreeBranches(tree);
  session = editSession(session, { type: 'patch', id: tree.id, patch: { x: 0.85, y: 0.22 } });
  session = editSession(session, { type: 'patch', id: tree.id, patch: { muted: true } });
  session = editSession(session, { type: 'settings', update: (g) => ({ ...g, bpm: 94 }) });
  session = editSession(editSession(session, { type: 'undo' }), { type: 'undo' });
  assert.deepEqual(session.garden.trees[0], tree);
  assert.equal(session.garden.bpm, 94);
  assert.deepEqual(getTreeBranches(session.garden.trees[0]), crown);
});

test('После открытия файла можно восстановить прежнюю рощу, её микшер и выбранное дерево', () => {
  let session = startSession(garden());
  const additional = prepareTree({ id: 'on-hill', x: 0.6, y: 0.4, voice: 'harp' });
  session = editSession(session, { type: 'plant', tree: additional });
  session = editSession(session, { type: 'load', garden: { ...garden(), trees: [], bpm: 140 } });
  assert.equal(session.selectedId, null);
  session = editSession(session, { type: 'undo' });
  assert.deepEqual(session.garden.trees.at(-1), additional);
  assert.equal(session.selectedId, additional.id);
  assert.equal(session.garden.bpm, 86);
});
