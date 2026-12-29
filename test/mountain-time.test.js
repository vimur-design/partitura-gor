import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MOUNTAINS, MOUNTAINS, MOUNTAIN_BOUNDS, MOUNTAIN_WIDTH, mountainsFor,
  moveSummit, normalizeMountains, summitX, peakTime,
} from '../src/mountains.js';
import { mountainScore, mountainGain } from '../src/mountain-sound.js';
import { readGarden } from '../src/garden.js';
import { generateLandscape } from '../src/generate-landscape.js';
import { parseGrove, serializeGrove } from '../src/grove-file.js';
import { startSession, editSession } from '../src/grove-session.js';
import { chordAtProgress, TOTAL_BEATS } from '../src/score.js';

const { manualGap, minX, maxX } = MOUNTAIN_BOUNDS;

test('Перенос в другой такт сдвигает пик баса, сохраняя заданную ноту, форму и громкость', () => {
  const before = { ...DEFAULT_MOUNTAINS, white: { midi: 43, level: 0.63, duration: 1.25 } };
  const next = moveSummit(before, 'white', { x: 360 });
  const original = mountainScore(before).get('white');
  const peak = mountainScore(next).get('white');
  assert.notEqual(chordAtProgress(original.progress), chordAtProgress(peak.progress));
  assert.deepEqual(next.white, { ...before.white, x: 360, y: original.y });
  assert.equal(peak.width, original.width);
  assert.equal(peak.velocity, original.velocity);
  assert.equal(peak.beat, 36);
  assert.equal(mountainGain(peak, 36), 1);
  assert.equal(peakTime(peak.progress, 80), '0:27,00');
  assert.equal(peakTime(peak.progress, 120), '0:18,00');
  assert.equal(peakTime(peak.progress, 60), '0:36,00');
  assert.equal(peakTime(54 / MOUNTAIN_WIDTH, 80), '0:04,05');
  assert.equal(peakTime(1100 / MOUNTAIN_WIDTH, 80), '1:22,50');
  assert.equal(moveSummit(next, 'white', { x: 360 }), next);
  for (const { id } of MOUNTAINS) if (id !== 'white') assert.equal(next[id], before[id]);
});

test('Каждая вершина перемещается по обе стороны, проходит мимо соседей и остаётся в пределах карты', () => {
  const peaks = mountainsFor(DEFAULT_MOUNTAINS);
  for (const { id, x } of peaks) {
    for (const sign of [-1, 1]) {
      assert.equal(summitX(peaks, id, x + sign, sign), x + sign);
      const edge = moveSummit(DEFAULT_MOUNTAINS, id, { x: x + sign * 5000 });
      const moved = edge[id].x;
      assert.ok(moved >= minX && moved <= maxX);
      assert.ok((moved - x) * sign > 0);
      assert.deepEqual(normalizeMountains(edge, { strict: true }), edge);
    }
  }
  const crossed = moveSummit(DEFAULT_MOUNTAINS, 'west', { x: 205 });
  assert.equal(crossed.west.x, 205);
  assert.deepEqual([...mountainScore(crossed).keys()].slice(0, 3), ['mist', 'pine', 'west']);
  const diagonal = moveSummit(DEFAULT_MOUNTAINS, 'west', { x: 205, y: 95 });
  assert.equal(diagonal.west.y, 95);
  assert.ok(diagonal.west.midi > crossed.west.midi);
  assert.ok(chordAtProgress(205 / MOUNTAIN_WIDTH).pitchClasses.includes(diagonal.west.midi % 12));
});

test('Ручной зазор у соседней метки сохраняется в JSON и автосохранении, отмена возвращает рощу', () => {
  const garden = readGarden();
  const start = startSession(garden);
  const mountains = moveSummit(garden.mountains, 'west', { x: 95 });
  assert.equal(mountains.west.x, 97 - manualGap);
  assert.deepEqual(normalizeMountains(mountains), mountains);
  const edited = editSession(start, { type: 'landscape', changes: { mountains } });
  const saved = serializeGrove(edited.garden);
  assert.deepEqual(parseGrove(saved).mountains, mountains);
  assert.deepEqual(editSession(edited, { type: 'undo' }), start);
  const next = summitX(mountainsFor(mountains), 'west', mountains.west.x + 1, 1);
  assert.equal(next, 97 + manualGap);
});

test('Даже в плотных сгенерированных рощах выбирается ближайшее свободное место без сдвига соседей', () => {
  let seed = 881;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const garden = readGarden();
  for (let i = 0; i < 12; i++) {
    const { mountains } = generateLandscape(garden, 'mountains', random);
    for (const { id } of MOUNTAINS) {
      const x = Math.round(random() * MOUNTAIN_WIDTH);
      const moved = moveSummit(mountains, id, { x });
      const positions = mountainsFor(moved);
      const peak = positions.find((p) => p.id === id);
      const free = (n) => positions.every((p) => p.id === id || Math.abs(n - p.x) >= manualGap);
      assert.ok(free(peak.x));
      for (let n = minX; n <= maxX; n++) {
        if (Math.abs(n - x) < Math.abs(peak.x - x)) assert.ok(!free(n));
      }
      assert.deepEqual(normalizeMountains(moved, { strict: true }), moved);
      const item = mountainScore(moved).get(id);
      assert.equal(item.beat, (peak.x / MOUNTAIN_WIDTH) * TOTAL_BEATS);
      assert.ok(item.start < item.beat && item.beat < item.end);
    }
  }
});
