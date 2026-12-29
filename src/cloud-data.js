import { DEFAULT_MOUNTAINS, MOUNTAIN_MIDI_MIN, MOUNTAIN_MIDI_MAX, normalizeMountains } from './mountains.js';
import { NOTE_LIMITS, TOTAL_BEATS, VOICES } from './score.js';

export const MAX_ADDED_CLOUDS = 512;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const voice = (name) => VOICES.some(({ id }) => id === name);

function validKey(key, treeIds) {
  if (key.startsWith('a:')) return uuid.test(key.slice(2));
  if (key.startsWith('m:')) return Object.hasOwn(DEFAULT_MOUNTAINS, key.slice(2));
  if (key.startsWith('t:')) return /:[0-5]$/.test(key) && treeIds.has(key.slice(2, -2));
  const step = /^s:(0|[1-9]\d{0,2}):([^:]+):[0-5]$/.exec(key);
  return step && Number(step[1]) < TOTAL_BEATS * 2 && voice(step[2]);
}

function validEdit(key, edit) {
  const added = key.startsWith('a:');
  if (edit === null) return !added;
  if (!record(edit)) return false;
  const fields = Object.keys(edit);
  if (!fields.length || (added && fields.length !== 4)) return false;
  return fields.every((field) => {
    const value = edit[field];
    switch (field) {
      case 'beat':
        return Number.isFinite(value) && value >= 0 && value < TOTAL_BEATS &&
          (!(added || key.startsWith('s:')) || Number.isInteger(value * 2));
      case 'midi':
        return Number.isInteger(value) && value >= -12 && value <= 144;
      case 'duration':
        return Number.isFinite(value) && value >= NOTE_LIMITS.shortest && value <= 16;
      case 'voice':
        return added && voice(value);
      default:
        return false;
    }
  });
}

export function normalizeCloudEdits(input, trees, { strict = false, legacyPeaks } = {}) {
  if (input === undefined) return;
  if (!record(input)) {
    if (strict) throw new Error('В файле повреждены настройки туч.');
    return;
  }
  const treeIds = new Set(trees.map((tree) => tree.id));
  const edits = {};
  let added = 0;
  for (const [key, edit] of Object.entries(input)) {
    const summit = key.startsWith('m:');
    if ((summit && !legacyPeaks) || !validKey(key, treeIds) || !validEdit(key, edit)) {
      if (strict) throw new Error('В файле повреждены настройки туч.');
      continue;
    }
    if (summit) {
      const id = key.slice(2);
      const peak = { ...legacyPeaks[id] };
      if (edit === null) peak.level = 0;
      else {
        const { midi, ...timing } = edit;
        if (midi !== undefined) {
          if (midi >= MOUNTAIN_MIDI_MIN && midi <= MOUNTAIN_MIDI_MAX) peak.midi = midi;
          else peak.extendedMidi = midi;
        }
        if (Object.keys(timing).length) peak.timing = timing;
      }
      legacyPeaks[id] = peak;
      continue;
    }
    if (key.startsWith('a:') && ++added > MAX_ADDED_CLOUDS) {
      if (strict) throw new Error('В роще может быть до ' + MAX_ADDED_CLOUDS + ' добавленных туч.');
      continue;
    }
    edits[key] = edit === null ? null : { ...edit };
  }
  return Object.keys(edits).length ? edits : undefined;
}

export function readArrangement(data, trees, strict = false) {
  const mountains = { ...normalizeMountains(data.mountains, { strict }) };
  const cloudEdits = normalizeCloudEdits(data.cloudEdits, trees, {
    strict, legacyPeaks: !strict || data.version === 6 ? mountains : undefined,
  });
  return { mountains, ...(cloudEdits && { cloudEdits }) };
}
