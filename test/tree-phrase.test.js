import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_TREES } from '../src/garden.js';
import { getTreePhrase } from '../src/tree-phrase.js';
import { chordAtProgress, TOTAL_BEATS } from '../src/score.js';
import { branchCrossings } from '../src/branch-sound.js';
import { getTreeBranches, prepareTree } from '../src/branches.js';
import { LandscapeAudio } from '../src/audio.js';

test('У ручных и автоматических нот один аккорд и одна карта ветвей', () => {
  for (const tree of INITIAL_TREES) {
    const phrase = getTreePhrase(tree),
      original = getTreeBranches(tree);
    assert.deepEqual(
      phrase.branches.map((b) => b.id),
      original.branches.map((b) => b.id),
    );
    assert.deepEqual(phrase.chord, chordAtProgress(tree.x));
    for (const branch of phrase.branches) {
      assert.ok(phrase.chord.pitchClasses.includes(branch.midi % 12));
      assert.equal(branch.frequency, 440 * 2 ** ((branch.midi - 69) / 12));
    }
    assert.deepEqual(new Set(phrase.steps.map((s) => s.midi % 12)), new Set(phrase.chord.pitchClasses));
    assert.ok(phrase.steps.every((step, i) => !i || step.position > phrase.steps[i - 1].position));
    for (const step of phrase.steps)
      assert.equal(phrase.branches.find((b) => b.id === step.branchId).midi, step.midi);
  }
  assert.notEqual(
    getTreePhrase({ ...INITIAL_TREES[0], x: 0.08 }).chord.name,
    getTreePhrase(INITIAL_TREES[0]).chord.name,
  );
});

test('Одинокая ветвь поёт три ступени трезвучия при проходе курсора', () => {
  const thin = prepareTree({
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
  const phrase = getTreePhrase(thin);
  assert.equal(phrase.branches.length, 1);
  assert.equal(phrase.steps.length, 3);
  assert.equal(new Set(phrase.steps.map((s) => s.midi)).size, 3);
  assert.ok(phrase.steps.every((s) => s.branchId === phrase.branches[0].id));
  assert.ok(phrase.steps.at(-1).position > phrase.steps[0].position);
});

test('При наложении 128 деревьев одинаковые атаки делят резонатор, у каждой ветви остаётся свой сигнал', async (t) => {
  const dense = Array.from({ length: 128 }, (_, i) =>
    prepareTree({
      ...INITIAL_TREES[i % INITIAL_TREES.length],
      id: `dense-${i}`,
      x: 0,
      y: 0.52,
      seed: i,
      density: 1,
    }),
  );
  const steps = branchCrossings(dense, 0, TOTAL_BEATS);
  assert.equal(new Set(steps.map((s) => s.tree.id)).size, dense.length);
  assert.ok(steps.filter((s) => s.resonate).length < steps.length / 4);
  assert.ok(
    branchCrossings(INITIAL_TREES, 0, TOTAL_BEATS).every((s) => s.resonate && s.maxResonanceSeconds === 6),
  );
  const silent = steps.find((s) => !s.melody && !s.resonate);
  assert.ok(silent);
  const engine = new LandscapeAudio();
  t.after(() => engine.dispose());
  engine.ctx = { currentTime: 0, state: 'closed' };
  engine.mixer = { channels: {}, master: { gain: { cancelAndHoldAtTime() {}, setTargetAtTime() {} } } };
  const notifications = [];
  engine.subscribeStrikes((e) => notifications.push(e));
  engine.triggerBranch(silent.tree, silent.branch, 0, silent.velocity, false, silent);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].treeId, silent.tree.id);
  assert.equal(notifications[0].stepIndex, silent.stepIndex);
  assert.equal(engine.notes.size, 0);
});

test('Изменение ширины сцены не повторяет прошедшую ноту, явный переход разрешает её сыграть снова', async (t) => {
  const tree = INITIAL_TREES[0],
    trees = [tree];
  const engine = new LandscapeAudio();
  t.after(() => engine.dispose());
  const hits = [];
  const parameter = { cancelAndHoldAtTime() {}, setTargetAtTime() {} };
  engine.ctx = {
    state: 'running',
    currentTime: 0,
    close() {
      this.state = 'closed';
    },
  };
  engine.mixer = {
    master: { gain: parameter },
    analyser: {
      getFloatTimeDomainData(a) {
        a.fill(0);
      },
    },
  };
  engine.trigger = () => {};
  engine.triggerMountain = () => {};
  engine.triggerBranch = (tree, branch, when, velocity, manual, step) =>
    hits.push({ when, step: step.stepIndex });
  const spans = new Map([[tree.id, 0.07]]);
  engine.update({ treeSpans: spans });
  await engine.play({ trees, bpm: 120 });
  const first = branchCrossings(trees, 0, TOTAL_BEATS, spans)[0];
  engine.ctx.currentTime = 0.025 + first.beat * 0.5 - 0.02;
  engine.tick();
  assert.deepEqual(
    hits.map((h) => h.step),
    [0],
  );
  engine.ctx.currentTime = hits[0].when + 0.01;
  const narrow = new Map([[tree.id, 0.035]]);
  engine.update({ treeSpans: narrow });
  const shifted = branchCrossings(trees, 0, TOTAL_BEATS, narrow)[0];
  engine.ctx.currentTime = 0.025 + shifted.beat * 0.5 - 0.02;
  engine.tick();
  assert.deepEqual(
    hits.map((h) => h.step),
    [0],
  );
  engine.seek(0);
  engine.ctx.currentTime = engine.anchorTime + shifted.beat * 0.5 - 0.02;
  engine.tick();
  assert.deepEqual(
    hits.map((h) => h.step),
    [0, 0],
  );
  engine.ctx.currentTime = hits[1].when + 0.01;
  const transplanted = [{ ...tree, x: 0.7 }];
  engine.update({ trees: transplanted });
  const moved = branchCrossings(transplanted, 0, TOTAL_BEATS, narrow)[0];
  engine.ctx.currentTime = engine.anchorTime + moved.beat * 0.5 - 0.02;
  engine.tick();
  assert.deepEqual(hits.map((h) => h.step), [0, 0, 0], 'После пересадки дерево играет на новом месте');
});
