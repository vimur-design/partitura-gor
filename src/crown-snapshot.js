export const MAX_LIMBS = 48;
export const MAX_SEGMENTS = 4096;

export function growthKey(tree) {
  return JSON.stringify([
    tree.id,
    tree.seed,
    tree.shape,
    tree.height,
    tree.width,
    tree.density,
    tree.growthX,
  ]);
}

function invalid() {
  throw new Error('Повреждена сохранённая геометрия ветвей.');
}
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const inRange = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;

const decoded = new WeakMap();

export function decodeCrown(snapshot) {
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    typeof snapshot.key !== 'string' ||
    Object.keys(snapshot).length !== 3
  )
    invalid();
  if (decoded.has(snapshot)) return decoded.get(snapshot);
  const { total, limbs: rows } = snapshot;
  if (!integer(total, 1, MAX_SEGMENTS) || !Array.isArray(rows) || !integer(rows.length, 1, MAX_LIMBS))
    invalid();
  const limbs = [];
  const generations = new Set();
  for (const [index, row] of rows.entries()) {
    if (!Array.isArray(row) || row.length !== 3) invalid();
    const [parentIndex, attachment, coords] = row;
    if (index === 0 ? parentIndex !== null || attachment !== null : !integer(parentIndex, 0, index - 1))
      invalid();
    const parent = index ? limbs[parentIndex] : null;
    if (parent && !integer(attachment, 0, parent.segments.length - 1)) invalid();
    if (
      !Array.isArray(coords) ||
      !coords.length ||
      coords.length % 3 ||
      coords.length / 3 > total - generations.size
    )
      invalid();
    const segments = [];
    for (let i = 0; i < coords.length; i += 3) {
      const x = coords[i],
        y = coords[i + 1],
        gen = coords[i + 2];
      if (!inRange(x, -8, 8) || !inRange(y, -8, 8) || !integer(gen, 0, total - 1) || generations.has(gen))
        invalid();
      generations.add(gen);
      segments.push({ x, y, gen });
    }
    const limb = { segments, parent, baseBranchIndex: attachment, children: [] };
    parent?.children.push(limb);
    limbs.push(limb);
  }
  if (limbs[0].segments[0].gen !== 0) invalid();
  const geometry = { totalBranches: total, limbs };
  for (const row of rows) {
    Object.freeze(row[2]);
    Object.freeze(row);
  }
  Object.freeze(rows);
  Object.freeze(snapshot);
  decoded.set(snapshot, geometry);
  return geometry;
}

export function packModuleOneCrown(tree, raw) {
  if (raw === null) return null;
  if (
    !raw ||
    typeof raw.fingerprint !== 'string' ||
    raw.fingerprint.length > 1024 ||
    !integer(raw.totalBranches, 1, MAX_SEGMENTS) ||
    !Array.isArray(raw.limbs) ||
    !integer(raw.limbs.length, 1, MAX_LIMBS)
  )
    invalid();
  const parents = [];
  const generations = new Set();
  let count = 0;
  const rows = raw.limbs.map((limb, index) => {
    if (
      !limb ||
      limb.index !== index ||
      !Array.isArray(limb.segments) ||
      !limb.segments.length ||
      (count += limb.segments.length) > raw.totalBranches
    )
      invalid();
    const triples = [];
    for (const point of limb.segments) {
      if (
        !point ||
        !inRange(point.dx, -2, 2) ||
        !inRange(point.dy, -2, 2) ||
        (point.parentGen !== null && !integer(point.parentGen, 0, point.gen - 1))
      )
        invalid();
      triples.push(point.x, point.y, point.gen);
      generations.add(point.gen);
      if (point.parentGen !== null) parents.push(point.parentGen);
    }
    return [limb.parentIndex, limb.baseBranchIndex, triples];
  });
  if (raw.limbs[0].segments[0].parentGen !== null || parents.some((gen) => !generations.has(gen))) invalid();
  const snapshot = { key: growthKey(tree), total: raw.totalBranches, limbs: rows };
  decodeCrown(snapshot);
  return snapshot;
}
