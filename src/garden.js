import { DEFAULT_MOUNTAINS } from './mountains.js';
import { prepareTree } from './branches.js';
import { readArrangement } from './cloud-data.js';

import { DEFAULT_BPM, normalizeScore } from './score.js';
import { DEFAULT_SOUND, normalizeSound } from './sound-settings.js';
export { DEFAULT_BPM };
export const SCORE_VERSION = 2;
export const VOICE_META = {
  bass: { species: 'Ель', color: '#294f40', tint: '#e3e9da' },
  strings: { species: 'Дуб', color: '#738253', tint: '#e8ead8' },
  flute: { species: 'Тополь', color: '#568084', tint: '#e2ebe4' },
  harp: { species: 'Клён', color: '#a76335', tint: '#f1e5cd' },
};
const originalGrove = [
  ['strings', 0.043, 0.62],
  ['flute', 0.083, 0.25],
  ['harp', 0.115, 0.46],
  ['bass', 0.149, 0.72],
  ['strings', 0.331, 0.32],
  ['harp', 0.366, 0.58],
  ['flute', 0.434, 0.21],
  ['bass', 0.5, 0.44],
  ['strings', 0.55, 0.7],
  ['harp', 0.606, 0.36],
  ['flute', 0.675, 0.61],
  ['strings', 0.71, 0.2],
  ['bass', 0.748, 0.42],
  ['harp', 0.9, 0.68],
  ['strings', 0.949, 0.36],
];
export const INITIAL_TREES = originalGrove.map(([voice, x, y], index) =>
  prepareTree({
    id: `grove-${index}`,
    voice,
    x,
    y,
  }),
);
export const INITIAL_LEVELS = { bass: 0.78, strings: 0.68, flute: 0.58, harp: 0.64 };
export const STORE_KEY = 'vimuzyka:partitura-gor:1';
const unit = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
export function readGarden(initialGarden) {
  const fresh = initialGarden ?? {
    trees: INITIAL_TREES,
    mountains: DEFAULT_MOUNTAINS,
    levels: INITIAL_LEVELS,
    bpm: DEFAULT_BPM,
    muted: {},
    sound: DEFAULT_SOUND,
    score: normalizeScore(),
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!saved) return fresh;
    const ids = new Set();
    const trees =
      Array.isArray(saved.trees) &&
      saved.trees.length <= 128 &&
      saved.trees.every((tree) => {
        if (
          !tree ||
          typeof tree.id !== 'string' ||
          ids.has(tree.id) ||
          !Object.hasOwn(VOICE_META, tree.voice) ||
          !unit(tree.x) ||
          !unit(tree.y)
        )
          return false;
        ids.add(tree.id);
        return true;
      })
        ? saved.trees.map(prepareTree)
        : fresh.trees;
    const levels = { ...INITIAL_LEVELS };
    const muted = {};
    for (const id of Object.keys(VOICE_META)) {
      if (unit(saved.levels?.[id])) levels[id] = saved.levels[id];
      muted[id] = saved.muted?.[id] === true;
    }
    const oldPreset = saved.scoreVersion == null && saved.bpm === 86;
    const bpm =
      !oldPreset && Number.isInteger(saved.bpm) && saved.bpm >= 48 && saved.bpm <= 150
        ? saved.bpm
        : DEFAULT_BPM;
    return {
      trees,
      ...readArrangement(saved, trees),
      levels,
      bpm,
      muted,
      sound: normalizeSound(saved.sound),
      score: normalizeScore(saved.score),
    };
  } catch {
    return fresh;
  }
}
