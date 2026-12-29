import assert from 'node:assert/strict';
import test from 'node:test';
import { mountainProfile } from '../src/mountain-profile.js';
import { MOUNTAINS } from '../src/mountains.js';

test('Профиль плавно поднимается от подножия до единственного пика и спускается до нуля', () => {
  for (const { seed } of MOUNTAINS) {
    assert.equal(mountainProfile(seed, 0), 1);
    for (const side of [-1, 1]) {
      let last = 1;
      for (let i = 1; i <= 1024; i++) {
        const value = mountainProfile(seed, (side * i) / 1024);
        assert.ok(value >= 0 && value < last);
        last = value;
      }
      assert.equal(last, 0);
      assert.equal(mountainProfile(seed, side * 1.5), 0);
    }
  }
});

test('На вершине, у подножий и в точках стыка склонов нет разрывов и углов', () => {
  const h = 1e-6;
  for (const { seed } of MOUNTAINS) {
    for (let x = -1; x <= 1; x += 1 / 8) {
      const y = mountainProfile(seed, x);
      const left = (y - mountainProfile(seed, x - h)) / h;
      const right = (mountainProfile(seed, x + h) - y) / h;
      assert.ok(Math.abs(left - right) < 0.0001);
      if (x === 0 || Math.abs(x) === 1) assert.ok(Math.abs(left) < 0.0001);
    }
  }
});

test('У каждой горы свой воспроизводимый силуэт с разными западным и восточным склонами', () => {
  const profiles = new Set();
  for (const { seed } of MOUNTAINS) {
    const face = (side) => [0.1, 0.3, 0.5, 0.7, 0.9].map((x) => mountainProfile(seed, x * side));
    const west = face(-1);
    const east = face(1);
    assert.notDeepEqual(west, east);
    assert.deepEqual(west, face(-1));
    profiles.add(JSON.stringify([west, east]));
  }
  assert.equal(profiles.size, MOUNTAINS.length);
});
