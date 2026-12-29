import { MAX_LIMBS } from './crown-snapshot.js';
import { CHORDS, NOTE_LIMITS } from './score.js';

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function validIndexedMap(notes, limit, accepts) {
  return (
    record(notes) &&
    Object.entries(notes).every(([key, note]) => {
      const index = Number(key);
      return String(index) === key && integer(index, 0, limit - 1) && accepts(note);
    })
  );
}

const validNote = (note) => note === 'rest' || integer(note, 0, 6);
const validLevel = (value) => Number.isFinite(value) && value >= 0 && value <= 1;

function validDynamics(settings) {
  return (
    record(settings) &&
    Object.entries(settings).every(([key, value]) => {
      if (key === 'duration') {
        return Number.isFinite(value) && value >= NOTE_LIMITS.shortest && value <= NOTE_LIMITS.longest;
      }
      return key === 'level' && validLevel(value);
    })
  );
}

export function isValidTreeMusic(music) {
  if (music === undefined) return true;
  return (
    record(music) &&
    Object.entries(music).every(([key, value]) => {
      switch (key) {
        case 'branchesOnly':
          return typeof value === 'boolean';
        case 'level':
          return validLevel(value);
        case 'decay':
          return Number.isFinite(value) && value >= 0.25 && value <= 2;
        case 'chord':
          return typeof value === 'string' && Object.hasOwn(CHORDS, value);
        case 'octave':
          return integer(value, -2, 2);
        case 'steps':
          return validIndexedMap(value, 6, validNote);
        case 'limbs':
          return validIndexedMap(value, MAX_LIMBS, validNote);
        case 'stepDynamics':
          return validIndexedMap(value, 6, validDynamics);
        case 'limbDynamics':
          return validIndexedMap(value, MAX_LIMBS, validDynamics);
        default:
          return false;
      }
    })
  );
}

export function normalizeTreeMusic(music) {
  if (!music || !isValidTreeMusic(music)) return undefined;
  const result = {};
  if (music.branchesOnly) result.branchesOnly = true;
  if (music.level !== undefined && music.level !== 1) result.level = music.level;
  if (music.decay !== undefined && music.decay !== 1) result.decay = music.decay;
  if (music.chord) result.chord = music.chord;
  if (music.octave) result.octave = music.octave;
  for (const key of ['steps', 'limbs']) {
    if (music[key] && Object.keys(music[key]).length) result[key] = { ...music[key] };
  }
  for (const key of ['stepDynamics', 'limbDynamics']) {
    const entries = {};
    for (const [index, settings] of Object.entries(music[key] ?? {})) {
      const note = {};
      if (settings.duration !== undefined) note.duration = settings.duration;
      if (settings.level !== undefined && settings.level !== 1) note.level = settings.level;
      if (Object.keys(note).length) entries[index] = note;
    }
    if (Object.keys(entries).length) result[key] = entries;
  }
  return Object.keys(result).length ? result : undefined;
}
