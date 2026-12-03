import { normalizeTreeMusic } from './tree-music.js';
import { shapeCrown } from './crown-layout.js';
import { decodeCrown, growthKey, packModuleOneCrown, MAX_LIMBS, MAX_SEGMENTS } from './crown-snapshot.js';

const shape = (label, preset) => Object.freeze({ label, preset: preset && Object.freeze(preset) });
export const SHAPES = Object.freeze({
  shape1: shape('Дерево 1', [34, 0.711024, 0, 0.362205, 0.446457, 0, -0.598425, 0.154724, 3, 48]),
  shape2: shape('Дерево 2', [83, 0.711024, 0, 0, 0.798031, 0, 0, 0.117323, 2, 33]),
  shape3: shape('Дерево 3', [200, 0.929134, 0, 0, 0.282677, 0, 0, 0.05748, 350, 48]),
  shape4: shape('Дерево 4', [190, 0.740945, 0, 0.472441, 0.199606, 0, -0.4, 0.207087, 2, 17]),
  shape5: shape('Дерево 5', [27, 0.773228, 0, 0, 0.75315, 0, 0, 0.28189, 2, 34]),
  random: shape('Случайная форма', null),
});
const MAX_GROWTH_STEPS = 2048;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export const TREE_RANGES = {
  height: { min: 0.35, max: 1, step: 0.01 },
  width: { min: 0.25, max: 1, step: 0.01 },
  density: { min: 0.15, max: 1, step: 0.01 },
};
const speciesShape = { bass: 'shape4', strings: 'shape5', flute: 'shape1', harp: 'shape2' };

function dimension(n, fallback, { min, max }) {
  return Number.isFinite(n) ? clamp(n, min, max) : fallback;
}

export function prepareTree(tree) {
  const { id, x, y, voice } = tree;
  const prepared = {
    id,
    x,
    y,
    voice,
    seed:
      Number.isInteger(tree.seed) && tree.seed >= 0 && tree.seed <= 0xffffffff
        ? tree.seed
        : hash('valley/crown/' + id),
    shape: Object.hasOwn(SHAPES, tree.shape) ? tree.shape : (speciesShape[voice] ?? 'shape5'),
    height: dimension(tree.height, 0.8, TREE_RANGES.height),
    width: dimension(tree.width, 0.75, TREE_RANGES.width),
    density: dimension(tree.density, 0.55, TREE_RANGES.density),
    muted: tree.muted === true,
    ...(Number.isFinite(tree.growthX) && tree.growthX >= 0 && tree.growthX <= 1
      ? { growthX: tree.growthX }
      : {}),
  };
  const music = normalizeTreeMusic(tree.music);
  if (music) prepared.music = music;
  if (tree.crown && tree.crown.key === growthKey(prepared)) {
    decodeCrown(tree.crown);
    prepared.crown = tree.crown;
  }
  return prepared;
}

export function regrowTree(tree) {
  const previous = prepareTree(tree);
  const next = Math.floor(Math.random() * 0x100000000);
  return prepareTree({ ...previous, seed: next === previous.seed ? (next + 1) >>> 0 : next });
}

function hash(value) {
  let h = 2166136261;
  for (const char of String(value)) {
    h ^= char.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function unit(x, y) {
  const magnitude = Math.hypot(x, y);
  return magnitude && magnitude !== 1 ? { x: x / magnitude, y: y / magnitude } : { x, y };
}
function randomPreset(random) {
  const u = Array.from({ length: 10 }, () => Math.floor(random() * 1000) * 0.001);
  return [
    Math.trunc(5 + u[0] * 195),
    0.1 + 0.9 * u[1] ** 0.6,
    u[2] * 1.2 - 0.6,
    u[3] * 1.2 - 0.6,
    0.05 + 0.75 * u[4],
    u[5] * 0.8 - 0.4,
    u[6] * 0.8 - 0.4,
    0.05 + 0.15 * u[7],
    Math.trunc(2 + 68 * u[8] ** 7),
    Math.trunc(3 + 37 * u[9]),
  ];
}

function growGeometry(tree) {
  const random = randomGenerator(tree.seed ^ hash(tree.id));
  const [
    leafCount,
    maxDistance,
    leafX,
    leafY,
    leafRadius,
    rootX,
    rootY,
    rootRadius,
    minLength,
    presetMaximum,
  ] = SHAPES[tree.shape].preset ?? randomPreset(random);
  const nleaves = Math.max(1, Math.round((leafCount * tree.density) / 0.55));
  const sx = tree.width / 0.75,
    sy = tree.height / 0.8;
  const originX = tree.growthX === undefined ? 0 : (tree.growthX - 0.5) * 2;
  const randomPoint = (x, y, radius) => ({
    x: clamp((x + (random() * 2 - 1) * radius) * sx + originX, -1, 1),
    y: clamp((y + (random() * 2 - 1) * radius) * sy, -1, 1),
  });
  const start = randomPoint(rootX, rootY, rootRadius);
  let leaves = Array.from({ length: nleaves }, () => randomPoint(leafX, leafY, leafRadius));
  const step = 0.032,
    killDistance = 0.03;
  const maximum = Math.min(MAX_LIMBS, Math.max(1, Math.round((presetMaximum * tree.density) / 0.55)));
  let totalBranches = 0,
    limbs = [];
  function segment(parent, position = null, direction = null) {
    const d = direction ?? { x: parent.dx, y: parent.dy };
    const p = position ?? { x: parent.x + parent.dx * step, y: parent.y + parent.dy * step };
    return {
      x: p.x,
      y: p.y,
      dx: d.x,
      dy: d.y,
      gen: totalBranches++,
      originalX: d.x,
      originalY: d.y,
      count: 0,
      branched: false,
    };
  }
  const root = {
    parent: null,
    baseBranchIndex: null,
    segments: [segment(null, start, { x: originX - start.x, y: -start.y })],
    children: [],
    wasGrowing: true,
    previousLength: undefined,
  };
  limbs.push(root);
  let currentTrunk = root.segments[0],
    trunkComplete = false;
  function nearest(limb, leaf, closest) {
    for (const child of limb.children) if (nearest(child, leaf, closest)) return true;
    for (const branch of limb.segments) {
      const dx = leaf.x - branch.x,
        dy = leaf.y - branch.y,
        distance = Math.hypot(dx, dy);
      if (distance < killDistance) {
        leaf.reached = true;
        closest.branch = null;
        return true;
      }
      if (distance <= maxDistance && (!closest.branch || distance < closest.distance))
        Object.assign(closest, { branch, dx, dy, distance });
    }
    return false;
  }
  function extend(limb) {
    for (const child of [...limb.children].reverse()) extend(child);
    let growing = false;
    for (let b = limb.segments.length - 1; b >= 0; b--) {
      const branch = limb.segments[b];
      if (branch.count <= 0 || totalBranches >= MAX_SEGMENTS) continue;
      growing = true;
      const d = unit(
        branch.dx / branch.count + (random() * 2 - 1) * 0.25,
        branch.dy / branch.count + (random() * 2 - 1) * 0.25,
      );
      branch.dx = d.x;
      branch.dy = d.y;
      if (!branch.branched) {
        limb.segments.push(segment(branch));
        branch.branched = true;
      } else if (limbs.length < MAX_LIMBS) {
        const child = {
          parent: limb,
          baseBranchIndex: b,
          segments: [segment(branch)],
          children: [],
          wasGrowing: true,
          previousLength: undefined,
        };
        limb.children.push(child);
        limbs.push(child);
      }
      branch.count = 0;
      branch.dx = branch.originalX;
      branch.dy = branch.originalY;
    }
    if (limb.wasGrowing && !growing) {
      if (
        limb.parent &&
        (limb.previousLength === undefined || (limb.previousLength < minLength && !limb.children.length))
      ) {
        limb.parent.children.splice(limb.parent.children.indexOf(limb), 1);
        limbs.splice(limbs.indexOf(limb), 1);
      }
      limb.wasGrowing = false;
    }
  }
  for (let iteration = 0; iteration < MAX_GROWTH_STEPS && totalBranches < MAX_SEGMENTS; iteration++) {
    if (!trunkComplete) {
      trunkComplete = leaves.some(
        (leaf) => Math.hypot(leaf.x - currentTrunk.x, leaf.y - currentTrunk.y) < maxDistance,
      );
      if (!trunkComplete) {
        const nextX = currentTrunk.x + currentTrunk.dx * step,
          nextY = currentTrunk.y + currentTrunk.dy * step;
        if (Math.abs(nextX) > 4 || Math.abs(nextY) > 4) break;
        currentTrunk = segment(currentTrunk);
        root.segments.push(currentTrunk);
        continue;
      }
    }
    let growing = false;
    for (const leaf of leaves) {
      const closest = { branch: null, distance: Infinity };
      nearest(root, leaf, closest);
      if (closest.branch) {
        const d = unit(closest.dx, closest.dy);
        closest.branch.dx += d.x;
        closest.branch.dy += d.y;
        closest.branch.count++;
        growing = true;
      }
    }
    leaves = leaves.filter((leaf) => !leaf.reached);
    extend(root);
    for (const limb of limbs) limb.previousLength = limb.segments.length;
    if (!growing || limbs.length >= maximum) break;
  }
  return { totalBranches, limbs };
}
function matchesModuleOneCrown(tree, stored) {
  if (stored === null) return true;
  if (!stored || !Array.isArray(stored.limbs) || !stored.limbs.length || stored.limbs.length > MAX_LIMBS)
    return false;
  const { totalBranches, limbs } = growGeometry(tree);
  if (stored.totalBranches !== totalBranches || stored.limbs.length !== limbs.length) return false;
  const indexOf = new Map(limbs.map((limb, i) => [limb, i]));
  return limbs.every((limb, i) => {
    const saved = stored.limbs[i];
    if (
      !saved ||
      saved.index !== i ||
      saved.baseBranchIndex !== limb.baseBranchIndex ||
      saved.parentIndex !== (limb.parent ? indexOf.get(limb.parent) : null) ||
      !Array.isArray(saved.segments) ||
      saved.segments.length !== limb.segments.length
    )
      return false;
    return limb.segments.every((point, j) => {
      const old = saved.segments[j];
      return (
        old &&
        old.gen === point.gen &&
        Number.isFinite(old.x) &&
        Number.isFinite(old.y) &&
        old.x === point.x &&
        old.y === point.y
      );
    });
  });
}

export function importModuleOneCrown(tree, geometry) {
  const snapshot = packModuleOneCrown(tree, geometry);
  if (!snapshot || matchesModuleOneCrown(tree, geometry)) return tree;
  return { ...tree, crown: snapshot };
}

function projection(limbs, tree) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const limb of limbs) {
    for (const { x, y } of limb.segments) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const scale = Math.min(
    (36 + tree.width * 57) / Math.max(0.032, maxX - minX),
    (33 + tree.height * 56) / Math.max(0.032, maxY - minY),
  );
  const centerX = (minX + maxX) * 0.5;
  return ({ x, y }) => [50 + (x - centerX) * scale, 89 - (y - minY) * scale];
}

const MINOR = [0, 2, 2, 3, 3, 5, 5, 7, 7, 8, 8, 10];

function makeCrown(tree) {
  const { limbs, totalBranches } = tree.crown ? decodeCrown(tree.crown) : growGeometry(tree);
  const project = projection(limbs, tree);
  const branchId = (i) => tree.id + '-limb-' + i;
  const indexOf = new Map(limbs.map((limb, i) => [limb, i]));
  const branches = limbs.map((limb, i) => {
    const first = limb.segments[0],
      last = limb.segments.at(-1);
    const length = limb.segments.length;
    const radius = (1 - first.gen / totalBranches) * (totalBranches / (2 / 0.032)) ** 0.2;
    const area = (Math.PI * radius * (radius + Math.hypot(length, radius))) / 240;
    const geometryFrequency = 1 - 2 * area;
    const geometryDecay = (length ** 1.5 / (radius * 3)) * 100;
    const gain = area ** 1.5 * 1.23 + 0.03;
    const pitch = Math.trunc(127 * clamp((geometryFrequency * 2 ** -1.5 - 0.1) * 0.5 + 0.5, 0, 1));
    const midi = Math.floor(pitch / 12) * 12 + MINOR[pitch % 12] + 2;
    const attachment = limb.parent?.segments[limb.baseBranchIndex];
    const points = limb.segments.map(project);
    if (attachment) points.unshift(project(attachment));
    return {
      id: branchId(i),
      treeId: tree.id,
      parentId: limb.parent ? branchId(indexOf.get(limb.parent)) : null,
      points,
      tip: limb.children.length === 0,
      thickness:
        Math.max(1, (1 - (attachment ?? first).gen / totalBranches) * (totalBranches * 0.032 * 0.6) ** 0.6) *
        0.62,
      geometryLength: length,
      geometryFrequency,
      geometryDecay,
      bodyGain: gain,
      gain,
      pan: clamp((first.x + last.x) * 0.5, -1, 1),
      frequency: Math.max(25, 440 * 2 ** ((midi - 69) / 12)),
      midi,
      decay: geometryDecay / 1000,
    };
  });
  const crown = { branches, root: branches[0].points[0] };
  return tree.growthX === undefined && !tree.crown ? shapeCrown(tree, crown) : crown;
}

const crownCache = new Map();
export function getTreeBranches(tree) {
  const prepared = prepareTree(tree);
  const key = growthKey(prepared);
  const cached = crownCache.get(prepared.id);
  if (cached?.key === key && cached.snapshot === prepared.crown && cached.voice === prepared.voice)
    return cached.crown;
  if (!cached && crownCache.size >= 128) crownCache.delete(crownCache.keys().next().value);
  const crown = makeCrown(prepared);
  crownCache.set(prepared.id, { key, crown, snapshot: prepared.crown, voice: prepared.voice });
  return crown;
}
