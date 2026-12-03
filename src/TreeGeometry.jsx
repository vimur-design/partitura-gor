import React, { memo, useId, useMemo } from 'react';
import { getTreeBranches } from './branches.js';
import { VOICE_META } from './garden.js';

const compact = (n) => Number(n.toFixed(2));
const point = ([x, y]) => `${compact(x)},${compact(y)}`;
export function limbPath(points) {
  return points.length ? `M${points.map(point).join('L')}` : '';
}

export function closestLimbIndex(branches, x, y, maxDistance = Infinity) {
  let best = maxDistance ** 2;
  let result = -1;
  branches.forEach(({ points }, index) => {
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i];
      const next = points[i + 1] ?? points[i];
      const dx = next[0] - ax,
        dy = next[1] - ay;
      const length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      const distance = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
      if (distance < best) {
        best = distance;
        result = index;
      }
    }
  });
  return result;
}

function crownTransform(branches, voice) {
  let left = 100,
    right = 0,
    bottom = 0,
    apex = branches[0].points[0];
  for (const branch of branches) {
    for (const p of branch.points) {
      left = Math.min(left, p[0]);
      right = Math.max(right, p[0]);
      bottom = Math.max(bottom, p[1]);
      if (p[1] < apex[1]) apex = p;
    }
  }
  const top = Math.max(2, apex[1] - 3);
  const height = Math.max(13, (bottom - top) * (voice === 'bass' ? 0.91 : 0.87));
  const center = (left + right) / 2;
  let radius = Math.min(47, (right - left) / 2 + 3);
  if (voice === 'bass') radius = Math.min(47, Math.max(height * 0.38, radius * 1.14));
  if (voice === 'flute') radius = Math.max(6, radius * 0.9);
  const lean = Math.max(-radius * 0.26, Math.min(radius * 0.26, apex[0] - center));
  return `matrix(${radius},0,${-lean},${height},${center + lean},${top})`;
}

function spruceInk(count) {
  const tiers = count < 10 ? 3 : count < 34 ? 4 : 5;
  const flank = (direction) => {
    const curves = [];
    let from = [0, 0];
    function curve(control, to) {
      curves.push({ from, control, to });
      from = to;
    }
    for (let i = 1; i <= tiers; i++) {
      const t = i / tiers;
      const width = direction * (0.19 + 0.81 * t);
      const y = t + (direction < 0 ? 0.012 * Math.sin(i * 2) : 0);
      curve([width * 0.63, y - 0.12], [width * 0.82, y - 0.07]);
      curve([width * 0.96, y - 0.025], [width, y - 0.054]);
      curve([width * 0.87, y + 0.02], [width * 0.68, y - 0.018]);
      curve([width * 0.65, y + 0.013], [width * 0.55, y + 0.018]);
      if (i === tiers) curve([width * 0.28, y - 0.012], [0, 1.015]);
      else curve([width * 0.52, y + 0.012], [width * 0.61, y - 0.018]);
    }
    return curves;
  };
  const right = flank(1).map(({ control, to }) => `Q${point(control)} ${point(to)}`);
  const left = flank(-1)
    .reverse()
    .map(({ control, from }) => `Q${point(control)} ${point(from)}`);
  const body = `M0,0 ${right.join(' ')} ${left.join(' ')} Z`;
  let cuts = '',
    shade = '';
  for (let i = 1; i <= tiers; i++) {
    const y = i / tiers,
      r = 0.14 + 0.84 * y;
    shade += `M${point([r * 0.18, (i - 1) / tiers + 0.07])} Q${point([r * 0.4, y - 0.05])} ${point([r * 0.88, y - 0.028])} Q${point([r * 0.56, y + 0.002])} ${point([r * 0.24, y - 0.045])} Z `;
    for (let j = 0; j < 3; j++) {
      const x = -0.17 - j * 0.13;
      cuts += `M${point([r * x, y - 0.14 + j * 0.015])} L${point([r * (x - 0.11), y - 0.059 + j * 0.006])} `;
    }
  }
  return { body, cuts, shade };
}

function broadleafInk(voice) {
  let body;
  if (voice === 'flute') {
    body = `M 0,0 
      Q 0.2,0.04   0.31,0.13 
      Q 0.53,0.16   0.57,0.27 
      Q 0.83,0.34   0.8,0.46 
      Q 1.03,0.56   0.9,0.66 
      Q 1,0.76   0.75,0.84 
      Q 0.6,0.96   0.26,0.96 
      Q 0.05,1.05   -0.19,0.97 
      Q -0.55,0.99   -0.7,0.87 
      Q -1,0.81   -0.82,0.66 
      Q -1.02,0.61   -0.84,0.49 
      Q -0.89,0.38   -0.62,0.31 
      Q -0.66,0.19   -0.37,0.14 
      Q -0.2,0.04   0,0 Z`;
  } else if (voice === 'harp') {
    body = `M -0.06,0 
      Q 0.22,0.04   0.3,0.15  L 0.48,0.13 
      Q 0.55,0.24   0.55,0.31 
      Q 0.78,0.29   0.85,0.33  L 0.79,0.44 
      Q 1.03,0.54   1,0.61  L 0.89,0.64 
      Q 1,0.76   0.85,0.81 
      Q 0.7,0.89   0.49,0.87 
      Q 0.39,0.98   0.12,0.95  L -0.06,1 
      Q -0.26,0.9   -0.41,0.93 
      Q -0.45,0.86   -0.54,0.85 
      Q -0.85,0.89   -0.91,0.77  L -0.86,0.7 
      Q -1.04,0.63   -0.99,0.54  L -0.88,0.52 
      Q -0.93,0.41   -0.85,0.34  L -0.65,0.36 
      Q -0.65,0.23   -0.53,0.16  L -0.34,0.19 
      Q -0.24,0.06   -0.06,0 Z`;
  } else {
    body = `M -0.2,0.09 
      C -0.04,-0.02   0.22,-0.025   0.36,0.09 
      Q 0.57,0.03   0.68,0.18 
      Q 0.9,0.17   0.91,0.36 
      Q 1.1,0.43   0.99,0.59 
      Q 1.1,0.75   0.87,0.82 
      Q 0.8,0.97   0.57,0.92 
      Q 0.4,1.04   0.16,0.95 
      Q -0.02,1.04   -0.22,0.95 
      Q -0.46,1.02   -0.59,0.9 
      Q -0.85,0.95   -0.9,0.79 
      Q -1.09,0.74   -1,0.58 
      Q -1.12,0.44   -0.91,0.34 
      Q -0.94,0.17   -0.69,0.18 
      Q -0.56,0.032   -0.39,0.1 
      Q -0.29,0.07   -0.2,0.09 Z`;
  }
  const shade = `M 0.34,0.21 
      Q 0.85,0.28   0.83,0.54 
      Q 0.93,0.74   0.53,0.82 
      Q 0.67,0.61   0.49,0.55 
      Q 0.66,0.4   0.34,0.21 Z`;
  let cuts = '';
  for (const [x, y] of [
    [-0.36, 0.23],
    [-0.49, 0.27],
    [-0.55, 0.32],
    [-0.62, 0.42],
    [-0.71, 0.48],
    [-0.48, 0.58],
    [0.29, 0.4],
    [0.37, 0.45],
    [0.42, 0.47],
    [0.48, 0.7],
    [0.39, 0.73],
  ]) {
    cuts += `M${point([x, y])}Q${point([x - 0.05, y + 0.025])} ${point([x - 0.1, y + 0.068])}`;
  }
  return { body, cuts, shade };
}

export function getCanopyInk(branches, voice) {
  const transform = crownTransform(branches, voice);
  const ink = voice === 'bass' ? spruceInk(branches.length) : broadleafInk(voice);
  return { ...ink, transform };
}

export function CanopyInk({ art, color, pale = false }) {
  return (
    <g transform={art.transform} opacity={pale ? 0.7 : 1}>
      <path d={art.body} fill={color} fillOpacity=".92" />
      <path d={art.shade} fill="#314e38" opacity=".16" />
      <path
        d={art.cuts}
        fill="none"
        stroke="#f4ecc4"
        strokeWidth={pale ? 0.011 : 0.017}
        opacity=".58"
        strokeLinecap="round"
      />
    </g>
  );
}

export const MiniTreeCrown = memo(function MiniTreeCrown({ tree }) {
  const clip = useId();
  const { branches, root } = getTreeBranches(tree);
  const art = useMemo(() => {
    const weights = ['', '', ''];
    for (const branch of branches) {
      const level = !branch.parentId ? 2 : branch.thickness > 1.0 ? 1 : 0;
      weights[level] += limbPath(branch.points);
    }
    return { weights, leaves: getCanopyInk(branches, tree.voice) };
  }, [branches, tree.voice]);
  const { color } = VOICE_META[tree.voice];
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <path d={art.leaves.body} transform={art.leaves.transform} />
        </clipPath>
      </defs>
      <ellipse cx="50" cy="97" rx="15" ry="2" fill="#465c43" opacity=".26" />
      {root[1] < 95 && (
        <path d={`M50 97 Q49 83 ${point(root)}`} fill="none" stroke="#534e39" strokeWidth="2.5" />
      )}
      <CanopyInk art={art.leaves} color={color} />
      {art.weights.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke={tree.voice === 'bass' && i === 0 ? '#83997c' : '#334a35'}
          clipPath={i < 2 ? `url(#${clip})` : undefined}
          strokeOpacity={[0.5, 0.68, 0.94][i]}
          strokeWidth={[0.62, 0.94, 1.65][i]}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      <path
        className="terrain-playing-limb"
        fill="none"
        stroke="#ffe7a1"
        strokeWidth="3.1"
        opacity="0"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
});
