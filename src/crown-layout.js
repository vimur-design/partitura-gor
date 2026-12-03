const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const pointKey = ([x, y]) => `${x},${y}`;

function randomAt(seed, index) {
  let bits = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  bits = Math.imul(bits ^ (bits >>> 16), 0x85ebca6b);
  return ((bits ^ (bits >>> 13)) >>> 0) / 0x100000000;
}

function trunkHeights(count, forkIndices) {
  const sorted = [...new Set(forkIndices)].sort((a, b) => a - b);
  const marks = new Map([
    [0, 0.19],
    [count - 1, 1],
  ]);
  sorted.forEach((index, i) => {
    if (index < count - 1)
      marks.set(index, sorted.length === 1 ? 0.47 : mix(0.24, 0.84, i / (sorted.length - 1)));
  });
  const anchors = [...marks].sort(([a], [b]) => a - b);
  let segment = 0;
  return Array.from({ length: count }, (_, i) => {
    while (segment + 1 < anchors.length - 1 && i > anchors[segment + 1][0]) segment++;
    const [from, low] = anchors[segment],
      [to, high] = anchors[segment + 1] ?? anchors[segment];
    return mix(low, high, (i - from) / (to - from || 1));
  });
}

export function shapeCrown(tree, crown) {
  const limbs = crown.branches;
  const leader = limbs[0];
  const isFir = tree.voice === 'bass';
  const speciesWidth = { bass: 0.94, strings: 1.06, flute: 0.61, harp: 0.93 }[tree.voice];
  const spread = (13 + 28 * tree.width) * speciesWidth;
  const ground = 96,
    height = 38 + 51 * tree.height,
    top = ground - height;
  const lean = (randomAt(tree.seed, 0) - 0.5) * (isFir ? 3 : 9);
  const axis = (t) => [50 + lean * (t * t) + Math.sin(t * Math.PI) * lean * 0.29, ground - height * t];
  const rootIndices = new Map(leader.points.map((p, i) => [pointKey(p), i]));
  const limbsOnLeader = limbs.filter((b) => b.parentId === leader.id);
  const forkIndex = (b) => rootIndices.get(pointKey(b.points[0])) ?? 0;
  const ordered = limbsOnLeader.slice().sort((a, b) => forkIndex(a) - forkIndex(b));
  const primaryIndex = new Map(ordered.map((b, i) => [b.id, i]));
  const trunk = trunkHeights(leader.points.length, ordered.map(forkIndex)).map(axis);
  const byId = new Map();
  const branches = limbs.map((limb, i) => {
    let points, attachmentPoints, side, depth;
    if (limb === leader) {
      attachmentPoints = trunk;
      points = [axis(0), ...trunk];
      side = 0;
      depth = 0;
    } else {
      const parent = byId.get(limb.parentId);
      const start = parent.joints.get(pointKey(limb.points[0]));
      const [sx, sy] = start;
      depth = parent.depth + 1;
      const r = randomAt(tree.seed, i + 1);
      const s = randomAt(tree.seed, i + limbs.length + 2);
      const leftFirst = tree.seed % 2 ? -1 : 1;
      side = depth === 1 ? leftFirst * (primaryIndex.get(limb.id) % 2 ? -1 : 1) : parent.side;
      const headroom = Math.max(0, sy - top);
      const proportion = clamp(limb.geometryLength / Math.max(1, leader.geometryLength), 0.05, 1);
      let endX, endY, bend;
      if (isFir && depth === 1) {
        const reach = spread * (0.12 + (0.93 * headroom) / height) * (0.85 + 0.2 * r);
        endX = sx + side * reach;
        endY = sy - headroom * (0.03 + 0.06 * s);
        bend = Math.min(7, reach * 0.23);
      } else {
        const rise = depth === 1 ? 0.28 + 0.24 * proportion + 0.09 * s : 0.2 + 0.16 * proportion + 0.16 * s;
        endY = sy - headroom * rise;
        const crownLevel = (ground - endY) / height;
        const envelope = isFir
          ? Math.max(0.18, 1 - crownLevel)
          : Math.sqrt(Math.max(0.08, 1 - ((crownLevel - 0.57) / 0.49) ** 2));
        const inward = depth > 1 && r < 0.28;
        const reach =
          depth === 1
            ? spread * envelope * (0.6 + 0.22 * proportion + 0.17 * r)
            : (spread / (depth + 0.45)) * (0.48 + 0.48 * s);
        endX = clamp(sx + side * (inward ? -0.58 : 1) * reach, 50 - spread, 50 + spread);
        bend = Math.min(isFir ? 2.7 : 5, Math.abs(endX - sx) * 0.2);
      }
      const count = Math.max(2, limb.points.length);
      points = Array.from({ length: count }, (_, j) => {
        if (!j) return start;
        const t = j / (count - 1),
          arc = Math.sin(Math.PI * t);
        return [
          clamp(mix(sx, endX, t) + side * arc * (r - 0.45) * 1.9, 2, 98),
          clamp(mix(sy, endY, t) + bend * arc, 2, ground),
        ];
      });
      attachmentPoints = points;
    }
    const joints = new Map(limb.points.map((p, j) => [pointKey(p), attachmentPoints[j]]));
    byId.set(limb.id, { joints, side, depth });
    return { ...limb, points };
  });
  return { branches, root: branches[0].points[0] };
}
