import test from 'node:test';
import assert from 'node:assert/strict';
import { LandscapeAudio } from '../src/audio.js';
import { renderBranchInto, branchCrossings } from '../src/branch-sound.js';
import { getTreeBranches, prepareTree } from '../src/branches.js';
import { notesAt, TOTAL_BEATS } from '../src/score.js';
import { getTreePhrase, treeSvgHeight } from '../src/tree-phrase.js';

const tree = prepareTree({ id: 'fir', x: 0.25, y: 0.5, voice: 'bass' });

test('Частота и время затухания определяют звук отдельной ветви', () => {
  const rate = 24000;
  function ring(frequency, decay) {
    const data = new Float32Array(rate);
    renderBranchInto(data, rate, { frequency, decay });
    assert.ok(data.every(Number.isFinite));
    const tail = data.subarray(rate / 10, rate / 2);
    const periods = tail.reduce((count, value, i) => count + (value > 0 && tail[i - 1] <= 0), 0);
    assert.ok(Math.abs(periods / 0.4 - frequency) < 4);
    return tail.slice(-500).reduce((sum, n) => sum + n * n, 0);
  }
  assert.ok(ring(440, 1.5) > 10 * ring(440, 0.3));
  ring(220, 1);
});

test('Курсор перебирает ноты внутри экранной кроны по порядку без повторных атак на стыках', () => {
  const trees = [tree];
  const spans = new Map([[tree.id, 0.15]]);
  const phrase = getTreePhrase(tree);
  const hits = branchCrossings(trees, 0, TOTAL_BEATS, spans);
  assert.ok(hits.length >= 3 && hits.length <= 6);
  assert.deepEqual(
    hits.map((h) => h.branch.midi),
    phrase.steps.map((s) => s.midi),
  );
  const projected = phrase.steps.map((step) => (tree.x + (step.position - 0.5) * 0.15) * TOTAL_BEATS);
  assert.ok(hits.every((hit, i) => Math.abs(hit.beat - projected[i]) < 1e-8));
  for (const hit of hits) {
    assert.ok(!branchCrossings(trees, hit.beat - 0.0001, hit.beat, spans).length);
    assert.equal(branchCrossings(trees, hit.beat, hit.beat + 0.0001, spans).length, 1);
  }
  const next = branchCrossings(trees, TOTAL_BEATS, 2 * TOTAL_BEATS, spans);
  assert.ok(next.every((hit, i) => Math.abs(hit.beat - hits[i].beat - TOTAL_BEATS) < 1e-8));
  assert.equal(branchCrossings([{ ...tree, muted: true }], 0, 2 * TOTAL_BEATS, spans).length, 0);
  assert.deepEqual(notesAt(0, [{ ...tree, muted: true }]), []);
});

test('Кроны по обеим кромкам сохраняют интервал между нотами и не звучат с другой стороны экрана', () => {
  for (const x of [0, 0.001, 0.999, 1]) {
    const edge = { ...tree, x };
    const hits = branchCrossings([edge], 0, TOTAL_BEATS, new Map([[edge.id, 0.22]]));
    assert.equal(hits.length, getTreePhrase(edge).steps.length);
    assert.ok(
      hits.every(
        (h, i) =>
          h.beat >= 0 &&
          h.beat < TOTAL_BEATS &&
          Math.abs(h.beat / TOTAL_BEATS - x) < 0.12 &&
          (!i || h.beat > hits[i - 1].beat),
      ),
    );
  }
});

test('Референсная панорама и автономный рендер используют одинаковые позиции нот', () => {
  const sizes = new Map([[tree.id, (treeSvgHeight(tree.y) * 0.85) / 1200]]);
  assert.deepEqual(branchCrossings([tree], 0, TOTAL_BEATS, sizes), branchCrossings([tree], 0, TOTAL_BEATS));
});

test('Односторонняя узкая крона у края использует видимую часть ствола для трёх раздельных нот', () => {
  const tree = prepareTree({
    id: 't149',
    voice: 'strings',
    seed: 149,
    shape: 'random',
    density: 1,
    width: 0.25,
    height: 0.35,
    x: 0,
    y: 0.2,
  });
  const hits = branchCrossings([tree], 0, TOTAL_BEATS);
  assert.ok(getTreePhrase(tree).steps.every((step) => step.position < 0.5));
  assert.equal(hits.length, 3);
  assert.ok(hits.every((hit, i) => !i || (hit.beat - hits[i - 1].beat) * 0.75 > 0.03));
});

test('Одна крона звучит отрывисто в развитии, ярче в кульминации и тише перед сменой частей', () => {
  function crossing(beat) {
    const span = 0.035;
    const start = getTreePhrase(tree).steps[0].position;
    const x = beat / TOTAL_BEATS - (start - 0.5) * span;
    const [hit] = branchCrossings([{ ...tree, x }], 0, TOTAL_BEATS, new Map([[tree.id, span]]));
    assert.ok(Math.abs(hit.beat - beat) < 1e-8);
    return hit;
  }
  const opening = crossing(10);
  const walk = crossing(31);
  const summit = crossing(81);
  const coda = crossing(110);
  assert.ok(walk.duration < opening.duration && walk.duration < summit.duration);
  assert.ok(walk.velocity > opening.velocity && summit.velocity > walk.velocity);
  assert.ok(coda.duration > summit.duration && coda.velocity < walk.velocity);
  for (const boundary of [24, 56, 96, TOTAL_BEATS]) {
    assert.ok(crossing(boundary - 0.5).velocity < 0.2 * crossing(boundary - 4).velocity);
  }
});

test('Ручной удар проверяет актуальность кроны и микшер; удаление и заглушение гасят звон', async () => {
  const audio = new LandscapeAudio();
  const hits = [];
  audio.prepare = async () => true;
  const gain = { cancelAndHoldAtTime() {}, setTargetAtTime() {} };
  audio.ctx = { currentTime: 0, state: 'running' };
  audio.mixer = { master: { gain }, channels: { bass: { gain } } };
  audio.triggerBranch = (tree, branch, time, velocity, manual) =>
    hits.push({ tree, branch, time, velocity, manual });
  audio.update({ trees: [tree] });
  const limb = getTreeBranches(tree).branches[0];
  assert.equal(await audio.strikeBranch(tree, limb), true);
  assert.equal(hits[0].manual, true);
  assert.equal(hits[0].branch.id, limb.id);
  assert.equal(hits[0].branch.midi, getTreePhrase(tree).branches[0].midi);
  assert.ok(getTreePhrase(tree).chord.pitchClasses.includes(hits[0].branch.midi % 12));
  audio.update({ levels: { bass: 0 } });
  assert.equal(await audio.strikeBranch(tree, limb), false);
  audio.update({ levels: { bass: 1 }, trees: [{ ...tree, seed: tree.seed + 1 }] });
  assert.equal(await audio.strikeBranch(tree, limb), false);
  for (const remaining of [[{ ...tree, muted: true }], []]) {
    audio.update({ trees: [tree] });
    let stopped = false;
    audio.notes.add({
      tree,
      time: 0,
      stop() {
        stopped = true;
      },
    });
    audio.update({ trees: remaining });
    assert.equal(stopped, true);
    assert.equal(await audio.strikeBranch(tree, limb), false);
  }
});
