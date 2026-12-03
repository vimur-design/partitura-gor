export const VOICES = [
  { id: 'bass', name: 'Контрабас' },
  { id: 'strings', name: 'Струнные' },
  { id: 'flute', name: 'Флейта' },
  { id: 'harp', name: 'Арфа' },
];

export const DEFAULT_BPM = 80;
export const BEATS_PER_BAR = 4;
const STEPS_PER_BAR = BEATS_PER_BAR * 2;
export const SECTIONS = [
  { name: 'Вступление', startBar: 1, endBar: 6 },
  { name: 'Развитие', startBar: 7, endBar: 14 },
  { name: 'Кульминация', startBar: 15, endBar: 24 },
  { name: 'Кода', startBar: 25, endBar: 30 },
];
export const TOTAL_BARS = SECTIONS.at(-1).endBar;
export const TOTAL_BEATS = TOTAL_BARS * BEATS_PER_BAR;

export const CHORDS = {
  Dm: { name: 'Dm', pitchClasses: [2, 5, 9], bass: 38, upper: [62, 65, 69] },
  'B♭': { name: 'B♭', pitchClasses: [10, 2, 5], bass: 34, upper: [62, 65, 70] },
  F: { name: 'F', pitchClasses: [5, 9, 0], bass: 41, upper: [60, 65, 69] },
  C: { name: 'C', pitchClasses: [0, 4, 7], bass: 36, upper: [60, 64, 67] },
  Gm: { name: 'Gm', pitchClasses: [7, 10, 2], bass: 31, upper: [62, 67, 70] },
  Am: { name: 'Am', pitchClasses: [9, 0, 4], bass: 33, upper: [60, 64, 69] },
};
const HARMONY = [
  'Dm',
  'Dm',
  'B♭',
  'B♭',
  'Am',
  'Am',
  'Gm',
  'Gm',
  'Dm',
  'Dm',
  'F',
  'F',
  'Am',
  'Am',
  'Dm',
  'Dm',
  'B♭',
  'B♭',
  'F',
  'F',
  'C',
  'Gm',
  'Am',
  'Am',
  'B♭',
  'B♭',
  'Gm',
  'Am',
  'Dm',
  'Dm',
];

export function chordForBar(bar, score) {
  const requested = score?.bars?.[bar]?.chord;
  return CHORDS[
    typeof requested === 'string' && Object.hasOwn(CHORDS, requested) ? requested : HARMONY[bar - 1]
  ];
}

export function chordAtProgress(progress, score) {
  const index = Math.min(TOTAL_BARS - 1, Math.floor(Math.max(0, progress) * TOTAL_BARS));
  return chordForBar(index + 1, score);
}

export const NOTE_LIMITS = { low: 24, high: 107, shortest: 0.05, longest: 8, polyphony: 6 };
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const integerKey = (key, min, max) =>
  String(Number(key)) === key && Number.isInteger(Number(key)) && inRange(Number(key), min, max);

export function normalizeScore(input, { strict = false } = {}) {
  const score = { bars: {} };
  if (input === undefined) return score;
  function valid(condition) {
    if (!condition && strict) throw new Error('Повреждены настройки партитуры.');
    return condition;
  }
  function entries(record) {
    return valid(isRecord(record)) ? Object.entries(record) : [];
  }
  if (!valid(isRecord(input) && isRecord(input.bars))) return score;
  if (strict) valid(Object.keys(input).every((key) => key === 'bars'));
  for (const [number, source] of entries(input.bars)) {
    if (!valid(integerKey(number, 1, TOTAL_BARS) && isRecord(source))) continue;
    const bar = {};
    if (strict) valid(Object.keys(source).every((key) => key === 'chord' || key === 'voices'));
    if (
      source.chord !== undefined &&
      valid(typeof source.chord === 'string' && Object.hasOwn(CHORDS, source.chord)) &&
      source.chord !== HARMONY[number - 1]
    ) {
      bar.chord = source.chord;
    }
    if (source.voices !== undefined) {
      const voices = {};
      for (const [voice, sourceSlots] of entries(source.voices)) {
        if (!valid(VOICES.some(({ id }) => id === voice))) continue;
        const slots = {};
        for (const [slot, notes] of entries(sourceSlots)) {
          if (
            !valid(
              integerKey(slot, 0, STEPS_PER_BAR - 1) &&
                Array.isArray(notes) &&
                notes.length <= NOTE_LIMITS.polyphony,
            )
          )
            continue;
          if (
            !valid(
              notes.every(
                (note) =>
                  isRecord(note) &&
                  Number.isInteger(note.midi) &&
                  inRange(note.midi, NOTE_LIMITS.low, NOTE_LIMITS.high) &&
                  inRange(note.duration, NOTE_LIMITS.shortest, NOTE_LIMITS.longest) &&
                  inRange(note.velocity, 0, 1),
              ),
            )
          )
            continue;
          slots[slot] = notes.map(({ midi, duration, velocity }) => ({ midi, duration, velocity }));
        }
        if (Object.keys(slots).length) voices[voice] = slots;
      }
      if (Object.keys(voices).length) bar.voices = voices;
    }
    if (Object.keys(bar).length) score.bars[number] = bar;
  }
  return score;
}

const OPENING = {
  bass: [[0, 0, 2.9]],
  strings: [[0, 0, 3.3]],
  flute: [[4, 0, 1.3]],
  harp: [[0, 0, 1.45]],
};
const WALK = {
  bass: [
    [0, 0, 0.86],
    [3, 1, 0.58],
    [6, 0, 0.7],
  ],
  strings: [
    [0, 0, 1.5],
    [4, 1, 1.42],
  ],
  flute: [
    [1, 1, 0.67],
    [4, 2, 0.8],
    [6, 1, 0.75],
  ],
  harp: [
    [0, 0, 0.8],
    [3, 1, 0.76],
    [6, 2, 0.8],
  ],
};
const SUMMIT = {
  bass: [
    [0, 0, 0.82],
    [2, 1, 0.62],
    [4, 2, 0.82],
    [6, 1, 0.68],
  ],
  strings: [
    [0, 0, 1.32],
    [3, 2, 0.68],
    [5, 1, 1.25],
  ],
  flute: [
    [0, 2, 0.8],
    [2, 1, 0.55],
    [4, 3, 0.65],
    [6, 2, 0.8],
  ],
  harp: [
    [0, 0, 0.65],
    [1, 1, 0.58],
    [3, 2, 0.6],
    [4, 3, 0.65],
    [6, 2, 0.7],
  ],
};
const EVENING = {
  bass: [[0, 0, 3.25]],
  strings: [[0, 0, 3.4]],
  flute: [[2, 1, 1.8]],
  harp: [
    [0, 2, 1.5],
    [4, 0, 1.65],
  ],
};
const SECTION_GESTURES = [OPENING, WALK, SUMMIT, EVENING];

const BREATH = {
  bass: [
    [0, 0, 1.7],
    [4, 1, 0.46],
  ],
  strings: [[0, 0, 1.95]],
  flute: [[2, 1, 0.9]],
  harp: [
    [0, 1, 1],
    [4, 0, 0.5],
  ],
};
const PICKUP = {
  bass: [
    [0, 0, 1.1],
    [4, 0, 0.38],
    [5, 1, 0.34],
    [6, 2, 0.51],
  ],
  strings: [
    [0, 0, 1.35],
    [4, 1, 0.44],
    [6, 2, 0.49],
  ],
  flute: [
    [0, 0, 0.9],
    [4, 1, 0.44],
    [5, 2, 0.4],
    [6, 3, 0.55],
  ],
  harp: [
    [0, 0, 0.85],
    [4, 0, 0.44],
    [5, 1, 0.44],
    [6, 2, 0.5],
  ],
};
const CUTOFF = {
  bass: [
    [0, 0, 0.78],
    [2, 1, 0.62],
    [4, 2, 0.5],
  ],
  strings: [
    [0, 1, 0.94],
    [4, 0, 0.48],
  ],
  flute: [
    [0, 3, 0.76],
    [2, 2, 0.55],
    [4, 1, 0.46],
  ],
  harp: [
    [0, 3, 0.75],
    [2, 2, 0.55],
    [4, 0, 0.45],
  ],
};
const HOME = {
  bass: [[0, 0, 2.1]],
  strings: [[0, 0, 2.15]],
  flute: [[0, 0, 1.5]],
  harp: [[0, 0, 1.35]],
};
const ENDINGS = { 6: BREATH, 14: PICKUP, 24: CUTOFF, 30: HOME };
const SHAPE = [
  [0, 0.4],
  [12, 0.55],
  [20, 0.48],
  [23, 0.34],
  [24, 0.74],
  [37, 0.65],
  [48, 0.81],
  [52, 0.59],
  [55, 0.9],
  [56, 0.99],
  [68, 0.84],
  [81, 0.98],
  [91, 0.9],
  [94, 0.94],
  [96, 0.48],
  [102, 0.53],
  [112, 0.46],
  [116, 0.36],
  [120, 0.4],
];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (t) => t * t * (3 - 2 * t);

export function positionAt(absoluteBeat) {
  const beat = ((absoluteBeat % TOTAL_BEATS) + TOTAL_BEATS) % TOTAL_BEATS;
  const bar = Math.floor(beat / BEATS_PER_BAR) + 1;
  return {
    progress: beat / TOTAL_BEATS,
    sectionIndex: SECTIONS.findIndex((section) => bar <= section.endBar),
    bar,
  };
}

function dynamics(beat) {
  const index = SHAPE.findIndex(([at]) => at > beat);
  const [start, from] = SHAPE[index - 1];
  const [end, to] = SHAPE[index];
  return from + (to - from) * ease((beat - start) / (end - start));
}

export function grovesAt(progress, trees) {
  const groves = Object.fromEntries(VOICES.map(({ id }) => [id, { strength: 0, height: 0 }]));
  let strength = 0;
  let audibleTrees = 0;
  for (const tree of trees) {
    if (
      tree.muted ||
      !Object.hasOwn(groves, tree.voice) ||
      !Number.isFinite(tree.x) ||
      !Number.isFinite(tree.y)
    )
      continue;
    const level = clamp(tree.music?.level ?? 1, 0, 1);
    if (level <= 0) continue;
    audibleTrees++;
    const delta = Math.abs(clamp(tree.x, 0, 1) - progress);
    const distance = Math.min(delta, 1 - delta);
    const influence = level * ease(clamp(1 - distance / 0.105, 0, 1));
    const grove = groves[tree.voice];
    grove.strength += influence;
    grove.height += influence * (1 - clamp(tree.y, 0, 1));
    strength += influence;
  }
  for (const grove of Object.values(groves)) {
    if (grove.strength) grove.height /= grove.strength;
    grove.strength = Math.min(1, grove.strength);
  }
  return { groves, audibleTrees, strength: Math.min(1, strength) };
}

function chordTone(chord, index) {
  return chord[index % chord.length] + 12 * Math.floor(index / chord.length);
}

function variation(step, voiceNumber) {
  let hash = Math.imul(step + 23, 1597334677) ^ Math.imul(voiceNumber + 1, 3812015801);
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

export function notesAt(absoluteStep, trees, score) {
  const beat = absoluteStep / 2;
  const { progress, sectionIndex, bar } = positionAt(beat);
  const slot = absoluteStep % STEPS_PER_BAR;
  const { bass: root, upper: chord } = chordForBar(bar, score);
  const part = ENDINGS[bar] ?? SECTION_GESTURES[sectionIndex];
  const { strength, groves, audibleTrees } = grovesAt(progress, trees);
  const shape = dynamics(progress * TOTAL_BEATS);
  const events = [];
  VOICES.forEach(({ id }, voiceNumber) => {
    const pan = id === 'bass' ? 0 : { strings: -0.29, flute: 0.14, harp: 0.34 }[id];
    const written = score?.bars?.[bar]?.voices?.[id]?.[slot];
    if (written !== undefined) {
      for (const note of written) {
        if (note.velocity > 0) events.push({ ...note, voice: id, pan, brightness: shape, explicit: true });
      }
      return;
    }
    const pattern = part[id].find(([at]) => at === slot);
    if (!pattern) return;
    const grove = groves[id];
    const presence =
      id === 'bass' && audibleTrees
        ? Math.min(1, 0.085 + 0.78 * strength + 0.25 * grove.strength)
        : grove.strength;
    if (presence < 0.008) return;
    const [, degree, duration] = pattern;
    const colour = variation(absoluteStep, voiceNumber);
    const accent = sectionIndex === 2 && slot === 0 ? 1 : 0.86 + 0.12 * colour;
    const velocity = presence * shape * accent;
    const addNote = (midi, level = 1) =>
      events.push({
        voice: id,
        midi,
        duration,
        velocity: velocity * level,
        pan,
        brightness: shape,
      });
    if (id === 'bass') {
      const register = grove.strength > 0.15 && grove.height > 0.67 ? 12 : 0;
      addNote(root + register + [0, 7, 12][degree]);
    } else {
      const register = Math.min(2, Math.floor(grove.height * 3));
      let index = degree + register;
      if (id === 'flute' && sectionIndex === 2 && colour > 0.7) index += 1;
      const octave = { strings: -12, flute: 12, harp: 0 }[id];
      addNote(chordTone(chord, index) + octave);
      if (id === 'strings' && sectionIndex !== 0) addNote(chordTone(chord, index + 2) + octave, 0.62);
      if (id === 'strings' && sectionIndex === 2 && slot === 0)
        addNote(chordTone(chord, index + 3) + octave, 0.43);
    }
  });
  return events;
}
