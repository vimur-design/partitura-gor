import test from 'node:test';
import assert from 'node:assert/strict';
import { getTreeBranches, prepareTree } from '../src/branches.js';
import { planCrossings } from '../src/branch-sound.js';
import { INITIAL_TREES, readGarden } from '../src/garden.js';
import { parseGrove, serializeGrove } from '../src/grove-file.js';
import { editSession, startSession } from '../src/grove-session.js';
import { scoreTime, TOTAL_BEATS } from '../src/score.js';
import { getTreePhrase } from '../src/tree-phrase.js';
import { dragTreePosition, placement, stepTreeX, treeSpan } from '../src/tree-position.js';

const scene = { width: 768, height: 300 };
const events = (tree, size = scene) =>
  planCrossings([tree], new Map([[tree.id, treeSpan(tree.y, size)]]));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('Горизонтальный жест вдоль неровного берега сдвигает весь перебор без изменения глубины и ритма', () => {
  for (const size of [scene, { width: 340, height: 315 }, { width: 1340, height: 420 }]) {
    const tree = prepareTree({ ...INITIAL_TREES[0], x: 0.31, y: 0.32,
      music: { chord: 'Gm', steps: { 1: 'rest', 3: 5 }, octave: 1 } });
    for (const delta of [-0.125, 0.25]) {
      const patch = dragTreePosition(tree, delta * size.width, 4, size);
      near(patch.x, tree.x + delta);
      assert.equal(patch.y, tree.y);
      const moved = prepareTree({ ...tree, ...patch });
      assert.equal(getTreeBranches(moved), getTreeBranches(tree));
      const before = events(tree, size);
      const after = events(moved, size);
      assert.equal(after.length, before.length);
      after.forEach((hit, index) => {
        const previous = before[index];
        near(hit.beat, previous.beat + delta * TOTAL_BEATS);
        assert.equal(hit.stepIndex, previous.stepIndex);
        assert.equal(hit.branch.midi, previous.branch.midi);
        assert.equal(hit.branch.id, previous.branch.id);
      });
    }
  }
});

test('Стрелки сдвигают на долю или её десятую часть, отметка времени учитывает паузы и темп', () => {
  const tree = prepareTree({ ...INITIAL_TREES[0], x: 0.4,
    music: { steps: { 0: 'rest' }, stepDynamics: { 1: { level: 0 } } } });
  const first = events(tree)[0];
  assert.equal(first.stepIndex, 2);
  assert.notEqual(scoreTime(first.beat / TOTAL_BEATS, 80), scoreTime(tree.x, 80));
  for (const direction of [-1, 1]) {
    for (const fine of [true, false]) {
      const x = stepTreeX(tree.x, direction, fine);
      const next = events({ ...tree, x })[0];
      near(next.beat - first.beat, direction * (fine ? 0.1 : 1));
    }
  }
  assert.deepEqual(events({ ...tree, muted: true }), []);
  assert.equal(scoreTime(0.5, 80), '0:45,00');
  assert.equal(scoreTime(0.5, 120), '0:30,00');
});

test('Небольшое дрожание не пересаживает дерево, вертикаль и диагональ по-прежнему меняют глубину', () => {
  const tree = INITIAL_TREES[2];
  assert.deepEqual(dragTreePosition(tree, 3, -2, scene), { x: tree.x, y: tree.y });
  const up = dragTreePosition(tree, 2, -25, scene);
  assert.equal(up.x, tree.x);
  assert.ok(up.y < tree.y);
  const diagonal = dragTreePosition(tree, 96, 23, scene);
  assert.ok(diagonal.x > tree.x && diagonal.y > tree.y);
  near(placement(diagonal.x, diagonal.y, scene).top, placement(tree.x, tree.y, scene).top + 23);
  for (const direction of [-1, 1]) {
    const moved = { ...tree, ...dragTreePosition(tree, 9000 * direction, 0, scene) };
    assert.equal(stepTreeX(moved.x, direction, false), moved.x);
    assert.ok(moved.x > 0 && moved.x < 1);
    const steps = events(moved);
    assert.equal(steps.length, events(tree).length);
    assert.ok(steps[0].beat >= 0 && steps.at(-1).beat < TOTAL_BEATS);
  }
});

test('При переносе в другой такт сохраняется «Из такта», выбранное дерево и новое время в JSON, отмена за один шаг', () => {
  const state = startSession(readGarden());
  const tree = state.garden.trees[1];
  const patch = dragTreePosition(tree, 145, 0, scene);
  const moved = editSession(state, { type: 'patch', id: tree.id, patch });
  const next = moved.garden.trees[1];
  assert.equal(moved.selectedId, tree.id);
  assert.equal(next.music?.chord, undefined);
  assert.notEqual(getTreePhrase(next).chord, getTreePhrase(tree).chord);
  assert.equal(moved.garden.mountains, state.garden.mountains);
  for (const [i, t] of moved.garden.trees.entries()) if (i !== 1) assert.equal(t, state.garden.trees[i]);
  const saved = parseGrove(serializeGrove(moved.garden));
  assert.deepEqual(saved.trees, moved.garden.trees);
  near(events(saved.trees[1])[0].beat, events(tree)[0].beat + 145 * TOTAL_BEATS / scene.width);
  assert.deepEqual(editSession(moved, { type: 'undo' }), state);
});
