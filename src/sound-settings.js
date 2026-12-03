import { NOTE_LIMITS, VOICES } from './score.js';

export const SOUND_LAYERS = [
  { id: 'master', label: 'Общая громкость', default: 0.89 },
  { id: 'bass', label: 'Фоновый контрабас', default: 1 },
  { id: 'mountains', label: 'Бас гор', default: 1 },
  { id: 'orchestra', label: 'Оркестровое сопровождение', default: 1 },
  { id: 'arpeggio', label: 'Арпеджио курсора', default: 1 },
  { id: 'manual', label: 'Игра на ветвях', default: 1 },
  { id: 'preview', label: 'Проба голоса и посадка', default: 1 },
  { id: 'wood', label: 'Деревянный резонанс ветвей', default: 1 },
  { id: 'tone', label: 'Нотный тембр ветвей', default: 1 },
  { id: 'room', label: 'Отражения зала', default: 0.35 },
];

export const VOICE_ROUTES = [
  { id: 'score', label: 'Партитура' },
  { id: 'arpeggio', label: 'Арпеджио' },
  { id: 'manual', label: 'Вручную' },
  { id: 'preview', label: 'Проба' },
];

export const VOICE_PARAMS = [
  { id: 'attack', label: 'Атака', min: 0.001, max: 1, step: 0.001, unit: 'с' },
  { id: 'release', label: 'Затухание', min: 0.01, max: 2, step: 0.001, unit: 'с' },
  { id: 'cutoff', label: 'Срез фильтра', min: 80, max: 12000, step: 1, unit: 'Гц' },
  { id: 'harmonics', label: 'Дополнительные осцилляторы', min: 0, max: 1, step: 0.01, unit: '' },
  {
    id: 'vibratoDepth',
    label: 'Глубина вибрато',
    min: 0,
    max: 30,
    step: 0.1,
    unit: 'центов',
    voice: 'flute',
  },
  { id: 'vibratoRate', label: 'Частота вибрато', min: 0.5, max: 12, step: 0.1, unit: 'Гц', voice: 'flute' },
  { id: 'pan', label: 'Панорама', min: -1, max: 1, step: 0.01, unit: '' },
  { id: 'octave', label: 'Октава', min: -2, max: 2, step: 1, unit: '' },
];

export const WAVEFORMS = [
  { id: 'native', label: 'Исходная' },
  { id: 'sine', label: 'Синус' },
  { id: 'triangle', label: 'Треугольник' },
  { id: 'sawtooth', label: 'Пила' },
  { id: 'square', label: 'Прямоугольник' },
];

const voiceDefaults = {
  bass: { attack: 0.036, release: 0.17, cutoff: 490 },
  strings: { attack: 0.22, release: 0.37, cutoff: 1460 },
  flute: { attack: 0.095, release: 0.15, cutoff: 3000, vibratoDepth: 9, vibratoRate: 5.1 },
  harp: { attack: 0.009, release: 0.24, cutoff: 3200 },
};

export const DEFAULT_PREVIEW = { midi: null, duration: 0.85, velocity: 0.78 };

export const DEFAULT_SOUND = {
  layers: Object.fromEntries(SOUND_LAYERS.map((layer) => [layer.id, layer.default])),
  routes: Object.fromEntries(
    VOICES.map(({ id }) => [id, Object.fromEntries(VOICE_ROUTES.map(({ id: route }) => [route, 1]))]),
  ),
  previews: Object.fromEntries(VOICES.map(({ id }) => [id, { ...DEFAULT_PREVIEW }])),
  voices: Object.fromEntries(
    VOICES.map(({ id }) => [
      id,
      { ...voiceDefaults[id], octave: 0, pan: 0, harmonics: 1, waveform: 'native' },
    ]),
  ),
};

function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function normalizeSound(input) {
  if (!input || typeof input !== 'object') return DEFAULT_SOUND;
  const layers = Object.fromEntries(
    SOUND_LAYERS.map(({ id, default: initial }) => [id, bounded(input.layers?.[id], 0, 1, initial)]),
  );
  const voices = {};
  const routes = {};
  const previews = {};
  for (const { id } of VOICES) {
    const source = input.voices?.[id];
    const patch = { ...DEFAULT_SOUND.voices[id] };
    for (const param of VOICE_PARAMS) {
      if (param.voice && param.voice !== id) continue;
      patch[param.id] = bounded(source?.[param.id], param.min, param.max, patch[param.id]);
    }
    patch.octave = Math.round(patch.octave);
    if (WAVEFORMS.some(({ id: name }) => name === source?.waveform)) patch.waveform = source.waveform;
    voices[id] = patch;
    routes[id] = Object.fromEntries(
      VOICE_ROUTES.map(({ id: route }) => [route, bounded(input.routes?.[id]?.[route], 0, 1, 1)]),
    );
    const preview = input.previews?.[id];
    previews[id] = {
      midi: Number.isFinite(preview?.midi)
        ? Math.round(bounded(preview.midi, NOTE_LIMITS.low, NOTE_LIMITS.high, null))
        : null,
      duration: bounded(
        preview?.duration,
        NOTE_LIMITS.shortest,
        NOTE_LIMITS.longest,
        DEFAULT_PREVIEW.duration,
      ),
      velocity: bounded(preview?.velocity, 0, 1, DEFAULT_PREVIEW.velocity),
    };
  }
  return { layers, voices, routes, previews };
}

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

function validPreview([id, preview]) {
  if (!Object.hasOwn(DEFAULT_SOUND.previews, id) || !record(preview)) return false;
  return Object.entries(preview).every(([key, value]) => {
    switch (key) {
      case 'midi':
        return (
          value === null || (Number.isInteger(value) && inRange(value, NOTE_LIMITS.low, NOTE_LIMITS.high))
        );
      case 'duration':
        return inRange(value, NOTE_LIMITS.shortest, NOTE_LIMITS.longest);
      case 'velocity':
        return inRange(value, 0, 1);
      default:
        return false;
    }
  });
}

export function isValidSound(value) {
  if (value === undefined) return true;
  if (!record(value) || Object.keys(value).some((key) => !Object.hasOwn(DEFAULT_SOUND, key))) return false;
  if (
    value.layers !== undefined &&
    (!record(value.layers) ||
      Object.entries(value.layers).some(
        ([id, level]) => !Object.hasOwn(DEFAULT_SOUND.layers, id) || !inRange(level, 0, 1),
      ))
  )
    return false;
  if (
    value.previews !== undefined &&
    (!record(value.previews) || !Object.entries(value.previews).every(validPreview))
  )
    return false;
  if (
    value.routes !== undefined &&
    (!record(value.routes) ||
      !Object.entries(value.routes).every(
        ([id, row]) =>
          Object.hasOwn(DEFAULT_SOUND.routes, id) &&
          record(row) &&
          Object.entries(row).every(
            ([route, level]) => Object.hasOwn(DEFAULT_SOUND.routes[id], route) && inRange(level, 0, 1),
          ),
      ))
  )
    return false;
  if (value.voices === undefined) return true;
  if (!record(value.voices)) return false;
  return Object.entries(value.voices).every(([id, patch]) => {
    if (!Object.hasOwn(DEFAULT_SOUND.voices, id) || !record(patch)) return false;
    return Object.entries(patch).every(([key, setting]) => {
      if (key === 'waveform') return WAVEFORMS.some((wave) => wave.id === setting);
      const param = VOICE_PARAMS.find((p) => p.id === key && (!p.voice || p.voice === id));
      return (
        param && inRange(setting, param.min, param.max) && (key !== 'octave' || Number.isInteger(setting))
      );
    });
  });
}
