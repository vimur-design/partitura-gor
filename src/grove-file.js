import { DEFAULT_MOUNTAINS } from './mountains.js';
import { growthKey } from './crown-snapshot.js';
import { prepareTree, SHAPES, TREE_RANGES, importModuleOneCrown } from './branches.js';
import { DEFAULT_BPM, INITIAL_LEVELS, VOICE_META } from './garden.js';
import { normalizeScore } from './score.js';
import { DEFAULT_SOUND, isValidSound, normalizeSound } from './sound-settings.js';
import { isValidTreeMusic } from './tree-music.js';
import { readArrangement } from './cloud-data.js';

const FORMAT = 'partitura-gor';
const FILE_VERSION = 7;
const MAX_FILE_LENGTH = 8 * 1024 * 1024;
const voices = Object.keys(VOICE_META);
const unit = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 128;
const validGrowth = (tree) =>
  Number.isInteger(tree.seed) &&
  tree.seed >= 0 &&
  tree.seed <= 0xffffffff &&
  Object.hasOwn(SHAPES, tree.shape) &&
  Object.entries(TREE_RANGES).every(
    ([key, { min, max }]) => Number.isFinite(tree[key]) && tree[key] >= min && tree[key] <= max,
  );
const voiceForShape = {
  shape1: 'flute',
  shape2: 'harp',
  shape3: 'strings',
  shape4: 'bass',
  shape5: 'strings',
  random: 'harp',
};

function validateIds(trees) {
  if (new Set(trees.map((tree) => tree.id)).size !== trees.length)
    throw new Error('В файле повторяются идентификаторы деревьев.');
}

function readSnapshot(data) {
  if (!Number.isInteger(data.version) || data.version < 1 || data.version > FILE_VERSION)
    throw new Error('Эта версия файла рощи не поддерживается.');
  if (!Array.isArray(data.trees) || data.trees.length > 128)
    throw new Error('В роще может быть до 128 деревьев.');
  const trees = data.trees.map((tree, index) => {
    if (
      !object(tree) ||
      !validId(tree.id) ||
      !Object.hasOwn(VOICE_META, tree.voice) ||
      !unit(tree.x) ||
      !unit(tree.y) ||
      !validGrowth(tree) ||
      typeof tree.muted !== 'boolean' ||
      !isValidTreeMusic(tree.music) ||
      (Object.hasOwn(tree, 'growthX') && !unit(tree.growthX))
    ) {
      throw new Error('Некорректные настройки дерева ' + (index + 1) + '.');
    }
    if (Object.hasOwn(tree, 'crown') && tree.crown?.key !== growthKey(tree)) {
      throw new Error('Сохранённая геометрия не соответствует настройкам дерева.');
    }
    return prepareTree(tree);
  });
  validateIds(trees);
  if (JSON.stringify(trees).length > 1_500_000)
    throw new Error('Снимок рощи превышает объём автосохранения.');
  if (!Number.isInteger(data.bpm) || data.bpm < 48 || data.bpm > 150)
    throw new Error('В файле указан темп вне диапазона 48–150 BPM.');
  if (
    !object(data.levels) ||
    !object(data.muted) ||
    !voices.every(
      (voice) =>
        unit(data.levels[voice]) &&
        (!Object.hasOwn(data.muted, voice) || typeof data.muted[voice] === 'boolean'),
    )
  ) {
    throw new Error('В файле повреждены настройки микшера.');
  }
  if (!isValidSound(data.sound)) throw new Error('В файле повреждены настройки пульта звука.');
  const arrangement = readArrangement(data, trees, true);
  if (arrangement.cloudEdits && data.version < 6) throw new Error('Для правок туч нужна версия файла 6.');
  return {
    trees,
    ...arrangement,
    sound: normalizeSound(data.sound),
    score: normalizeScore(data.score, { strict: true }),
    bpm: data.bpm,
    levels: Object.fromEntries(voices.map((voice) => [voice, data.levels[voice]])),
    muted: Object.fromEntries(
      voices.filter((voice) => Object.hasOwn(data.muted, voice)).map((voice) => [voice, data.muted[voice]]),
    ),
  };
}

function readModuleOne(data) {
  if (
    data.forest.version !== 2 ||
    !Array.isArray(data.forest.trees) ||
    data.forest.trees.length < 1 ||
    data.forest.trees.length > 3
  ) {
    throw new Error('Для переноса нужен проект первого модуля с лесом версии 2.');
  }
  const trees = data.forest.trees.map((tree, index) => {
    if (
      !object(tree) ||
      !validId(tree.id) ||
      !unit(tree.x) ||
      !validGrowth(tree) ||
      typeof tree.enabled !== 'boolean'
    ) {
      throw new Error('Некорректные параметры дерева первого модуля.');
    }
    const converted = prepareTree({
      ...tree,
      voice: voiceForShape[tree.shape],
      y: (35 + 17 * index) / 100,
      growthX: tree.x,
      muted: !tree.enabled,
    });
    return importModuleOneCrown(converted, tree.geometry);
  });
  validateIds(trees);
  return {
    trees,
    bpm: DEFAULT_BPM,
    levels: { ...INITIAL_LEVELS },
    muted: {},
    mountains: DEFAULT_MOUNTAINS,
    sound: DEFAULT_SOUND,
    score: normalizeScore(),
  };
}

export function serializeGrove(garden) {
  const snapshot = readSnapshot({ ...garden, version: FILE_VERSION });
  const peaks = Object.values(snapshot.mountains);
  const separateParts = snapshot.trees.some((tree) => tree.music?.branchesOnly) ||
    peaks.some((peak) => peak.timing || peak.extendedMidi !== undefined);
  const version = separateParts ? FILE_VERSION : snapshot.cloudEdits ? 6 : peaks.some((p) => p.x !== undefined) ? 5 : 4;
  return JSON.stringify({ format: FORMAT, version, ...snapshot }, null, 2);
}

export function parseGrove(text) {
  if (typeof text !== 'string' || text.length > MAX_FILE_LENGTH)
    throw new Error('Файл рощи слишком большой.');
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Не удалось прочитать JSON-файл.');
  }
  if (object(data) && data.format === FORMAT) return readSnapshot(data);
  if (
    object(data) &&
    data.version === 2 &&
    object(data.forest) &&
    typeof data.name === 'string' &&
    object(data.tracks)
  )
    return readModuleOne(data);
  throw new Error('Выберите JSON рощи «Партитуры гор» или проект первого модуля с резонансным лесом.');
}
