import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from './presets.js';
import { parseGrove, serializeGrove } from '../src/grove-file.js';
import { orchestraAt } from '../src/cloud-parts.js';
import { planCrossings } from '../src/branch-sound.js';
import { positionAt, TOTAL_BEATS } from '../src/score.js';
import { treeSpan } from '../src/tree-position.js';

const before = loadPreset('before-development');
const after = loadPreset('current');
const originalIds = new Set(before.trees.map((tree) => tree.id));
const newTrees = after.trees.filter((tree) => !originalIds.has(tree.id));

test('Дополнительные деревья сгущают рощу в развитии и особенно в кульминации', () => {
  const counts = [0, 0, 0, 0];
  for (const tree of newTrees) {
    assert.equal(tree.music?.branchesOnly, true);
    counts[positionAt(tree.x * TOTAL_BEATS).sectionIndex]++;
  }
  assert.deepEqual(counts, [0, 3, 7, 0]);
  assert.deepEqual(parseGrove(serializeGrove(after)), after);
});

test('Два круга оркестра, прежние ветви и все настройки гор сохранены', () => {
  const previousTrees = after.trees.filter((tree) => originalIds.has(tree.id));
  assert.deepEqual({ ...after, trees: previousTrees }, before);
  const part = (g, step) => orchestraAt(step, g.trees, g.score, g.cloudEdits);
  for (let i = 0; i < TOTAL_BEATS * 4; i++) assert.deepEqual(part(after, i), part(before, i));
  const spans = new Map(after.trees.map((tree) => [tree.id, treeSpan(tree.y, { width: 767, height: 300 })]));
  const play = (g) => planCrossings(g.trees, spans, g.score, g.cloudEdits);
  const hits = play(after);
  assert.deepEqual(hits.filter(({ tree }) => originalIds.has(tree.id)), play(before));
  const added = hits.filter(({ tree, velocity, melody, resonate }) =>
    !originalIds.has(tree.id) && velocity > 0 && (melody || resonate));
  assert.equal(new Set(added.map(({ tree }) => tree.id)).size, newTrees.length);
  const counts = [0, 0, 0, 0];
  for (const hit of added) counts[positionAt(hit.beat).sectionIndex]++;
  assert.ok(counts[0] === 0 && counts[3] === 0 && counts[2] > counts[1] && counts[1] > 0);
});
