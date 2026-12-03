import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { closestLimbIndex, limbPath, MiniTreeCrown } from './TreeGeometry.jsx';
import { getTreeBranches } from './branches.js';
import { treeSvgHeight } from './tree-phrase.js';
import { createMountainMotion } from './mountain-motion.js';
import {
  DEFAULT_MOUNTAINS,
  MOUNTAINS,
  MOUNTAIN_WIDTH,
  MOUNTAIN_HEIGHT,
  mountainProjection,
} from './mountains.js';
import { pitchName } from './pitch-name.js';
import { VOICE_META } from './garden.js';
import './landscape.css';

const WIDTH = MOUNTAIN_WIDTH;
const HEIGHT = MOUNTAIN_HEIGHT;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function projection(width, height) {
  const scale = height / HEIGHT;
  const sx = Math.max(scale, width / WIDTH);
  return { sx, sy: scale, left: (WIDTH - width / sx) * 0.57 };
}

function randomSource(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function polygon(points) {
  const path = new Path2D();
  points.forEach(([x, y], index) => (index ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  return path;
}

function stroke(ctx, points, color, width) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function fill(ctx, path, color) {
  ctx.fillStyle = color;
  ctx.fill(typeof path === 'string' ? new Path2D(path) : path);
}

function roughLine(points, random, amplitude, step = 7) {
  const result = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const count = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step);
    for (let n = 1; n < count; n++) {
      const t = n / count;
      result.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + (random() - 0.5) * amplitude]);
    }
    result.push(points[i]);
  }
  return result;
}

function sky(ctx) {
  const random = randomSource(9127);
  const wash = ctx.createLinearGradient(0, 0, 0, 265);
  wash.addColorStop(0, '#e8e5c7');
  wash.addColorStop(0.82, '#f4eac9');
  wash.addColorStop(1, '#d1d5b7');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#dfad5d';
  ctx.beginPath();
  ctx.arc(722, 79, 31, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 18; i++) {
    const y = 75 + i * 2.5;
    stroke(
      ctx,
      [
        [685, y],
        [711 + random() * 47, y],
      ],
      'rgba(245,230,185,.48)',
      0.7,
    );
  }
  ctx.restore();
  for (const [cx, cy, spread] of [
    [77, 49, 85],
    [433, 29, 44],
    [564, 104, 58],
    [965, 47, 64],
    [1032, 61, 35],
  ]) {
    for (let i = 0; i < 7; i++) {
      const x = cx + random() * spread;
      const y = cy + random() * 10;
      stroke(
        ctx,
        [
          [x, y],
          [x + 10, y - 1],
          [x + 12 + random() * 52, y - 1],
        ],
        '#c4c8a9',
        0.65,
      );
    }
  }
  for (const [x, y, size] of [
    [492, 53, 4.2],
    [509, 48, 3.3],
    [520, 55, 2.8],
  ]) {
    stroke(
      ctx,
      [
        [x - size, y - 1.5],
        [x, y],
        [x + size * 0.8, y - 2.2],
      ],
      '#768472',
      0.95,
    );
  }
}

const PROFILES = [
  [
    [
      [-122, 120],
      [-95, 101],
      [-80, 78],
      [-67, 72],
      [-57, 56],
      [-47, 61],
      [-35, 38],
      [-26, 30],
      [-18, 25],
      [-9, 7],
      [0, 0],
    ],
    [
      [0, 0],
      [10, 14],
      [16, 16],
      [26, 38],
      [40, 42],
      [47, 33],
      [54, 38],
      [61, 56],
      [79, 67],
      [92, 92],
      [105, 97],
      [123, 121],
    ],
  ],
  [
    [
      [-122, 120],
      [-99, 107],
      [-91, 92],
      [-74, 87],
      [-57, 63],
      [-40, 60],
      [-34, 47],
      [-25, 40],
      [-17, 17],
      [-8, 11],
      [0, 0],
    ],
    [
      [0, 0],
      [10, 6],
      [16, 4],
      [26, 17],
      [35, 22],
      [49, 51],
      [59, 57],
      [68, 52],
      [76, 64],
      [84, 77],
      [91, 80],
      [124, 122],
    ],
  ],
  [
    [
      [-122, 120],
      [-93, 92],
      [-77, 79],
      [-66, 58],
      [-52, 53],
      [-41, 36],
      [-31, 29],
      [-18, 24],
      [-9, 17],
      [-5, 4],
      [0, 0],
    ],
    [
      [0, 0],
      [8, 18],
      [18, 27],
      [28, 40],
      [35, 44],
      [42, 41],
      [51, 55],
      [66, 69],
      [76, 70],
      [88, 86],
      [102, 94],
      [124, 122],
    ],
  ],
  [
    [
      [-122, 120],
      [-103, 99],
      [-88, 88],
      [-77, 83],
      [-64, 63],
      [-52, 53],
      [-42, 37],
      [-36, 33],
      [-28, 42],
      [-18, 28],
      [-9, 21],
      [-2, 5],
      [0, 0],
    ],
    [
      [0, 0],
      [10, 13],
      [21, 15],
      [34, 35],
      [48, 44],
      [57, 46],
      [65, 59],
      [73, 55],
      [81, 68],
      [100, 83],
      [112, 104],
      [124, 122],
    ],
  ],
];

function peak(ctx, x, y, width, height, palette, seed) {
  const random = randomSource(seed);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 200, height / 120);
  const [west, east] = PROFILES[seed % PROFILES.length];
  const left = roughLine(west, random, 3.7, 4);
  const right = roughLine(east, random, 3.2, 4);
  const bend = (random() - 0.3) * 30;
  const ridge = roughLine(
    [
      [0, 0],
      [1, 10],
      [-3, 19],
      [3, 29],
      [-1, 39],
      [6 + bend * 0.3, 49],
      [2 + bend * 0.55, 60],
      [9 + bend * 0.8, 78],
      [3 + bend * 0.85, 89],
      [15 + bend, 108],
      [13 + bend, 124],
    ],
    random,
    2.2,
    4,
  );
  const boundary = polygon([...left, ...right.slice(1), [124, 126], [-120, 126]]);
  ctx.clip(boundary);
  fill(ctx, boundary, palette.light);
  const shade = polygon([...ridge, [124, 126], ...right.slice().reverse()]);
  fill(ctx, shade, palette.shade);

  for (const side of [-1, 1]) {
    ctx.save();
    if (side === 1) ctx.clip(shade);
    else ctx.clip(polygon([...left, ...ridge.slice(1), [-120, 126]]));
    const shadow = side === 1 ? palette.dark : palette.mid;
    for (let i = 0; i < 29; i++) {
      const altitude = 11 + random() * 106;
      const start = side * random() * altitude * 0.92;
      const run = 6 + random() * 34;
      const spread = 2 + random() * 6;
      const points = [
        [start, altitude],
        [start + side * run * 0.25, altitude + run * 0.42],
        [start + side * run * 0.47, altitude + run * 0.48],
        [start + side * run, altitude + run],
        [start + side * (run * 0.51 - spread), altitude + run * 0.61],
        [start + side * run * 0.17, altitude + run * 0.42],
      ];
      fill(ctx, polygon(points), shadow);
    }
    for (let i = 0; i < 28; i++) {
      const altitude = 8 + random() * 98;
      const start = side * random() * altitude;
      const span = 2 + random() * 9;
      for (let j = 0; j < 3 + random() * 3; j++) {
        const x0 = start + j * 1.4;
        const y0 = altitude + j * 0.35 + random() * 1.2;
        const run = span * (0.7 + random() * 0.6);
        stroke(
          ctx,
          [
            [x0, y0],
            [x0 + side * run * 0.4, y0 + run * 0.62],
            [x0 + side * run, y0 + run],
          ],
          palette.cut,
          0.34 + random() * 0.15,
        );
      }
    }
    for (let i = 0; i < 95; i++) {
      const altitude = random() * 120;
      const start = side * random() * (altitude + 13);
      const run = 1.4 + random() ** 2 * 10;
      const color = random() > 0.4 ? palette.cut : shadow;
      stroke(
        ctx,
        [
          [start, altitude],
          [start + side * run * 0.55, altitude + run * 0.64],
          [start + side * run, altitude + run * 0.91],
        ],
        color,
        0.34 + random() * 0.33,
      );
    }
    ctx.restore();
  }
  fill(
    ctx,
    polygon([
      [0, 0],
      [-2, 11],
      [-10, 18],
      [-13, 24],
      [-12, 18],
      [-23, 29],
      [-26, 29],
      [-33, 37],
      [-29, 29],
      [-36, 36],
      [-29, 25],
      [-53, 49],
      [-47, 35],
      [-12, 6],
    ]),
    palette.snow,
  );
  fill(
    ctx,
    polygon([
      [0, 0],
      [5, 10],
      [4, 15],
      [10, 23],
      [7, 21],
      [14, 33],
      [6, 24],
      [0, 17],
      [2, 15],
      [-1, 9],
    ]),
    palette.snow,
  );
  stroke(ctx, ridge.slice(0, -3), palette.cut, 0.55);
  ctx.restore();
}

function paintMountains(ctx) {
  const mist = {
    light: '#c5ceb4',
    shade: '#adbea7',
    mid: '#aabc9f',
    dark: '#a2b39e',
    cut: '#d0d5bb',
    snow: '#dbe0c7',
  };
  const far = {
    light: '#b1bfa3',
    shade: '#90a795',
    mid: '#91a88d',
    dark: '#7e9989',
    cut: '#c6cdb1',
    snow: '#d9ddc1',
  };
  const rock = {
    light: '#c1c7a9',
    shade: '#7f9986',
    mid: '#91a483',
    dark: '#607e70',
    cut: '#cbd1af',
    snow: '#e1dfbc',
  };
  const main = {
    light: '#b6c19f',
    shade: '#708b79',
    mid: '#869c7e',
    dark: '#506f60',
    cut: '#c5cdad',
    snow: '#e6e2be',
  };
  const palettes = { mist, far, rock, main };
  for (const { x, y, width, height, palette, seed } of MOUNTAINS) {
    peak(ctx, x, y, width, height, palettes[palette], seed);
  }
}

function bankY(x) {
  return 251 + 15 * Math.sin(x / 147 - 1.1) + 8 * Math.sin(x / 72 + 0.4);
}

function ground(ctx) {
  const random = randomSource(6969);
  const distant = (t) => 213 + 15 * Math.sin(t / 135 - 0.5) + 14 * Math.sin(t / 86);
  const foothill = (t) => 223 + 13 * Math.sin(t / 134 - 2) + 8 * Math.sin(t / 76);
  function ridge(fn, color, jitter) {
    const points = [];
    for (let x = -3; x <= WIDTH + 4; x += 3) points.push([x, fn(x) + random() * jitter]);
    fill(ctx, polygon([...points, [WIDTH + 5, HEIGHT], [-5, HEIGHT]]), color);
  }
  ridge(distant, '#9bae94', 1);
  ridge(foothill, '#829b82', 0.7);
  for (let i = 0; i < 2; i++) {
    const limit = i ? bankY : foothill;
    const color = i ? '#607e69' : '#78927c';
    for (let x = -4; x < WIDTH + 3; x += 1.6 + random() * 3.1) {
      const density = Math.sin(x / 69 + i * 4) + Math.sin(x / 28 + 2);
      if (density < -0.75) continue;
      const h = (2.6 + random() * 5.6 + density) * (i ? 1.04 : 0.86);
      const y = limit(x) + 1.8;
      fill(
        ctx,
        polygon([
          [x - h * 0.23, y],
          [x - h * 0.08, y - h * 0.48],
          [x - h * 0.14, y - h * 0.45],
          [x, y - h],
          [x + h * 0.2, y],
        ]),
        color,
      );
    }
  }
  ridge(bankY, '#b5bc91', 0.55);
  const meadow = ctx.createLinearGradient(0, 255, 0, 420);
  meadow.addColorStop(0, 'rgba(224,220,169,0)');
  meadow.addColorStop(1, '#96a77f');
  ctx.fillStyle = meadow;
  ctx.fillRect(0, 271, WIDTH, 149);
  fill(ctx, 'M0 301 Q137 274 269 296 T517 296 Q405 308 349 314 Q173 294 0 326Z', '#a5b18a');
  fill(ctx, 'M827 273 Q993 248 1200 279 L1200 301 Q979 269 827 281Z', '#9aa987');
  fill(ctx, 'M716 321 Q900 278 1200 304 L1200 315 Q916 292 716 327Z', '#a1af8a');
  fill(ctx, 'M0 375 Q163 328 403 352 Q438 357 476 362 Q238 342 0 404Z', '#859d7b');
  fill(ctx, 'M888 377 Q1032 331 1200 344 L1200 365 Q1075 349 888 384Z', '#8da27e');
  fill(ctx, 'M0 409 Q155 370 301 380 Q133 387 0 423Z', '#7c9776');
  for (let i = 0; i < 980; i++) {
    const x = random() * WIDTH;
    const y = bankY(x) + 2 + random() * 180;
    const len = 1.1 + random() ** 3 * 16;
    const rise = -1 + 1.5 * Math.cos(x / 170 + y / 68);
    stroke(
      ctx,
      [
        [x, y],
        [x + len * 0.48, y + rise * 0.6],
        [x + len, y + rise],
      ],
      random() > 0.46 ? '#859977' : '#c4c8a0',
      0.5 + random() * 0.6,
    );
  }
  const water = new Path2D(
    'M746 243 C739 252 652 250 652 258 C650 268 785 263 802 277 C822 295 637 291 597 312 C551 334 641 345 691 359 C761 379 754 397 682 420 L479 420 C582 397 666 387 625 372 C580 355 496 339 545 315 C598 288 780 289 779 279 C777 271 629 272 633 258 C636 248 720 249 739 243Z',
  );
  fill(ctx, water, '#d9d4a7');
  ctx.save();
  ctx.clip(water);
  for (let i = 0; i < 1250; i++) {
    const x = 480 + random() * 329,
      y = 243 + random() * 177;
    const len = 2 + random() ** 2 * (2 + (y - 240) * 0.12);
    stroke(
      ctx,
      [
        [x, y],
        [x + len, y - 0.25],
      ],
      random() > 0.54 ? '#aeb799' : '#eae0b6',
      0.5 + random() * 0.65,
    );
  }
  ctx.restore();
  for (const p of [
    'M632 260 C643 275 776 269 779 279',
    'M547 315 C499 339 578 354 624 371',
    'M481 419 C548 401 683 386 628 370',
    'M696 359 C742 371 754 387 728 401',
  ]) {
    ctx.strokeStyle = '#798e75';
    ctx.lineWidth = 1.25;
    ctx.stroke(new Path2D(p));
  }
  const transform = ctx.getTransform();
  for (let i = 0; i < 185; i++) {
    const x = random() * WIDTH,
      y = bankY(x) + 8 + random() * 170;
    if (ctx.isPointInPath(water, transform.a * x + transform.e, transform.d * y + transform.f)) continue;
    const h = 1.2 + random() * 3.7 * (y / HEIGHT);
    stroke(
      ctx,
      [
        [x - 1.9, y - h * 0.55],
        [x, y],
        [x + 1, y - h],
        [x + 1.5, y - 0.7],
        [x + 3.3, y - h * 0.65],
      ],
      '#748a6e',
      0.66,
    );
  }
  ctx.fillStyle = 'rgba(48,64,38,0.08)';
  for (let i = 0; i < 8100; i++) ctx.fillRect(random() * WIDTH, random() * HEIGHT, random() + 0.3, 0.6);
}

const peaksFromWest = [...MOUNTAINS].sort((a, b) => a.x - b.x);

const PeakMarkers = memo(function PeakMarkers({ settings, size, selectedId, onSelect, engine }) {
  const [sounding, setSounding] = useState(null);
  useEffect(() => {
    let timer;
    const unsubscribe = engine.subscribeMountainHits(({ id }) => {
      clearTimeout(timer);
      setSounding(id);
      timer = setTimeout(() => setSounding(null), 700);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [engine]);
  if (!size.width) return null;
  const { sy, offsetY } = mountainProjection(size.width, size.height);
  return (
    <div className="terrain-peaks" role="group" aria-label="Играющие вершины">
      {peaksFromWest.map(({ id, name, progress, y }) => {
        const { midi, level } = settings[id];
        const label = name + ' · ' + pitchName(midi) + ' · ' + Math.round(level * 100) + '%';
        return (
          <button
            key={id}
            type="button"
            className="terrain-peak"
            data-mountain-id={id}
            data-sounding={sounding === id || undefined}
            data-muted={level === 0 || undefined}
            style={{ left: progress * 100 + '%', top: offsetY + y * sy }}
            aria-pressed={selectedId === id}
            aria-label={'Настроить вершину ' + label}
            title={label}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(id);
            }}
          >
            <span aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
});

const Terrain = memo(function Terrain({
  size,
  bass,
  mountainMotion,
  mountains,
  selectedMountainId,
  onSelectMountain,
  engine,
}) {
  const skyRef = useRef(null),
    rockRef = useRef(null),
    groundRef = useRef(null);
  const motion = useRef(null);
  useLayoutEffect(() => {
    const layers = rockRef.current.parentElement;
    const relief = createMountainMotion((scale) => layers.style.setProperty('--mountain-breath', scale));
    motion.current = relief;
    return () => relief.stop();
  }, []);
  useLayoutEffect(() => {
    motion.current.follow(bass, mountainMotion);
  }, [bass, mountainMotion]);
  useLayoutEffect(() => {
    const { width, height } = size;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    const { sx, sy, left } = projection(width, height);
    for (const [ref, draw] of [
      [skyRef, sky],
      [rockRef, paintMountains],
      [groundRef, ground],
    ]) {
      const canvas = ref.current;
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      const ctx = canvas.getContext('2d');
      if (ref === rockRef) {
        const fit = mountainProjection(width, height);
        ctx.setTransform(ratio * fit.sx, 0, 0, ratio * fit.sy, 0, ratio * fit.offsetY);
      } else {
        ctx.setTransform(ratio * sx, 0, 0, ratio * sy, -left * sx * ratio, 0);
      }
      draw(ctx);
    }
  }, [size]);
  return (
    <div className="terrain-layers">
      <canvas ref={skyRef} aria-hidden="true" />
      <canvas ref={rockRef} className="terrain-rock" aria-hidden="true" />
      <canvas ref={groundRef} aria-hidden="true" />
      <PeakMarkers
        settings={mountains}
        size={size}
        selectedId={selectedMountainId}
        onSelect={onSelectMountain}
        engine={engine}
      />
    </div>
  );
});

const VOICE_NAMES = { bass: 'Контрабас', strings: 'Струнные', flute: 'Флейта', harp: 'Арфа' };
function depthRange(x, size) {
  const { sx, sy, left } = projection(size.width, size.height);
  const worldX = left + (x * size.width) / sx;
  const back = (bankY(worldX) + 2) * sy;
  return [back, size.height - 4 - back];
}

function placement(x, y, size) {
  const [back, range] = depthRange(x, size);
  return { left: x * size.width, top: back + range * y };
}

function groundPoint(px, py, size) {
  const x = clamp(px / size.width, 0.012, 0.988);
  const [back, range] = depthRange(x, size);
  return { x, y: clamp((py - back) / range) };
}

function pickLimb(tree, event) {
  const { branches } = getTreeBranches(tree);
  if (!event.detail) return branches[0];
  const box = event.currentTarget.getBoundingClientRect();
  const x = (100 * (event.clientX - box.left)) / box.width;
  const y = (100 * (event.clientY - box.top)) / box.height;
  return branches[closestLimbIndex(branches, x, y)] ?? branches[0];
}

const TreeLayer = memo(function TreeLayer({
  trees,
  size,
  tool,
  selectedId,
  onRemove,
  onInspect,
  onPlaceTree,
  engine,
}) {
  const layer = useRef(null);
  const gesture = useRef(null);
  const ignoreClick = useRef(null);
  const [drag, setDrag] = useState(null);
  const mountedGrove = size.width > 0;
  useLayoutEffect(() => {
    if (!size.width) return;
    const treeSpans = new Map(
      trees.map((tree) => [tree.id, (treeSvgHeight(tree.y, size.height) * 0.85) / size.width]),
    );
    engine.update({ treeSpans });
  }, [engine, trees, size]);
  useEffect(() => {
    if (!mountedGrove || !layer.current) return;
    const byId = new Map(trees.map((tree) => [tree.id, tree]));
    const overlays = new Map(
      Array.from(layer.current.children, (element) => [
        element.dataset.treeId,
        element.querySelector('.terrain-playing-limb'),
      ]),
    );
    return engine.subscribeStrikes(({ treeId, branchId }) => {
      const tree = byId.get(treeId);
      const overlay = overlays.get(treeId);
      const branch = tree && getTreeBranches(tree).branches.find((b) => b.id === branchId);
      if (!overlay || !branch) return;
      overlay.setAttribute('d', limbPath(branch.points));
      overlay.getAnimations().forEach((animation) => animation.cancel());
      overlay.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 300 });
    });
  }, [engine, trees, mountedGrove]);
  useEffect(() => {
    gesture.current = null;
    ignoreClick.current = null;
    setDrag(null);
  }, [tool]);
  function start(event, tree) {
    ignoreClick.current = null;
    if (event.button !== 0 || !event.isPrimary || tool === 'erase' || tool === 'move') return;
    const { left, top } = placement(tree.x, tree.y, size);
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      id: tree.id,
      pointer: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      left,
      top,
      moved: false,
    };
  }
  function track(event) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointer) return;
    const dx = event.clientX - g.clientX,
      dy = event.clientY - g.clientY;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    g.moved = true;
    setDrag({ id: g.id, ...groundPoint(g.left + dx, g.top + dy, size) });
  }
  function finish(event, cancelled) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointer) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(g.pointer))
      event.currentTarget.releasePointerCapture(g.pointer);
    if (g.moved) {
      ignoreClick.current = g.id;
      if (!cancelled) {
        const { x, y } = groundPoint(
          g.left + event.clientX - g.clientX,
          g.top + event.clientY - g.clientY,
          size,
        );
        onPlaceTree(g.id, x, y);
      }
    }
    setDrag(null);
  }
  if (!size.width) return null;
  return (
    <div ref={layer} className="terrain-grove">
      {[...trees]
        .sort((a, b) => a.y - b.y)
        .map((tree) => {
          const pos = drag?.id === tree.id ? drag : tree;
          const h = treeSvgHeight(pos.y, size.height);
          const style = { ...placement(pos.x, pos.y, size), width: h * 0.85, height: h };
          const erase = tool === 'erase',
            selected = tree.id === selectedId;
          const name = `${VOICE_META[tree.voice].species} · ${VOICE_NAMES[tree.voice]}`;
          return (
            <button
              key={tree.id}
              type="button"
              data-tree-id={tree.id}
              className={`terrain-tree ${erase ? 'terrain-erasable' : 'terrain-selectable'}${selected ? ' terrain-selected' : ''}${tree.muted ? ' terrain-muted' : ''}`}
              tabIndex={tool === 'move' ? -1 : 0}
              style={style}
              aria-label={erase ? `Убрать дерево · ${name}` : `Сыграть по дереву · ${name}`}
              title={erase ? 'Убрать дерево' : name}
              onPointerDown={(event) => start(event, tree)}
              onPointerMove={track}
              onPointerUp={(event) => finish(event, false)}
              onPointerCancel={(event) => finish(event, true)}
              onLostPointerCapture={(event) => finish(event, true)}
              onClick={(event) => {
                event.stopPropagation();
                if (ignoreClick.current === tree.id) {
                  ignoreClick.current = null;
                  return;
                }
                if (erase) onRemove(tree.id);
                else onInspect(tree, pickLimb(tree, event), tool === 'inspect');
              }}
            >
              <MiniTreeCrown tree={tree} />
            </button>
          );
        })}
    </div>
  );
});

export default function Landscape({
  trees,
  frame,
  playing,
  mountainMotion = 0.45,
  mountains = DEFAULT_MOUNTAINS,
  selectedMountainId,
  onSelectMountain,
  onPlant,
  onRemove,
  onInspect,
  onPlaceTree,
  tool,
  selectedVoice,
  selectedId,
  engine,
}) {
  const box = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [pointer, setPointer] = useState(null);
  const [keyboard, setKeyboard] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    const measure = () =>
      setSize((previous) => {
        const width = el.clientWidth,
          height = el.clientHeight;
        return previous.width === width && previous.height === height ? previous : { width, height };
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setPointer(null);
    setKeyboard(false);
  }, [tool]);
  const place = tool === 'move' || tool === 'plant';
  function applyPoint({ x, y }) {
    if (tool === 'move' && selectedId) onPlaceTree(selectedId, x, y);
    else if (tool === 'plant') onPlant(x, y);
  }
  function atEvent(event) {
    const rect = box.current.getBoundingClientRect();
    return groundPoint(event.clientX - rect.left, event.clientY - rect.top, size);
  }
  function keyPress(event) {
    if (event.target !== event.currentTarget || !place) return;
    const keys = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] };
    const p = pointer ?? { x: 0.5, y: 0.5 };
    if (keys[event.key]) {
      event.preventDefault();
      const [dx, dy] = keys[event.key];
      setPointer({ x: clamp(p.x + dx, 0.012, 0.988), y: clamp(p.y + dy) });
      setKeyboard(true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      setPointer(p);
      setKeyboard(true);
      applyPoint(p);
    }
  }
  const preview = pointer && place && size.width ? placement(pointer.x, pointer.y, size) : null;
  return (
    <div
      className={`terrain-world terrain-tool-${tool}`}
      ref={box}
      tabIndex={place ? 0 : -1}
      role="group"
      aria-label={
        tool === 'plant'
          ? 'Музыкальный ландшафт. Стрелки выбирают место посадки, Enter сажает дерево.'
          : tool === 'move'
            ? 'Выберите место пересадки, стрелки и Enter.'
            : tool === 'inspect'
              ? 'Выберите дерево, чтобы сыграть по ветвям.'
              : 'Музыкальный ландшафт. Выберите дерево для удаления.'
      }
      onKeyDown={keyPress}
      onBlur={() => {
        setKeyboard(false);
        setPointer(null);
      }}
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse' && place && !event.buttons) {
          setKeyboard(false);
          setPointer(event.target.closest('.terrain-peak') ? null : atEvent(event));
        }
      }}
      onPointerLeave={() => {
        if (!keyboard) setPointer(null);
      }}
      onClick={(event) => {
        if (!place || !size.width) return;
        const p =
          !event.detail && !event.clientX && !event.clientY
            ? (pointer ?? { x: 0.5, y: 0.5 })
            : atEvent(event);
        applyPoint(p);
      }}
    >
      <Terrain
        size={size}
        bass={playing ? (frame?.bass ?? 0) : 0}
        mountainMotion={mountainMotion}
        mountains={mountains}
        selectedMountainId={selectedMountainId}
        onSelectMountain={onSelectMountain}
        engine={engine}
      />
      <TreeLayer
        trees={trees}
        size={size}
        tool={tool}
        selectedId={selectedId}
        onRemove={onRemove}
        onInspect={onInspect}
        onPlaceTree={onPlaceTree}
        engine={engine}
      />
      {preview && (
        <span
          aria-hidden="true"
          className="terrain-preview"
          style={{ ...preview, color: VOICE_META[selectedVoice].color }}
        />
      )}
      {playing && (
        <div
          aria-hidden="true"
          className="terrain-playhead"
          style={{ left: `${100 * clamp(frame?.progress || 0)}%` }}
        />
      )}
    </div>
  );
}
