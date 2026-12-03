import { NOTE_LIMITS } from './score.js';

export const MOUNTAIN_WIDTH = 1200;
export const MOUNTAIN_HEIGHT = 420;
export const MOUNTAIN_MIDI_MIN = 24;
export const MOUNTAIN_MIDI_MAX = 59;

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

export const DEFAULT_MOUNTAINS = Object.fromEntries(
  MOUNTAINS.map(({ id, midi, level }) => [id, { midi, level, duration: 1.4 }]),
);

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function normalizeMountains(input, { strict = false } = {}) {
  function valid(test) {
    if (strict && !test) throw new Error('В файле повреждены настройки нот гор.');
    return test;
  }

  if (input === undefined || !valid(record(input))) return DEFAULT_MOUNTAINS;
  if (strict) valid(Object.keys(input).every((id) => Object.hasOwn(DEFAULT_MOUNTAINS, id)));
  return Object.fromEntries(
    MOUNTAINS.map(({ id }) => {
      const defaults = DEFAULT_MOUNTAINS[id];
      const saved = Object.hasOwn(input, id) ? input[id] : undefined;
      if (saved === undefined || !valid(record(saved))) return [id, { ...defaults }];
      if (strict) valid(Object.keys(saved).every((key) => Object.hasOwn(defaults, key)));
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
        },
      ];
    }),
  );
}

export function mountainProjection(width, height) {
  if (!width || !height) return { sx: 0, sy: 0, offsetY: 0 };
  const verticalFit = Math.min(1, Math.max(0.74, width / (2.25 * height)));
  return {
    sx: width / MOUNTAIN_WIDTH,
    sy: (height / MOUNTAIN_HEIGHT) * verticalFit,
    offsetY: height * 0.6 * (1 - verticalFit),
  };
}
