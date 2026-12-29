import assert from 'node:assert/strict';
import test from 'node:test';
import { chordAtProgress } from '../src/score.js';
import {
  DEFAULT_MOUNTAINS,
  MOUNTAINS,
  MOUNTAIN_WIDTH,
  MOUNTAIN_BOUNDS,
  mountainsFor,
  normalizeMountains,
  mountainProjection,
} from '../src/mountains.js';

test('Перемещение вершины меняет позицию ноты и силуэт, сохраняя подножие и исходную панораму', () => {
  assert.deepEqual(mountainsFor(DEFAULT_MOUNTAINS), MOUNTAINS);
  const old = MOUNTAINS.find((peak) => peak.id === 'white');
  const white = { x: 360, y: 118, midi: 45, level: 0.51, duration: 2 };
  const profile = normalizeMountains({ white }, { strict: true });
  assert.deepEqual(profile.white, white);
  assert.deepEqual(normalizeMountains(profile, { strict: true }), profile);
  const peaks = mountainsFor(profile);
  const moved = peaks.find((peak) => peak.id === 'white');
  assert.equal(moved.progress, white.x / MOUNTAIN_WIDTH);
  assert.equal(moved.y, white.y);
  assert.equal(moved.midi, white.midi);
  assert.equal(moved.level, white.level);
  assert.equal(moved.height + moved.y, old.height + old.y);
  assert.deepEqual(peaks.map((p) => p.id), MOUNTAINS.map((p) => p.id));
  const fullLayout = mountainsFor(Object.fromEntries(peaks.map((p) => [p.id, p])));
  assert.ok(fullLayout.every((p, index) => index === 0 || p.y >= fullLayout[index - 1].y));
  assert.equal(old.x, 283);
});

test('Положение требует двух координат в пределах сцены и свободного места между вершинами', () => {
  const limit = MOUNTAINS.find(({ id }) => id === 'silver').x - MOUNTAIN_BOUNDS.manualGap;
  for (const white of [
    { x: 310 },
    { y: 110 },
    { x: '310', y: 110 },
    { x: 43, y: 110 },
    { x: 1157, y: 110 },
    { x: 310, y: 35 },
    { x: 310, y: 175 },
    { x: 452, y: 110 },
    { x: limit + 1, y: 110 },
  ]) {
    assert.throws(() => normalizeMountains({ white }, { strict: true }));
    const recovered = normalizeMountains({ white: { ...white, midi: 45 } });
    assert.deepEqual(recovered.white, { ...DEFAULT_MOUNTAINS.white, midi: 45 });
  }
  const boundary = { x: limit, y: 36 };
  assert.equal(normalizeMountains({ white: boundary }, { strict: true }).white.x, boundary.x);
});

test('Каждая из 13 вершин имеет отдельную точку на партитуре и свою басовую ноту', () => {
  assert.equal(MOUNTAINS.length, 13);
  assert.equal(new Set(MOUNTAINS.map(({ id }) => id)).size, 13);
  assert.equal(new Set(MOUNTAINS.map(({ name }) => name)).size, 13);
  assert.equal(new Set(MOUNTAINS.map(({ progress }) => progress)).size, 13);
  for (const peak of MOUNTAINS) {
    assert.equal(peak.progress, peak.x / MOUNTAIN_WIDTH);
    assert.ok(peak.progress > 0 && peak.progress < 1);
    assert.ok(chordAtProgress(peak.progress).pitchClasses.includes(peak.midi % 12));
    assert.ok(peak.level > 0 && peak.level <= 1 && peak.midi >= 24 && peak.midi < 60);
  }
});

test('На телефоне и десктопе каждая вершина находится на пути курсора и доступна внутри панорамы', () => {
  for (const [width, height] of [
    [258, 280],
    [352, 320],
    [748, 300],
    [1280, 420],
  ]) {
    const { sx, sy, offsetY } = mountainProjection(width, height);
    for (const { x, y, progress } of MOUNTAINS) {
      const top = y * sy + offsetY;
      assert.ok(Math.abs(x * sx - width * progress) < 1e-9);
      assert.ok(x * sx > 9 && x * sx < width - 9 && top > 15 && top < height * 0.6);
    }
  }
});

test('Настройки каждой горы сохраняют тишину и крайние ноты, для прежних рощ подставляется исходный хребет', () => {
  assert.deepEqual(normalizeMountains(undefined, { strict: true }), DEFAULT_MOUNTAINS);
  const patch = { west: { midi: 24, level: 0, duration: 0.05 }, east: { midi: 59 } };
  const result = normalizeMountains(patch, { strict: true });
  assert.deepEqual(result.west, patch.west);
  assert.deepEqual(result.east, { ...DEFAULT_MOUNTAINS.east, midi: 59 });
  assert.deepEqual(result.mist, DEFAULT_MOUNTAINS.mist);
  assert.equal(result.east.duration, 1.4);
  const long = normalizeMountains({ ...result, east: { ...result.east, duration: 8 } }, { strict: true });
  assert.equal(long.east.duration, 8);
  assert.equal(long.west.duration, 0.05);
  assert.deepEqual(normalizeMountains(result, { strict: true }), result);
  for (const invalid of [
    1,
    null,
    [],
    { unknown: { midi: 32 } },
    { west: { volume: 0.4 } },
    { west: { midi: 60 } },
    { west: { midi: 22 } },
    { west: { level: 1.1 } },
    { west: { level: '0.1' } },
    { west: { duration: 0 } },
    { west: { duration: 8.05 } },
    { west: { duration: '1.4' } },
  ]) {
    assert.throws(() => normalizeMountains(invalid, { strict: true }));
  }
  assert.deepEqual(normalizeMountains({ west: { midi: 14, level: 0, duration: NaN } }).west, {
    ...DEFAULT_MOUNTAINS.west,
    level: 0,
  });
});
