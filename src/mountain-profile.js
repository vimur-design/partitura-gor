const FACES = [
  [1, 0.90, 0.69, 0.53, 0.48, 0.33, 0.20, 0.08, 0],
  [1, 0.94, 0.77, 0.67, 0.46, 0.27, 0.20, 0.07, 0],
  [1, 0.90, 0.70, 0.65, 0.54, 0.32, 0.25, 0.12, 0],
  [1, 0.88, 0.72, 0.66, 0.49, 0.31, 0.24, 0.10, 0],
  [1, 0.93, 0.76, 0.55, 0.42, 0.36, 0.24, 0.08, 0],
  [1, 0.92, 0.74, 0.62, 0.50, 0.44, 0.28, 0.11, 0],
  [1, 0.87, 0.78, 0.59, 0.47, 0.30, 0.17, 0.11, 0],
  [1, 0.93, 0.79, 0.58, 0.52, 0.41, 0.22, 0.07, 0],
];

const slopes = FACES.map((face) =>
  face.map((height, i) => {
    if (i === 0 || i === face.length - 1) return 0;
    const before = height - face[i - 1];
    const after = face[i + 1] - height;
    return (2 * before * after) / (before + after);
  }),
);

export function mountainProfile(seed, offset) {
  const distance = Math.abs(offset);
  if (distance >= 1) return 0;
  const n = FACES.length;
  const west = seed % n;
  const east = (west + 1 + (Math.floor(seed / n) % (n - 1))) % n;
  const side = offset < 0 ? west : east;
  const heights = FACES[side];
  const tangents = slopes[side];
  const position = distance * (heights.length - 1);
  const i = Math.floor(position);
  const t = position - i;
  const u = 1 - t;
  return (
    u * u * ((1 + 2 * t) * heights[i] + t * tangents[i]) +
    t * t * ((1 + 2 * u) * heights[i + 1] - u * tangents[i + 1])
  );
}
