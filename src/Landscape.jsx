import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { closestLimbIndex, limbPath, MiniTreeCrown } from './TreeGeometry.jsx';
import { getTreeBranches } from './branches.js';
import { treeSvgHeight } from './tree-phrase.js';
import {
  bankY, projection, placement, groundPoint, plantingX, treeSpan,
  dragTreePosition, stepTreeX, TREE_DRAG_THRESHOLD,
} from './tree-position.js';
import { createMountainMotion } from './mountain-motion.js';
import { mountainProfile } from './mountain-profile.js';
import {
  DEFAULT_MOUNTAINS,
  mountainsFor,
  MOUNTAIN_BOUNDS,
  MOUNTAIN_WIDTH,
  MOUNTAIN_HEIGHT,
  mountainProjection,
  summitX,
} from './mountains.js';
import { TOTAL_BEATS } from './score.js';
import { pitchName } from './pitch-name.js';
import { VOICE_META } from './garden.js';
import './landscape.css';

const WIDTH = MOUNTAIN_WIDTH;
const HEIGHT = MOUNTAIN_HEIGHT;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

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

function peak(ctx, x, y, width, height, palette, seed) {
  const random = randomSource(seed * 97);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 200, height / 120);
  const face = (side) =>
    Array.from({ length: 121 }, (_, i) => {
      const x = side * i;
      return [x, 120 * (1 - mountainProfile(seed, x / 120))];
    });
  const left = face(-1).reverse();
  const right = face(1);
  const bend = (random() - 0.3) * 30;
  const ridge = roughLine(
    [
      [0, 0],
      [1, 10],
      [-1, 19],
      [2, 29],
      [1 + bend * 0.15, 39],
      [5 + bend * 0.3, 49],
      [3 + bend * 0.55, 60],
      [8 + bend * 0.8, 78],
      [5 + bend * 0.85, 89],
      [15 + bend, 108],
      [13 + bend, 124],
    ],
    random,
    1.4,
    4,
  );
  const boundary = polygon([...left, ...right.slice(1), [120, 126], [-120, 126]]);
  ctx.clip(boundary);
  fill(ctx, boundary, palette.light);
  const shade = polygon([...ridge, [120, 126], ...right.slice().reverse()]);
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

function paintMountains(ctx, peaks) {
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
  for (const { x, y, width, height, palette, seed } of peaks) {
    peak(ctx, x, y, width, height, palettes[palette], seed);
  }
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

const PeakMarkers = memo(function PeakMarkers({ peaks, drag, size, selectedId, onSelect, onPreview, onMove, engine }) {
  const peaksFromWest = useMemo(() => [...peaks].sort((a, b) => a.x - b.x), [peaks]);
  const [sounding, setSounding] = useState(null);
  const gesture = useRef(null);
  const ignoreClick = useRef(null);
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
  const { sx, sy, offsetY } = mountainProjection(size.width, size.height);
  const limitY = (y) => clamp(Math.round(y), MOUNTAIN_BOUNDS.minY, MOUNTAIN_BOUNDS.maxY);
  function start(event, id, x, y) {
    if (!onMove || !event.isPrimary || event.button !== 0 || gesture.current) return;
    ignoreClick.current = null;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      id, x, y, pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
      offset: event.clientY - (box.top + box.height / 2),
    };
  }
  function position(event, g) {
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    const layer = event.currentTarget.parentElement.getBoundingClientRect();
    const x = Math.abs(dx) < Math.max(5, Math.abs(dy) * 0.15)
      ? g.x
      : summitX(peaks, g.id, g.x + Math.round((dx * WIDTH) / layer.width));
    const localY = ((event.clientY - g.offset - layer.top) * size.height) / layer.height;
    const y = Math.abs(dy) < Math.max(5, Math.abs(dx) * 0.15)
      ? g.y
      : limitY((localY - offsetY) / sy);
    return { id: g.id, x, y };
  }
  function track(event) {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    if (!g.preview && Math.max(Math.abs(event.clientX - g.startX), Math.abs(event.clientY - g.startY)) < 5)
      return;
    const next = position(event, g);
    if (next.x === g.preview?.x && next.y === g.preview?.y) return;
    g.preview = next;
    onPreview(next);
  }
  function finish(event, cancelled) {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    gesture.current = null;
    if (!g.preview) return;
    ignoreClick.current = g.id;
    onPreview(null);
    if (cancelled) return;
    const { x, y } = position(event, g);
    if (x !== g.x || y !== g.y) onMove(g.id, y === g.y ? { x } : { x, y });
  }
  return (
    <div className="terrain-peaks" role="group" aria-label="Играющие вершины">
      {peaksFromWest.map(({ id, name, x, y, midi, level }, index) => {
        const pos = drag?.id === id ? drag : { x, y };
        const gap = Math.min(x - (peaksFromWest[index - 1]?.x ?? 0),
          (peaksFromWest[index + 1]?.x ?? WIDTH) - x);
        const label = name + ' · ' + pitchName(midi) + ' · ' + Math.round(level * 100) + '%';
        return (
          <button
            key={id}
            type="button"
            className="terrain-peak"
            data-mountain-id={id}
            data-sounding={sounding === id || undefined}
            data-muted={level === 0 || undefined}
            style={{ left: (pos.x / WIDTH) * 100 + '%', top: offsetY + pos.y * sy, maxWidth: gap * sx * 1.6 }}
            aria-pressed={selectedId === id}
            aria-label={'Настроить вершину ' + label}
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
            title={label + '\n← → время пика · ↑ ↓ высота горы · Shift для точного шага'}
            onPointerDown={(event) => start(event, id, x, y)}
            onPointerMove={track}
            onPointerUp={(event) => finish(event, false)}
            onPointerCancel={(event) => finish(event, true)}
            onLostPointerCapture={(event) => finish(event, true)}
            onKeyDown={(event) => {
              if (!onMove || gesture.current || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
              event.preventDefault();
              if (event.repeat) return;
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                const direction = event.key === 'ArrowLeft' ? -1 : 1;
                const step = event.shiftKey ? 1 : WIDTH / TOTAL_BEATS;
                const next = summitX(peaks, id, x + direction * step, direction);
                if (next !== x) onMove(id, { x: next });
              } else {
                const step = event.shiftKey ? 1 : 8;
                const next = limitY(y + (event.key === 'ArrowUp' ? -step : step));
                if (next !== y) onMove(id, { y: next });
              }
            }}
            onClick={(event) => {
              event.stopPropagation();
              if (event.detail && ignoreClick.current === id) {
                ignoreClick.current = null;
                return;
              }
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
  ridge,
  mountainMotion,
  mountains,
  previewMountains,
  drag,
  onPreviewMountain,
  selectedMountainId,
  onSelectMountain,
  onMoveMountain,
  engine,
}) {
  const skyRef = useRef(null),
    rockRef = useRef(null),
    groundRef = useRef(null);
  const motion = useRef(null);
  const markers = useMemo(() => mountainsFor(mountains), [mountains]);
  const peaks = useMemo(() => previewMountains === mountains ? markers : mountainsFor(previewMountains),
    [markers, previewMountains, mountains]);
  const painted = useRef(null);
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
    const resized = painted.current?.size !== size;
    if (!resized) {
      const previous = painted.current.peaks;
      if (peaks.every(({ id, x, y, width }, i) => {
        const old = previous[i];
        return id === old.id && x === old.x && y === old.y && width === old.width;
      })) return;
    }
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    const { sx, sy, left } = projection(width, height);
    for (const [ref, draw] of [
      [skyRef, sky],
      [rockRef, paintMountains],
      [groundRef, ground],
    ]) {
      if (!resized && ref !== rockRef) continue;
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
      draw(ctx, peaks);
    }
    painted.current = { size, peaks };
  }, [size, peaks]);
  const { sy, offsetY } = mountainProjection(size.width, size.height);
  return (
    <div className="terrain-layers">
      <canvas ref={skyRef} aria-hidden="true" />
      <canvas ref={rockRef} className="terrain-rock" aria-hidden="true" />
      <canvas ref={groundRef} aria-hidden="true" />
      {ridge && !drag && (
        <div className="terrain-ridge" aria-hidden="true">
          <span style={{
            left: ridge.progress * 100 + '%',
            top: offsetY + ridge.y * sy,
            opacity: Math.min(1, Math.sqrt(ridge.gain) * 2),
            transform: `translate(-50%, -50%) scale(${0.8 + 0.8 * ridge.gain})`,
          }} />
        </div>
      )}
      <PeakMarkers
        peaks={markers}
        drag={drag}
        size={size}
        selectedId={selectedMountainId}
        onSelect={onSelectMountain}
        onPreview={onPreviewMountain}
        onMove={onMoveMountain}
        engine={engine}
      />
    </div>
  );
});

const VOICE_NAMES = { bass: 'Контрабас', strings: 'Струнные', flute: 'Флейта', harp: 'Арфа' };
function pickLimb(tree, event) {
  const { branches } = getTreeBranches(tree);
  if (!event.detail) return branches[0];
  const box = event.currentTarget.getBoundingClientRect();
  const x = (100 * (event.clientX - box.left)) / box.width;
  const y = (100 * (event.clientY - box.top)) / box.height;
  return branches[closestLimbIndex(branches, x, y)] ?? branches[0];
}

const TreeLayer = memo(function TreeLayer({
  onTreeSpans,
  trees,
  drag,
  onPreview,
  onFocusTree,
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
  const mountedGrove = size.width > 0;
  useLayoutEffect(() => {
    if (!size.width) return;
    const treeSpans = new Map(trees.map((tree) => [tree.id, treeSpan(tree.y, size)]));
    engine.update({ trees, treeSpans });
    onTreeSpans(treeSpans);
  }, [engine, trees, size, onTreeSpans]);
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
    onPreview(null);
  }, [tool, trees, size, onPreview]);
  function start(event, tree) {
    if (event.button !== 0 || !event.isPrimary || gesture.current || tool === 'erase' || tool === 'move') return;
    ignoreClick.current = null;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      tree,
      pointer: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
    };
  }
  function position(event, g) {
    return dragTreePosition(g.tree, event.clientX - g.clientX, event.clientY - g.clientY, size);
  }
  function track(event) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointer) return;
    if (!g.preview && Math.max(Math.abs(event.clientX - g.clientX), Math.abs(event.clientY - g.clientY)) < TREE_DRAG_THRESHOLD)
      return;
    const next = position(event, g);
    if (next.x === g.preview?.x && next.y === g.preview?.y) return;
    g.preview = next;
    onPreview({ tree: { ...g.tree, ...next }, span: treeSpan(next.y, size) });
  }
  function finish(event, cancelled) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointer) return;
    gesture.current = null;
    if (!g.preview) return;
    ignoreClick.current = g.tree.id;
    onPreview(null);
    if (cancelled) return;
    const { x, y } = position(event, g);
    if (x !== g.tree.x || y !== g.tree.y) onPlaceTree(g.tree.id, x, y);
  }
  function shiftTime(event, tree) {
    if (gesture.current || tool === 'erase' || tool === 'move' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    if (event.repeat) return;
    const x = stepTreeX(tree.x, event.key === 'ArrowLeft' ? -1 : 1, event.shiftKey);
    if (x !== tree.x) onPlaceTree(tree.id, x, tree.y);
  }
  if (!size.width) return null;
  return (
    <div ref={layer} className="terrain-grove">
      {[...trees]
        .sort((a, b) => a.y - b.y)
        .map((tree) => {
          const moving = drag?.id === tree.id;
          const pos = moving ? drag : tree;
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
              data-moving={moving || undefined}
              className={`terrain-tree ${erase ? 'terrain-erasable' : 'terrain-selectable'}${selected ? ' terrain-selected' : ''}${tree.muted ? ' terrain-muted' : ''}`}
              tabIndex={tool === 'move' ? -1 : 0}
              style={style}
              aria-label={erase ? `Убрать дерево · ${name}` : `Сыграть по дереву · ${name}`}
              title={erase ? 'Убрать дерево' : name + '\nПеретащите влево или вправо, чтобы сдвинуть вступление.\n← → одна доля · с Shift — десятая доли'}
              aria-keyshortcuts={erase || tool === 'move' ? undefined : 'ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight'}
              onFocus={() => onFocusTree(tree.id)}
              onBlur={() => onFocusTree(null)}
              onKeyDown={(event) => shiftTime(event, tree)}
              onPointerDown={(event) => start(event, tree)}
              onPointerMove={track}
              onPointerUp={(event) => finish(event, false)}
              onPointerCancel={(event) => finish(event, true)}
              onLostPointerCapture={(event) => finish(event, true)}
              onClick={(event) => {
                event.stopPropagation();
                if (event.detail && ignoreClick.current === tree.id) {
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
  onTreeSpans,
  trees,
  treeDrag,
  onPreviewTree,
  onFocusTree,
  frame,
  playing,
  mountainMotion = 0.45,
  mountains = DEFAULT_MOUNTAINS,
  previewMountains = mountains,
  drag,
  onPreviewMountain,
  selectedMountainId,
  onSelectMountain,
  onMoveMountain,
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
      setPointer({ x: plantingX(p.x + dx), y: clamp(p.y + dy) });
      setKeyboard(true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      setPointer(p);
      setKeyboard(true);
      applyPoint(p);
    }
  }
  const preview = pointer && place && size.width && !treeDrag ? placement(pointer.x, pointer.y, size) : null;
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
          setPointer(event.target.closest('.terrain-peak, .terrain-selectable') ? null : atEvent(event));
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
        ridge={playing ? frame?.ridge : null}
        mountainMotion={mountainMotion}
        mountains={mountains}
        previewMountains={previewMountains}
        drag={drag}
        onPreviewMountain={onPreviewMountain}
        selectedMountainId={selectedMountainId}
        onSelectMountain={onSelectMountain}
        onMoveMountain={onMoveMountain}
        engine={engine}
      />
      <TreeLayer
        onTreeSpans={onTreeSpans}
        trees={trees}
        drag={treeDrag}
        onPreview={onPreviewTree}
        onFocusTree={onFocusTree}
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
      {(playing || frame?.progress > 0) && (
        <div
          aria-hidden="true"
          className="terrain-playhead"
          style={{ left: `${100 * clamp(frame?.progress || 0)}%` }}
        />
      )}
    </div>
  );
}
