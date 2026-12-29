import { MOUNTAIN_HEIGHT, MOUNTAIN_WIDTH } from './mountains.js';
import { TOTAL_BEATS } from './score.js';
import { treeSvgHeight } from './tree-phrase.js';

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const plantingX = (x) => clamp(x, 0.012, 0.988);

export function projection(width, height) {
  const scale = height / MOUNTAIN_HEIGHT;
  const sx = Math.max(scale, width / MOUNTAIN_WIDTH);
  return { sx, sy: scale, left: (MOUNTAIN_WIDTH - width / sx) * 0.57 };
}

export function bankY(x) {
  return 251 + 15 * Math.sin(x / 147 - 1.1) + 8 * Math.sin(x / 72 + 0.4);
}

function depthRange(x, size) {
  const { sx, sy, left } = projection(size.width, size.height);
  const worldX = left + (x * size.width) / sx;
  const back = (bankY(worldX) + 2) * sy;
  return [back, size.height - 4 - back];
}

export function placement(x, y, size) {
  const [back, range] = depthRange(x, size);
  return { left: x * size.width, top: back + range * y };
}

export function groundPoint(px, py, size) {
  const x = plantingX(px / size.width);
  const [back, range] = depthRange(x, size);
  return { x, y: clamp((py - back) / range) };
}

export const treeSpan = (y, size) => (treeSvgHeight(y, size.height) * 0.85) / size.width;

function shiftX(x, delta) {
  return clamp(x + delta, Math.min(x, plantingX(0)), Math.max(x, plantingX(1)));
}

export function stepTreeX(x, direction, fine) {
  return shiftX(x, direction * (fine ? 0.1 : 1) / TOTAL_BEATS);
}

export const TREE_DRAG_THRESHOLD = 5;

export function dragTreePosition(tree, dx, dy, size) {
  const x = Math.abs(dx) < TREE_DRAG_THRESHOLD ? tree.x : shiftX(tree.x, dx / size.width);
  if (Math.abs(dy) < Math.max(TREE_DRAG_THRESHOLD, Math.abs(dx) * 0.15)) return { x, y: tree.y };
  const { top } = placement(tree.x, tree.y, size);
  const [back, range] = depthRange(x, size);
  return { x, y: clamp((top + dy - back) / range) };
}
