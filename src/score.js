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

export function scoreTime(progress, bpm) {
  const ticks = Math.round((progress * TOTAL_BEATS * 6000) / bpm);
  const seconds = String(Math.floor(ticks / 100) % 60).padStart(2, '0');
  return `${Math.floor(ticks / 6000)}:${seconds},${String(ticks % 100).padStart(2, '0')}`;
}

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

const LONG_CALL = [
  [0, 0, 1.8],
  [4, 2, 0.82],
  [6, 1, 0.8],
];
const PULSE = [
  [0, 0, 0.93],
  [3, 2, 0.61],
  [6, 1, 0.59],
];
const QUICK_CALL = [
  [0, 0, 0.4],
  [1, 2, 0.4],
  [2, 1, 0.85],
];
const REPLY = QUICK_CALL.map(([at, degree, duration]) => [at + 4, degree, duration]);
const RETURN = [
  [0, 1, 0.84],
  [2, 2, 0.84],
  [4, 0, 1.8],
];

const OPENING = {
  bass: [[0, 0, 2.85]],
  strings: LONG_CALL,
  flute: [],
  harp: [[0, 0, 1.45]],
};
const ECHO = {
  bass: OPENING.bass,
  strings: [[0, 0, 3.2]],
  flute: LONG_CALL,
  harp: [[4, 2, 1.4]],
};
const WALK = {
  bass: PULSE,
  strings: [
    [2, 0, 0.83],
    [5, 2, 0.82],
  ],
  flute: [
    [1, 1, 0.6],
    [4, 2, 0.78],
    [6, 0, 0.76],
  ],
  harp: PULSE,
};
const SUMMIT = {
  bass: [
    [0, 0, 0.84],
    [2, 2, 0.59],
    [4, 3, 0.88],
    [6, 2, 0.44],
    [7, 1, 0.37],
  ],
  strings: [
    [0, 0, 1.86],
    [4, 1, 1.73],
  ],
  flute: REPLY,
  harp: QUICK_CALL,
};
const EVENING = {
  bass: [[0, 0, 3.25]],
  strings: [[0, 0, 3.4]],
  flute: [],
  harp: RETURN,
};
const SECTION_GESTURES = [OPENING, WALK, SUMMIT, EVENING];

const ANSWERS = [
  ECHO,
  { ...WALK, flute: WALK.harp, harp: WALK.flute },
  { ...SUMMIT, flute: QUICK_CALL, harp: REPLY },
  { ...EVENING, flute: RETURN, harp: [] },
];
const ASCENT = [
  [0, 0, 1.1],
  [4, 1, 0.38],
  [5, 2, 0.38],
  [6, 3, 0.42],
];
const ENDINGS = {
  6: {
    bass: [[0, 0, 1.8]],
    strings: [[0, 0, 1.9]],
    flute: [[2, 2, 0.84]],
    harp: [[4, 1, 0.46]],
  },
  14: { bass: ASCENT, strings: ASCENT, flute: ASCENT, harp: ASCENT },
  24: {
    bass: [
      [0, 0, 0.86],
      [2, 2, 0.59],
      [4, 3, 0.42],
    ],
    strings: [
      [0, 1, 0.94],
      [4, 0, 0.42],
    ],
    flute: RETURN.slice(0, 2),
    harp: QUICK_CALL,
  },
  30: {
    bass: [[0, 0, 2.1]],
    strings: [[0, 0, 2.15]],
    flute: [[0, 0, 1.5]],
    harp: [[0, 0, 1.35]],
  },
};

const SCORING = [
  { radius: 0.105, floor: 0.085, stereo: 0.58, gate: 0.93 },
  { radius: 0.105, floor: 0.42, stereo: 0.95, gate: 0.54 },
  { radius: 0.155, floor: 0.5, stereo: 1.53, gate: 0.81 },
  { radius: 0.09, floor: 0.16, stereo: 0.54, gate: 1.08 },
];
const SHAPE = [
  [0, 0.42],
  [12, 0.55],
  [20, 0.48],
  [23, 0.31],
  [24, 0.81],
  [37, 0.65],
  [48, 0.81],
  [52, 0.58],
  [55, 0.9],
  [56, 1],
  [68, 0.84],
  [81, 0.98],
  [91, 0.9],
  [94, 0.94],
  [96, 0.4],
  [102, 0.47],
  [112, 0.37],
  [116, 0.32],
  [120, 0.42],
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

export function branchExpression(beat) {
  const { sectionIndex, progress } = positionAt(beat);
  const position = progress * TOTAL_BEATS;
  const left = SECTIONS[sectionIndex].endBar * BEATS_PER_BAR - position;
  const breath = sectionIndex === 3 ? (left - 1.8) / 2.2 : (left - 0.9) / 1.25;
  const taper = 0.1 + 0.9 * ease(clamp(breath, 0, 1));
  return { level: dynamics(position) * 0.86 * taper, gate: SCORING[sectionIndex].gate };
}

export function grovesAt(progress, trees, radius = 0.105) {
  const groves = Object.fromEntries(VOICES.map(({ id }) => [id, { strength: 0, height: 0 }]));
  let strength = 0;
  let audibleTrees = 0;
  let loudest = 0;
  for (const tree of trees) {
    if (
      tree.muted ||
      tree.music?.branchesOnly ||
      !Object.hasOwn(groves, tree.voice) ||
      !Number.isFinite(tree.x) ||
      !Number.isFinite(tree.y)
    )
      continue;
    const level = clamp(tree.music?.level ?? 1, 0, 1);
    if (level <= 0) continue;
    audibleTrees++;
    loudest = Math.max(loudest, level);
    const delta = Math.abs(clamp(tree.x, 0, 1) - progress);
    const distance = Math.min(delta, 1 - delta);
    const influence = level * ease(clamp(1 - distance / radius, 0, 1));
    const grove = groves[tree.voice];
    grove.strength += influence;
    grove.height += influence * (1 - clamp(tree.y, 0, 1));
    strength += influence;
  }
  for (const grove of Object.values(groves)) {
    if (grove.strength) grove.height /= grove.strength;
    grove.strength = Math.min(1, grove.strength);
  }
  return { groves, audibleTrees, loudest, strength: Math.min(1, strength) };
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
  const { bass: root, upper, pitchClasses } = chordForBar(bar, score);
  const third = (pitchClasses[1] - pitchClasses[0] + 12) % 12;
  const part = ENDINGS[bar] ?? (bar % 2 ? SECTION_GESTURES : ANSWERS)[sectionIndex];
  const { radius, floor, stereo } = SCORING[sectionIndex];
  const { strength, groves, loudest } = grovesAt(progress, trees, radius);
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
      id === 'bass'
        ? floor * loudest + (1 - floor) * (0.77 * strength + 0.23 * grove.strength)
        : grove.strength;
    if (presence < 0.008) return;
    const [, degree, duration] = pattern;
    const colour = variation(absoluteStep, voiceNumber);
    const accent = slot === 0 ? 0.95 + 0.05 * colour : 0.75 + 0.13 * colour;
    const velocity = presence * shape * accent;
    const addNote = (midi, level = 1) =>
      events.push({
        voice: id,
        midi,
        duration,
        velocity: velocity * level,
        pan: pan * stereo,
        brightness: shape,
      });
    if (id === 'strings' && sectionIndex === 2) {
      const index = degree + Math.min(2, Math.floor(grove.height * 3));
      addNote(chordTone(upper, index) - 12);
      const interval = slot === 0 || colour > 0.68 ? 2 : 1;
      addNote(chordTone(upper, index + interval) - 12, 0.66);
      if (slot === 0) addNote(chordTone(upper, index), 0.52);
      return;
    }
    const octave = { bass: 0, strings: 1, harp: 2, flute: 3 }[id];
    const distant = grove.height > 0.67 && (id !== 'bass' || grove.strength > 0.15);
    const raised = distant && bar !== TOTAL_BARS ? 1 : 0;
    const pitch = root + (octave + raised) * 12 + [0, third, 7, 12][degree];
    addNote(pitch);
  });
  return events;
}
