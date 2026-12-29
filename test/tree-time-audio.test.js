import test from 'node:test';
import assert from 'node:assert/strict';
import { LandscapeAudio } from '../src/audio.js';
import { planCrossings } from '../src/branch-sound.js';
import { INITIAL_TREES } from '../src/garden.js';
import { TOTAL_BEATS } from '../src/score.js';

test('Сдвиг дерева на долю отменяет отложенный удар и переносит всю фразу без повторов', async (t) => {
  const engine = new LandscapeAudio();
  t.after(() => engine.dispose());
  engine.ctx = { state: 'running', currentTime: 0, close() {} };
  engine.mixer = {
    master: { gain: { cancelAndHoldAtTime() {}, setTargetAtTime() {} } },
    analyser: { getFloatTimeDomainData(samples) { samples.fill(0); } },
  };
  engine.trigger = () => {};
  engine.triggerMountain = () => {};
  const attacks = [];
  engine.triggerBranch = (tree, branch, time, velocity, manual, step) => {
    const note = {
      tree, time, step: step.stepIndex, cancelled: false,
      stop() { this.cancelled = true; },
    };
    attacks.push(note);
    engine.notes.add(note);
  };

  const tree = INITIAL_TREES[0];
  const trees = [tree];
  const treeSpans = new Map([[tree.id, 0.07]]);
  const original = planCrossings(trees, treeSpans);
  await engine.play({ trees, treeSpans, bpm: 80 });
  const timeAt = (beat) => engine.anchorTime + beat * 60 / engine.bpm;
  engine.ctx.currentTime = timeAt(original[0].beat) - 0.06;
  engine.tick();
  assert.equal(attacks.length, 1);
  assert.ok(attacks[0].time > engine.ctx.currentTime);

  const moved = { ...tree, x: tree.x + 1 / TOTAL_BEATS };
  engine.update({ trees: [moved] });
  assert.equal(attacks[0].cancelled, true);
  const end = timeAt(original.at(-1).beat + 1) + 0.1;
  for (; engine.ctx.currentTime < end; engine.ctx.currentTime += 0.027) engine.tick();
  const played = attacks.slice(1);
  assert.deepEqual(played.map((note) => note.step), original.map((hit) => hit.stepIndex));
  played.forEach((note, i) => {
    assert.equal(note.cancelled, false);
    assert.equal(note.tree.x, moved.x);
    assert.ok(Math.abs(note.time - timeAt(original[i].beat + 1)) < 1e-8);
  });
});
