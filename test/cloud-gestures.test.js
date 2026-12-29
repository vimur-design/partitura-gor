import test from 'node:test';
import assert from 'node:assert/strict';
import { readGarden } from '../src/garden.js';
import { cloudPositions, cloudScore, cloudY } from '../src/cloud-score.js';
import { changeCloud, cloudTarget, dragCloud, pitchAt, placeCloud } from '../src/cloud-gestures.js';
import { parseGrove, serializeGrove } from '../src/grove-file.js';
import { mountainScore } from '../src/mountain-sound.js';
import { normalizeSound } from '../src/sound-settings.js';
import { TOTAL_BEATS } from '../src/score.js';

const garden = readGarden();
const edited = (cloudEdits, lap = 0) => cloudScore({ ...garden, lap, cloudEdits });
const original = cloudPositions(edited());
const drag = (point, dx, dy, resize = false) => dragCloud(point, dx, dy, 1200, 150, resize);

test('Добавление тучи учитывает октаву тембра и обе границы панорамы', () => {
  for (let midi = 0; midi <= 127; midi++) assert.equal(pitchAt(cloudY(midi)), midi);
  const note = placeCloud(0.249, cloudY(61), 'harp', 2);
  assert.deepEqual(note, { voice: 'harp', midi: 37, beat: 30, duration: 1 });
  assert.equal(placeCloud(-1, 0.5, 'strings', 0).beat, 0);
  assert.equal(placeCloud(1, 0.5, 'bass', 0).beat, TOTAL_BEATS - 0.5);
  const id = 'a:73ed069a-235e-4472-82dd-4de90ab4bee6';
  const sound = normalizeSound({ voices: { harp: { octave: 2 } } });
  const [point] = cloudPositions(cloudScore({ ...garden, sound, cloudEdits: { [id]: note } })
    .filter((p) => p.id === id));
  assert.equal(point.midi, 61);
  assert.ok(point.storm);
  assert.deepEqual(changeCloud({ [id]: note }, point, null), {});
});

test('Точный перенос тучи не меняет другие ноты ни на первом, ни на втором круге', () => {
  for (const source of ['tree', 'score']) {
    const point = original.find((p) => p.source === source && p.members.length === 1 && p.beat < 90);
    const moved = drag(point, 100, 1);
    assert.equal(moved.midi, point.midi);
    assert.equal(moved.duration, point.duration);
    assert.ok(Math.abs(moved.beat - point.beat - 10) < 0.026);
    const changes = changeCloud(undefined, point, moved);
    const restored = parseGrove(serializeGrove({ ...garden, cloudEdits: changes }));
    for (const lap of [0, 1]) {
      const others = (notes) => notes.filter((event) => event.id !== point.id);
      const after = edited(restored.cloudEdits, lap);
      assert.deepEqual(others(after), others(edited(undefined, lap)));
      const matches = after.filter((e) => e.id === point.id);
      assert.equal(matches.length, 1);
      assert.equal(matches[0].beat, moved.beat);
    }
  }
});

test('В унисоне с горой туча контрабаса сохраняет свою длину и редактируется независимо', () => {
  const peak = mountainScore(garden.mountains).get('west');
  const { id } = edited().find((e) => e.source === 'tree' && e.voice === 'bass');
  const note = { beat: peak.beat, midi: peak.midi, duration: 0.5 };
  const edits = { [id]: note };
  const point = cloudPositions(edited(edits)).find((p) => p.beat === peak.beat && p.midi === peak.midi);
  assert.deepEqual(point.members.map((e) => e.id), [id]);
  assert.equal(point.duration, note.duration);
  const target = cloudTarget(point, { beat: 12, midi: 42, duration: 1 });
  assert.deepEqual(changeCloud(edits, point, target), { [id]: { beat: 12, midi: 42, duration: 1 } });
  assert.deepEqual(changeCloud(edits, point, null), { [id]: null });
});

test('Вертикальный жест и маркер длины оставляют дробное время ветви без округления', () => {
  const point = original.find((p) => p.source === 'tree' && p.x < 0.6);
  const up = drag(point, 1, -21);
  assert.equal(up.beat, point.beat);
  assert.equal(up.midi, point.midi + 12);
  const resize = drag(up, 15, 17, true);
  assert.ok(Math.abs(resize.duration - up.duration - 1.5) < 0.026);
  assert.equal(resize.beat, point.beat);
  assert.equal(resize.midi, up.midi);
  assert.equal(drag(up, -200, 0, true).duration, 0.05);
  assert.equal(drag(up, 200, 0, true).duration, 16);
  assert.equal(drag({ ...up, x: 0.95 }, -200, 0, true).duration, 16);
});

test('Общая туча переносит унисон и сохраняет разные длительности до правки ширины', () => {
  const note = (midi, duration) => ({ midi, duration, velocity: 0.8 });
  const voices = { harp: { 0: [note(60, 1)] }, strings: { 0: [note(72, 2)] } };
  const score = { bars: { 1: { voices } } };
  const sound = normalizeSound({ voices: { harp: { octave: 1 } } });
  const sky = (cloudEdits) => cloudPositions(cloudScore({ ...garden, trees: [], score, sound, cloudEdits }));
  const [point] = sky();
  assert.equal(point.members.length, 2);
  const moved = changeCloud(undefined, point, cloudTarget(point, { beat: 60, midi: 73 }));
  const [p] = sky(moved);
  assert.equal(p.x, 0.5);
  assert.deepEqual(p.members.map((n) => [n.midi, n.duration]), [[73, 2], [73, 1]]);
  assert.deepEqual(sky(changeCloud(moved, p, null)), []);
  assert.equal(changeCloud(moved, p, p), moved);
});
