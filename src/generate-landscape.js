import { INITIAL_TREES } from './garden.js';
import { bassPitch, MOUNTAINS, MOUNTAIN_BOUNDS, MOUNTAIN_WIDTH, mountainsFor } from './mountains.js';
import { chordAtProgress, TOTAL_BEATS } from './score.js';

function shuffled(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const pick = (items, random) => items[Math.floor(random() * items.length)];
const between = (min, max, random) => min + Math.floor(random() * (max - min + 1));
const beatWidth = MOUNTAIN_WIDTH / TOTAL_BEATS;
const minGap = Math.ceil(MOUNTAIN_BOUNDS.gap / beatWidth);

function accents(first, last, count, random) {
  const free = last - first - minGap * (count - 1);
  return Array.from({ length: count }, () => between(0, free, random))
    .sort((a, b) => a - b)
    .map((offset, index) => first + offset + minGap * index);
}

function newRidge({ mountains, score }, random) {
  const [intro, walk, summit, coda] = pick(
    [[2, 4, 5, 2], [2, 3, 6, 2], [3, 3, 5, 2], [2, 3, 5, 3]],
    random,
  );
  const last = between(112, 115, random);
  const firstClimb = accents(25, 51, walk, random);
  const highPass = accents(57, 92, summit, random);
  highPass[0] = Math.min(highPass[0], 65);
  const beats = [
    ...accents(5, 19, intro, random),
    ...firstClimb,
    ...highPass,
    ...accents(98, last - minGap, coda - 1, random),
    last,
  ];

  const visible = highPass.filter((beat) => beat <= 65 || (beat >= 79 && beat <= 85));
  const anchors = new Map([
    [beats[0], 'west'],
    [pick(firstClimb, random), 'white'],
    [pick(visible, random), 'summit'],
    [last, 'east'],
  ]);
  const fixed = new Set(anchors.values());
  const others = shuffled(MOUNTAINS.map(({ id }) => id).filter((id) => !fixed.has(id)), random);
  return Object.fromEntries(beats.map((beat, index) => {
    const id = anchors.get(beat) ?? others.pop();
    const x = beat * beatWidth;
    const low = beat < 25 || beat > 89 || (beat >= 66 && beat <= 78);
    let y;
    if (id === 'summit') y = between(40, 55, random);
    else if (id === 'white') y = between(60, 84, random);
    else if (id === 'east') y = between(104, 114, random);
    else if (index % 2) y = between(low ? 118 : 76, low ? 153 : 120, random);
    else y = between(126, 171, random);
    const midi = id === 'east' ? chordAtProgress(x / MOUNTAIN_WIDTH, score).bass : bassPitch(x, y, score);
    const { level, duration } = mountains[id];
    return [id, { level, duration, x, y, midi }];
  }));
}

const PLANTING = [
  { start: 4, end: 18, share: 0.14 },
  { start: 25, end: 51, share: 0.43 },
  { start: 57, end: 92, share: 0.88 },
  { start: 98, end: 111, share: 1 },
];

function castVoices(trees, sites, random) {
  const available = shuffled(trees, random);
  const positions = new Map();
  function place(voice, beat, section) {
    const { start, end } = PLANTING[section];
    const index = available.findIndex((t) => t.voice === voice && !t.muted && t.music?.level !== 0);
    if (index < 0) return;
    let closest = -1, distance = Infinity;
    for (const [i, site] of sites.entries()) {
      const at = site.x * TOTAL_BEATS;
      if (at >= start && at <= end && Math.abs(at - beat) < distance) {
        distance = Math.abs(at - beat);
        closest = i;
      }
    }
    if (closest < 0) return;
    const [tree] = available.splice(index, 1);
    positions.set(tree.id, sites.splice(closest, 1)[0]);
  }
  place('strings', 5, 0);
  const [call, reply] = shuffled(['flute', 'harp'], random);
  place(call, between(63, 72, random), 2);
  place(reply, between(73, 82, random), 2);
  place('harp', 110, 3);
  place('strings', between(60, 89, random), 2);
  for (const tree of available) positions.set(tree.id, sites.pop());
  return trees.map((tree) => ({ ...tree, ...positions.get(tree.id) }));
}

function newGrove(source, mountains, random) {
  const trees = source.length ? source : INITIAL_TREES;
  const sites = [];
  const peaks = mountainsFor(mountains).map(({ progress }) => progress * TOTAL_BEATS);
  for (const { start, end, share } of PLANTING) {
    const neighbours = peaks.filter((beat) => beat >= start - 2 && beat <= end + 2);
    const target = Math.round(share * trees.length);
    const planted = [];
    while (sites.length < target) {
      let best, clearance = -1;
      for (let attempt = 0; attempt < 24; attempt++) {
        const anchor = neighbours.length && random() < 0.65 ? pick(neighbours, random) : null;
        const left = anchor === null ? start : Math.max(start, anchor - 4.5);
        const right = anchor === null ? end : Math.min(end, anchor + 4.5);
        const beat = sites.length === 0 && start === 4 ? 4 + random() * 3 : left + random() * (right - left);
        const x = beat / TOTAL_BEATS;
        const y = 0.1 + random() * (x < 0.38 || x > 0.83 ? 0.51 : 0.74);
        const distance = planted.reduce(
          (d, p) => Math.min(d, Math.hypot((p.x - x) * 24, (p.y - y) * 2.65)), Infinity,
        );
        if (distance > clearance) {
          best = { x, y };
          clearance = distance;
        }
        if (distance >= 1) break;
      }
      planted.push(best);
      sites.push(best);
    }
  }
  return castVoices(trees, sites, random);
}

export function generateLandscape(garden, scope, random = Math.random) {
  const changes = {};
  if (scope === 'all' || scope === 'mountains') changes.mountains = newRidge(garden, random);
  if (scope === 'all' || scope === 'trees')
    changes.trees = newGrove(garden.trees, changes.mountains ?? garden.mountains, random);
  return changes;
}
