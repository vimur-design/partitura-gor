import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGrove, serializeGrove } from '../src/grove-file.js';
import { getTreeBranches, prepareTree, regrowTree } from '../src/branches.js';
import { DEFAULT_BPM, INITIAL_LEVELS, INITIAL_TREES } from '../src/garden.js';

import { DEFAULT_SOUND } from '../src/sound-settings.js';
import { DEFAULT_MOUNTAINS, MOUNTAINS } from '../src/mountains.js';
import { normalizeScore } from '../src/score.js';

const garden = {
  mountains: DEFAULT_MOUNTAINS,
  sound: DEFAULT_SOUND,
  score: normalizeScore(),
  bpm: 114,
  levels: { ...INITIAL_LEVELS, flute: 0 },
  muted: { strings: true },
  trees: [prepareTree({ ...INITIAL_TREES[0], width: 0.73, density: 0.71, muted: true })],
};

function firstProject() {
  return {
    version: 2,
    name: 'Сигнал в тумане',
    tracks: { piano: {}, tree: {} },
    forest: {
      version: 2,
      trees: [
        {
          id: 'tree-1',
          x: 0.84,
          seed: 4,
          shape: 'random',
          density: 0.15,
          width: 0.25,
          height: 0.35,
          enabled: false,
          geometry: {
            fingerprint: 'tt2:["tree-1",4,"random",0.15,0.35,0.25,0.84]',
            totalBranches: 2,
            limbs: [
              {
                index: 0,
                parentIndex: null,
                baseBranchIndex: null,
                segments: [
                  {
                    x: 0.8298324330073082,
                    y: -0.15131263939087075,
                    dx: -0.1498324330073083,
                    dy: 0.15131263939087075,
                    gen: 0,
                    parentGen: null,
                  },
                  {
                    x: 0.8458969476490292,
                    y: -0.12363717427597283,
                    dx: 0.502016082553781,
                    dy: 0.86485828484056,
                    gen: 1,
                    parentGen: 0,
                  },
                ],
              },
            ],
          },
        },
      ],
    },
  };
}

test('Файл рощи восстанавливает крону, микшер, темп и пустую поляну', () => {
  assert.deepEqual(parseGrove(serializeGrove(garden)), garden);
  const empty = { ...garden, trees: [] };
  assert.deepEqual(parseGrove(serializeGrove(empty)), empty);
});

test('Проверка файла отклоняет неподдерживаемую версию, неверные размеры и настройки', () => {
  const invalid = [
    (f) => {
      f.version = 20;
    },
    (f) => {
      f.format = 'other';
    },
    (f) => {
      f.trees.push(f.trees[0]);
    },
    (f) => {
      f.trees = Array(129).fill(f.trees[0]);
    },
    (f) => {
      f.trees[0].seed = -7;
    },
    (f) => {
      f.trees[0].shape = 'constructor';
    },
    (f) => {
      f.trees[0].voice = 'wood';
    },
    (f) => {
      f.trees[0].height = 0.1;
    },
    (f) => {
      delete f.trees[0].muted;
    },
    (f) => {
      f.trees[0].x = 1.5;
    },
    (f) => {
      f.levels.harp = '1';
    },
    (f) => {
      f.muted.bass = 0;
    },
    (f) => {
      f.bpm = 200;
    },
  ];
  for (const modify of invalid) {
    const snapshot = JSON.parse(serializeGrove(garden));
    modify(snapshot);
    assert.throws(() => parseGrove(JSON.stringify(snapshot)));
  }
  assert.throws(() => parseGrove('{"'), /JSON/);
});

test('Геометрия первого модуля воспроизводится вместе с исходной координатой роста', () => {
  const old = firstProject();
  const migrated = parseGrove(JSON.stringify(old));
  const tree = migrated.trees[0];
  assert.equal(tree.voice, 'harp');
  assert.equal(tree.growthX, 0.84);
  assert.equal(tree.x, 0.84);
  assert.equal(tree.y, 0.35);
  assert.equal(tree.muted, true);
  assert.equal(migrated.bpm, DEFAULT_BPM);
  const branches = getTreeBranches(tree).branches;
  assert.equal(branches.length, 1);
  assert.equal(branches[0].geometryLength, 2);
  assert.deepEqual(parseGrove(serializeGrove(migrated)), migrated);
  old.forest.trees[0].geometry.limbs[0].segments[0].y += 0.01;
  const edited = parseGrove(JSON.stringify(old));
  assert.notDeepEqual(getTreeBranches(edited.trees[0]).branches[0].points, branches[0].points);
  assert.equal(edited.trees[0].crown.limbs[0][2][1], old.forest.trees[0].geometry.limbs[0].segments[0].y);
  assert.deepEqual(parseGrove(serializeGrove(edited)), edited);
});

test('До трёх деревьев из первого модуля получают разные планы по глубине', () => {
  const old = firstProject();
  old.forest.trees = ['shape1', 'shape3', 'shape4'].map((shape, i) => ({
    ...old.forest.trees[0],
    id: 'tree-' + i,
    shape,
    geometry: null,
  }));
  const migrated = parseGrove(JSON.stringify(old));
  assert.deepEqual(
    migrated.trees.map((t) => [t.voice, t.y]),
    [
      ['flute', 0.35],
      ['strings', 0.52],
      ['bass', 0.69],
    ],
  );
});

test('Ручная крона сохраняет точки соединения, поколения, звук и независимость от перемещения', () => {
  const original = firstProject();
  const geo = original.forest.trees[0].geometry;
  const makePoint = (x, y, gen, parentGen) => ({ x, y, dx: 0, dy: 1, gen, parentGen });
  geo.totalBranches = 6;
  geo.limbs = [
    {
      index: 0,
      parentIndex: null,
      baseBranchIndex: null,
      segments: [makePoint(0.3, 0.6, 0, null), makePoint(0.4, 0.5, 1, 0), makePoint(0.4, 0.7, 2, 1)],
    },
    {
      index: 1,
      parentIndex: 0,
      baseBranchIndex: 1,
      segments: [makePoint(0.45, 0.53, 3, 1), makePoint(0.46, 0.54, 5, 3)],
    },
  ];
  const migrated = parseGrove(JSON.stringify(original));
  const tree = migrated.trees[0];
  const first = getTreeBranches(tree).branches;
  assert.equal(first.length, 2);
  assert.equal(first[1].parentId, first[0].id);
  assert.deepEqual(first[1].points[0], first[0].points[1]);
  assert.equal(first[1].geometryLength, 2);
  assert.equal(first[1].pan, (0.45 + 0.46) / 2);
  const radius = (1 - 3 / 6) * (6 / (2 / 0.032)) ** 0.2;
  assert.equal(first[1].geometryDecay, (2 ** 1.5 / (radius * 3)) * 100);
  const reloaded = parseGrove(serializeGrove(migrated));
  assert.deepEqual(getTreeBranches(reloaded.trees[0]).branches, first);
  assert.equal(prepareTree({ ...tree, x: 0.1, y: 0.2, muted: false }).crown, tree.crown);
  for (const patch of [
    { height: 0.6 },
    { width: 0.9 },
    { density: 0.72 },
    { shape: 'shape2' },
    { seed: 241 },
  ]) {
    assert.equal(prepareTree({ ...tree, ...patch }).crown, undefined);
  }
  assert.equal(regrowTree(tree).crown, undefined);

  geo.limbs[1].segments[1].x = 0.59;
  const another = parseGrove(JSON.stringify(original)).trees[0];
  assert.notEqual(getTreeBranches(another).branches[1].pan, first[1].pan);
  assert.deepEqual(getTreeBranches(tree).branches, first);
});

test('Повреждённые точки, поколения и связи не проходят проверку в обоих форматах', () => {
  const edits = [
    (g) => {
      g.limbs[0].segments[0].x = 9;
    },
    (g) => {
      g.limbs[0].segments[1].gen = 0;
    },
    (g) => {
      g.limbs[0].segments[1].parentGen = 8;
    },
    (g) => {
      g.limbs[0].segments[0].dx = 6;
    },
    (g) => {
      g.limbs[0].baseBranchIndex = 3;
    },
    (g) => {
      g.totalBranches = 4097;
    },
  ];
  for (const edit of edits) {
    const prev = firstProject();
    edit(prev.forest.trees[0].geometry);
    assert.throws(() => parseGrove(JSON.stringify(prev)), /геометрия/);
  }
  const prev = firstProject();
  prev.forest.trees[0].geometry.limbs[0].segments[0].x += 0.001;
  const native = serializeGrove(parseGrove(JSON.stringify(prev)));
  for (const edit of [
    (c) => {
      c.limbs[0][2].pop();
    },
    (c) => {
      c.limbs[0][2][1] = 50;
    },
    (c) => {
      c.limbs[0][2][5] = 0;
    },
    (c) => {
      c.limbs.push([2, 12, [0, 0, 1]]);
    },
    (c) => {
      c.key = 'another-tree';
    },
    (c) => {
      c.total = 1;
    },
  ]) {
    const v = JSON.parse(native);
    edit(v.trees[0].crown);
    assert.throws(() => parseGrove(JSON.stringify(v)), /геометрия/);
  }
});

test('Снимок сохраняет пульт, нотные паузы, настройки ветвей и нули. Старая роща открывается с исходным звуком', () => {
  const tree = prepareTree({
    ...INITIAL_TREES[0],
    music: {
      level: 0,
      chord: 'Gm',
      octave: -1,
      steps: { 0: 'rest', 1: 2 },
      limbs: { 0: 'rest' },
      stepDynamics: { 1: { duration: 0.2, level: 0 } },
      limbDynamics: { 1: { duration: 3, level: 0.53 } },
      decay: 0.65,
    },
  });
  const edited = {
    ...garden,
    trees: [tree],
    sound: {
      ...DEFAULT_SOUND,
      layers: { ...DEFAULT_SOUND.layers, bass: 0, manual: 0.23 },
      routes: {
        ...DEFAULT_SOUND.routes,
        strings: { ...DEFAULT_SOUND.routes.strings, score: 0, arpeggio: 0.4 },
      },
      voices: {
        ...DEFAULT_SOUND.voices,
        flute: { ...DEFAULT_SOUND.voices.flute, vibratoDepth: 0, waveform: 'square' },
      },
      previews: {
        ...DEFAULT_SOUND.previews,
        flute: { midi: 76, duration: 2, velocity: 0 },
      },
    },
    score: {
      bars: {
        30: { chord: 'Gm', voices: { bass: { 0: [], 7: [{ midi: 43, velocity: 0.5, duration: 0.6 }] } } },
      },
    },
  };
  assert.deepEqual(parseGrove(serializeGrove(edited)), edited);
  const stored = JSON.parse(serializeGrove(edited));
  assert.equal(stored.version, 4);
  assert.deepEqual(stored.trees[0].music.limbDynamics[1], { duration: 3, level: 0.53 });
  assert.deepEqual(stored.trees[0].music.stepDynamics[1], { duration: 0.2, level: 0 });
  for (const corrupt of [
    { ...stored, sound: { layers: { preview: 2 } } },
    { ...stored, score: { bars: { 31: { chord: 'Dm' } } } },
    { ...stored, trees: [{ ...tree, music: { limbs: { 0: 19 } } }] },
  ])
    assert.throws(() => parseGrove(JSON.stringify(corrupt)));
  delete stored.sound;
  delete stored.score;
  delete stored.trees[0].music;
  stored.version = 1;
  const restored = parseGrove(JSON.stringify(stored));
  assert.deepEqual(restored.sound, DEFAULT_SOUND);
  assert.deepEqual(restored.score, { bars: {} });
  assert.deepEqual(restored.trees[0], INITIAL_TREES[0]);
});

test('Роща хранит ноту, громкость и длительность каждой горы. В старых файлах сохраняется прежняя длина', () => {
  const [first, second] = MOUNTAINS;
  const mountains = {
    ...DEFAULT_MOUNTAINS,
    [first.id]: { midi: 29, level: 0, duration: 0.05 },
    [second.id]: { midi: 52, level: 0.25, duration: 8 },
  };
  const snapshot = JSON.parse(serializeGrove({ ...garden, mountains }));
  const loaded = parseGrove(JSON.stringify(snapshot));
  assert.deepEqual(loaded.mountains, mountains);
  for (const bad of [{ midi: 200 }, { midi: 30.5 }, { level: -0.5 }, { level: '0.6' }]) {
    assert.throws(() => parseGrove(JSON.stringify({ ...snapshot, mountains: { [first.id]: bad } })));
  }
  delete snapshot.mountains;
  for (const version of [1, 2])
    assert.deepEqual(parseGrove(JSON.stringify({ ...snapshot, version })).mountains, DEFAULT_MOUNTAINS);
  delete snapshot.sound.previews;
  const fromV3 = parseGrove(
    JSON.stringify({
      ...snapshot,
      version: 3,
      mountains: { [first.id]: { midi: 48, level: 0.14 } },
    }),
  );
  assert.deepEqual(fromV3.mountains[first.id], { midi: 48, level: 0.14, duration: 1.4 });
  assert.deepEqual(fromV3.sound.previews, DEFAULT_SOUND.previews);
});
