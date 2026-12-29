import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_TREES } from '../src/garden.js';
import { prepareTree } from '../src/branches.js';
import { branchCrossings } from '../src/branch-sound.js';
import { getTreePhrase } from '../src/tree-phrase.js';
import { isValidTreeMusic, normalizeTreeMusic } from '../src/tree-music.js';
import { TOTAL_BEATS } from '../src/score.js';

test('Ноты и паузы шага и ручной ветви редактируются отдельно в одном трезвучии', () => {
  const original = INITIAL_TREES[0];
  const base = getTreePhrase(original);
  const index = base.branches.findIndex((b) => b.id === base.steps[0].branchId);
  const second = base.branches.findIndex((b) => b.id === base.steps[1].branchId);
  const music = {
    chord: 'Gm',
    octave: 1,
    decay: 1.5,
    steps: { 0: 6, 1: 'rest' },
    limbs: { [index]: 'rest', [second]: 5 },
  };
  const tree = prepareTree({ ...original, music });
  const phrase = getTreePhrase(tree);
  assert.equal(phrase.chord.name, 'Gm');
  assert.equal(phrase.steps[0].midi, phrase.pitches[6]);
  assert.equal(phrase.branches[index].rest, true);
  assert.equal(phrase.branches[second].midi, phrase.pitches[5]);
  assert.equal(phrase.steps[1].rest, true);
  assert.equal(phrase.branches[0].decay, base.branches[0].decay * 1.5);
  assert.equal(phrase.steps[0].branch.decay, base.steps[0].branch.decay * 1.5);
  const hits = branchCrossings([tree], 0, TOTAL_BEATS);
  assert.deepEqual(
    hits.map((h) => h.stepIndex),
    [0, 2, 3, 4, 5],
  );
  const lower = getTreePhrase(prepareTree({ ...tree, music: { ...music, octave: 0 } }));
  assert.ok(phrase.branches.every((branch, i) => branch.midi === lower.branches[i].midi + 12));
  assert.equal(hits[0].branch.midi, phrase.pitches[6]);
  assert.equal(
    branchCrossings([prepareTree({ ...tree, music: { ...music, level: 0 } })], 0, TOTAL_BEATS).length,
    0,
  );
});

test('Замена аккорда такта обновляет дерево и план курсора, явно выбранный аккорд остаётся', () => {
  const tree = INITIAL_TREES[0],
    trees = [tree];
  const score = { bars: { 2: { chord: 'F' } } };
  const first = getTreePhrase(tree);
  const before = branchCrossings(trees, 0, TOTAL_BEATS).map((h) => h.branch.midi);
  const after = branchCrossings(trees, 0, TOTAL_BEATS, undefined, score).map((h) => h.branch.midi);
  assert.equal(first.chord.name, 'Dm');
  assert.equal(getTreePhrase(tree, score).chord.name, 'F');
  assert.notDeepEqual(before, after);
  assert.deepEqual(
    after,
    getTreePhrase(tree, score).steps.map((s) => s.midi),
  );
  const fixed = prepareTree({ ...tree, music: { chord: 'C' } });
  assert.equal(getTreePhrase(fixed, score).chord.name, 'C');
  assert.deepEqual(
    branchCrossings(trees, 0, TOTAL_BEATS).map((h) => h.branch.midi),
    before,
  );
});

test('Три ноты на одной ветви имеют независимые длины и силу для курсора и руки', () => {
  const tree = prepareTree({
    id: 'thin-0',
    seed: 0,
    shape: 'random',
    width: 0.25,
    height: 0.35,
    density: 0.15,
    voice: 'bass',
    x: 0.3,
    y: 0.5,
  });
  const span = new Map([[tree.id, 0.6]]);
  const original = branchCrossings([tree], 0, TOTAL_BEATS, span);
  assert.equal(getTreePhrase(tree).branches.length, 1);
  const music = {
    stepDynamics: { 0: { duration: 8, level: 0.25 }, 1: { level: 0 } },
    limbDynamics: { 0: { duration: 0.05, level: 0.7 } },
  };
  const copy = prepareTree(JSON.parse(JSON.stringify({ ...tree, music })));
  const phrase = getTreePhrase(copy);
  assert.deepEqual(copy.music, music);
  assert.deepEqual(phrase.branches[0].dynamics, music.limbDynamics[0]);
  assert.equal(phrase.steps[2].branch.dynamics, undefined);
  const [first, third] = branchCrossings([copy], 0, TOTAL_BEATS, span);
  assert.equal(first.duration, 8);
  assert.equal(first.velocity, original[0].velocity * 0.25);
  assert.equal(first.beat, original[0].beat);
  assert.equal(third.stepIndex, 2);
  assert.equal(third.velocity, original[2].velocity);
  assert.equal(third.duration, original[2].duration);
  assert.equal(normalizeTreeMusic({ stepDynamics: { 0: { level: 1 }, 1: {} }, limbDynamics: {} }), undefined);
});

test('Старые деревья сохраняют прежнее представление, неверные ноты отсекаются при чтении', () => {
  const original = INITIAL_TREES[0];
  assert.equal(prepareTree(original).music, undefined);
  assert.equal(normalizeTreeMusic({ level: 1, octave: 0, decay: 1, steps: {}, limbs: {} }), undefined);
  for (const invalid of [
    null,
    { chord: '__proto__' },
    { steps: { 6: 1 } },
    { steps: { 0: 7 } },
    { limbs: { 48: 'rest' } },
    { stepDynamics: { 6: { duration: 1 } } },
    { limbDynamics: { 48: { level: 1 } } },
    { stepDynamics: { 0: { duration: 0.01 } } },
    { stepDynamics: { 0: { duration: 9 } } },
    { stepDynamics: { 0: { level: -1 } } },
    { stepDynamics: { 0: { level: NaN } } },
    { stepDynamics: { '00': {} } },
    { limbDynamics: { 0: { typo: true } } },
    { limbDynamics: { 0: null } },
    { level: -1 },
    { decay: 5 },
    { octave: 1.2 },
    { note: 4 },
  ]) {
    assert.equal(isValidTreeMusic(invalid), false);
    assert.equal(prepareTree({ ...original, music: invalid }).music, undefined);
  }
  const music = { level: 0, chord: 'B♭', octave: -2, steps: { 5: 'rest' }, limbs: { 47: 6 } };
  assert.deepEqual(prepareTree(JSON.parse(JSON.stringify({ ...original, music }))).music, music);
});
