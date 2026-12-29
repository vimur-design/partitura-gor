import { chordAtProgress, NOTE_LIMITS, TOTAL_BEATS } from './score.js';
export { scoreTime as peakTime } from './score.js';
import { mountainProfile } from './mountain-profile.js';

export const MOUNTAIN_WIDTH = 1200;
export const MOUNTAIN_HEIGHT = 420;
export const MOUNTAIN_MIDI_MIN = 24;
export const MOUNTAIN_MIDI_MAX = 59;
export const MOUNTAIN_BOUNDS = {
  minX: 44, maxX: 1156, minY: 36, maxY: 174, gap: 54, manualGap: 24,
};

function summit(id, name, x, y, width, height, palette, seed, midi, level) {
  return { id, name, x, y, width, height, palette, seed, midi, level, progress: x / MOUNTAIN_WIDTH };
}

export const MOUNTAINS = [
  summit('mist', 'Туманная', 97, 102, 375, 144, 'mist', 22, 34, 0.64),
  summit('silver', 'Серебряная', 452, 87, 385, 150, 'mist', 46, 41, 0.73),
  summit('distant', 'Дальняя', 645, 116, 307, 128, 'mist', 37, 41, 0.72),
  summit('moon', 'Лунная', 1062, 62, 338, 184, 'mist', 12, 31, 0.68),
  summit('west', 'Западная', 54, 158, 333, 98, 'far', 95, 38, 0.78),
  summit('slate', 'Сланцевая', 509, 136, 418, 109, 'far', 55, 33, 0.77),
  summit('east', 'Восточная', 1146, 104, 354, 146, 'far', 42, 38, 0.8),
  summit('white', 'Белая', 283, 62, 492, 198, 'main', 64, 31, 0.84),
  summit('pine', 'Сосновая', 147, 152, 229, 110, 'rock', 101, 41, 0.74),
  summit('granite', 'Гранитная', 946, 98, 344, 160, 'rock', 25, 40, 0.8),
  summit('summit', 'Высокая', 823, 37, 396, 221, 'main', 11, 36, 0.9),
  summit('river', 'Речная', 696, 166, 178, 99, 'rock', 133, 34, 0.82),
  summit('evening', 'Вечерняя', 1100, 158, 312, 104, 'far', 48, 33, 0.64),
];

const DEFAULT_DURATION = 1.4;
export const DEFAULT_MOUNTAINS = Object.fromEntries(
  MOUNTAINS.map(({ id, midi, level }) => [id, { midi, level, duration: DEFAULT_DURATION }]),
);

export function elevation(y) {
  const { minY, maxY } = MOUNTAIN_BOUNDS;
  return (maxY - y) / (maxY - minY);
}

export function bassPitch(x, y, score) {
  const chord = chordAtProgress(x / MOUNTAIN_WIDTH, score);
  const target = 29 + 20 * elevation(y);
  const pitches = chord.pitchClasses.map((pitch) => pitch + 12 * Math.round((target - pitch) / 12));
  return pitches.reduce((best, n) => (Math.abs(target - n) < Math.abs(target - best) ? n : best));
}

export function summitX(peaks, id, target, direction = 0) {
  const { minX, maxX, manualGap } = MOUNTAIN_BOUNDS;
  const current = peaks.find((p) => p.id === id).x;
  if (!Number.isFinite(target) || target === current) return current;
  const others = peaks.filter((p) => p.id !== id).map((p) => p.x).sort((a, b) => a - b);
  let best = current;
  let distance = Infinity;
  let left = minX;
  for (const x of [...others, maxX + manualGap]) {
    const right = x - manualGap;
    if (right >= left) {
      const next = Math.max(left, Math.min(right, target));
      const gap = Math.abs(target - next);
      if (gap < distance && (!direction || (next - current) * direction > 0)) {
        best = next;
        distance = gap;
      }
    }
    left = x + manualGap;
  }
  return best;
}

function movedPitch(peak, x, y, score) {
  const { midi } = peak;
  if (y === peak.y) return midi;
  const from = bassPitch(x, peak.y, score);
  const to = bassPitch(x, y, score);
  let next = to;
  if (midi !== from) {
    const chord = chordAtProgress(x / MOUNTAIN_WIDTH, score);
    const tones = [];
    for (let n = MOUNTAIN_MIDI_MIN; n <= MOUNTAIN_MIDI_MAX; n++)
      if (chord.pitchClasses.includes(n % 12)) tones.push(n);
    const steps = tones.indexOf(to) - tones.indexOf(from);
    const direction = Math.sign(peak.y - y);
    const choices = tones.filter((n) => direction * (n - midi) > 0);
    if (direction < 0) choices.reverse();
    const count = Math.max(Math.abs(steps), tones.includes(midi) ? 0 : 1);
    next = choices[Math.min(count, choices.length) - 1] ?? midi;
  }
  return next;
}

export function moveSummit(settings, id, position, score) {
  const peaks = mountainsFor(settings);
  const peak = peaks.find((p) => p.id === id);
  if (!peak) return settings;
  const { minY, maxY } = MOUNTAIN_BOUNDS;
  const x = summitX(peaks, id, position.x);
  const y = Number.isFinite(position.y) ? Math.max(minY, Math.min(maxY, position.y)) : peak.y;
  if (x === peak.x && y === peak.y) return settings;
  const midi = movedPitch(peak, x, y, score);
  const patch = midi === peak.midi ? { x, y } : { x, y, midi };
  const previous = { ...settings[id], x: peak.x };
  return { ...settings, [id]: updateMountain(previous, patch) };
}

export function updateMountain(note, patch) {
  const next = { ...note, ...patch };
  if (patch.midi !== undefined) delete next.extendedMidi;
  if (note.timing) {
    const timing = { ...note.timing };
    if (patch.x !== undefined && patch.x !== note.x) delete timing.beat;
    if (patch.duration !== undefined) delete timing.duration;
    if (Object.keys(timing).length) next.timing = timing;
    else delete next.timing;
  }
  return next;
}

export function slopeScale(duration = DEFAULT_DURATION) {
  return (2 * duration) / (duration + DEFAULT_DURATION);
}

export function mountainsFor(settings) {
  const peaks = MOUNTAINS.map((peak) => {
    const note = settings?.[peak.id];
    const x = note?.x ?? peak.x;
    const y = note?.y ?? peak.y;
    return {
      ...peak,
      x,
      y,
      width: peak.width * (0.5 + 0.5 * slopeScale(note?.duration)),
      height: peak.height + peak.y - y,
      progress: x / MOUNTAIN_WIDTH,
      midi: note?.extendedMidi ?? note?.midi ?? peak.midi,
      level: note?.level ?? peak.level,
    };
  });
  if (peaks.every(({ id }) => settings?.[id]?.x !== undefined)) return peaks.sort((a, b) => a.y - b.y);
  const painted = new Set();
  function paint(peak) {
    if (painted.has(peak)) return;
    for (const other of peaks) {
      if (other.y >= peak.y || painted.has(other)) continue;
      const offset = (peak.x - other.x) / (other.width * 0.6);
      const y = other.y + other.height * (1 - mountainProfile(other.seed, offset));
      if (y < peak.y) paint(other);
    }
    painted.add(peak);
  }
  peaks.forEach(paint);
  return [...painted];
}

function separatedPeaks(settings) {
  const xs = MOUNTAINS.map(({ id, x }) => settings[id].x ?? x).sort((a, b) => a - b);
  return xs.every((x, i) => i === 0 || x - xs[i - 1] >= MOUNTAIN_BOUNDS.manualGap);
}

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function validTiming(timing) {
  return record(timing) && Object.keys(timing).length > 0 &&
    Object.entries(timing).every(([key, value]) => Number.isFinite(value) &&
      (key === 'beat' ? value >= 0 && value < TOTAL_BEATS :
        key === 'duration' && value >= NOTE_LIMITS.shortest && value <= 16));
}

export function normalizeMountains(input, { strict = false } = {}) {
  function valid(test) {
    if (strict && !test) throw new Error('В файле повреждены настройки нот гор.');
    return test;
  }

  if (input === undefined || !valid(record(input))) return DEFAULT_MOUNTAINS;
  if (strict) valid(Object.keys(input).every((id) => Object.hasOwn(DEFAULT_MOUNTAINS, id)));
  const { minX, maxX, minY, maxY } = MOUNTAIN_BOUNDS;
  const result = Object.fromEntries(
    MOUNTAINS.map(({ id }) => {
      const defaults = DEFAULT_MOUNTAINS[id];
      const saved = Object.hasOwn(input, id) ? input[id] : undefined;
      if (saved === undefined || !valid(record(saved))) return [id, { ...defaults }];
      if (strict)
        valid(Object.keys(saved).every((key) =>
          ['x', 'y', 'timing', 'extendedMidi'].includes(key) || Object.hasOwn(defaults, key)));
      const { x, y } = saved;
      const positioned =
        (Object.hasOwn(saved, 'x') || Object.hasOwn(saved, 'y')) &&
        valid(Number.isFinite(x) && x >= minX && x <= maxX && Number.isFinite(y) && y >= minY && y <= maxY);
      const validMidi =
        Number.isInteger(saved.midi) && saved.midi >= MOUNTAIN_MIDI_MIN && saved.midi <= MOUNTAIN_MIDI_MAX;
      const validLevel = Number.isFinite(saved.level) && saved.level >= 0 && saved.level <= 1;
      const validDuration =
        Number.isFinite(saved.duration) &&
        saved.duration >= NOTE_LIMITS.shortest &&
        saved.duration <= NOTE_LIMITS.longest;
      return [
        id,
        {
          midi: saved.midi !== undefined && valid(validMidi) ? saved.midi : defaults.midi,
          level: saved.level !== undefined && valid(validLevel) ? saved.level : defaults.level,
          duration: saved.duration !== undefined && valid(validDuration) ? saved.duration : defaults.duration,
          ...(saved.timing !== undefined && valid(validTiming(saved.timing)) && { timing: { ...saved.timing } }),
          ...(saved.extendedMidi !== undefined &&
            valid(Number.isInteger(saved.extendedMidi) && saved.extendedMidi >= -12 && saved.extendedMidi <= 144) &&
            { extendedMidi: saved.extendedMidi }),
          ...(positioned && { x, y }),
        },
      ];
    }),
  );
  if (!valid(separatedPeaks(result))) {
    for (const note of Object.values(result)) {
      delete note.x;
      delete note.y;
    }
  }
  return result;
}

export function mountainProjection(width, height) {
  if (!width || !height) return { sx: 0, sy: 0, offsetY: 0 };
  const maxRise = height * (0.6 - MOUNTAIN_BOUNDS.minY / MOUNTAIN_HEIGHT);
  const skyFit = (height * 0.6 - 36) / (1.1 * maxRise);
  const verticalFit = Math.min(1, Math.max(0.74, width / (2.25 * height)), Math.max(0.74, skyFit));
  return {
    sx: width / MOUNTAIN_WIDTH,
    sy: (height / MOUNTAIN_HEIGHT) * verticalFit,
    offsetY: height * 0.6 * (1 - verticalFit),
  };
}
