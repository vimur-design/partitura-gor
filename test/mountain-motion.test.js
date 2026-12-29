import assert from 'node:assert/strict';
import test from 'node:test';
import { createMountainMotion } from '../src/mountain-motion.js';

function display() {
  let scale = 1;
  let next = null;
  const motion = createMountainMotion(
    (value) => {
      scale = value;
    },
    (callback) => {
      assert.equal(next, null);
      next = callback;
      return 1;
    },
    () => {
      next = null;
    },
  );
  return {
    ...motion,
    get scale() {
      return scale;
    },
    get active() {
      return next !== null;
    },
    frame(time) {
      const callback = next;
      next = null;
      callback?.(time);
    },
  };
}

test('Горы сглаживают удары баса одинаково при разной частоте кадров', () => {
  for (const fps of [10, 24, 30, 60, 120, 144]) {
    const screen = display();
    screen.follow(1, 0.45);
    for (let i = 0; i <= fps; i++) screen.frame((1000 * i) / fps);
    const peak = 1 + 0.045 * (1 - Math.exp(-1 / 0.52));
    assert.ok(Math.abs(screen.scale - peak) < 1e-6);
    screen.follow(0, 0.45);
    for (let i = 1; i <= fps; i++) screen.frame(1000 + (1000 * i) / fps);
    const tail = 1 + (peak - 1) * Math.exp(-1 / 0.95);
    assert.ok(Math.abs(screen.scale - tail) < 1e-6);
  }
});

test('Ползунок ограничивает амплитуду, ноль останавливает движение, тишина возвращает рельеф на место', () => {
  const screen = display();
  screen.follow(1, 0);
  assert.equal(screen.active, false);
  screen.follow(1, 0.45);
  for (let t = 0; t <= 5000; t += 20) screen.frame(t);
  assert.equal(screen.scale, 1.045);
  assert.equal(screen.active, false);
  screen.follow(0, 0.45);
  screen.frame(6000);
  screen.frame(6020);
  assert.ok(screen.scale > 1 && screen.scale < 1.045);
  for (let t = 6040; t < 13000; t += 20) screen.frame(t);
  assert.equal(screen.scale, 1);
  assert.equal(screen.active, false);
  screen.follow(1, 1);
  screen.frame(13500);
  screen.frame(13520);
  screen.frame(25000);
  assert.ok(screen.scale < 1.01);
  screen.follow(1, 0);
  assert.equal(screen.scale, 1);
  assert.equal(screen.active, false);
});
