import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_LEVELS, INITIAL_TREES } from '../src/garden.js';
import { generateLandscape } from '../src/generate-landscape.js';
import { parseGrove, serializeGrove } from '../src/grove-file.js';
import { editSession, startSession } from '../src/grove-session.js';
import {
  DEFAULT_MOUNTAINS,
  MOUNTAIN_BOUNDS,
  MOUNTAIN_MIDI_MAX,
  MOUNTAIN_MIDI_MIN,
  MOUNTAIN_WIDTH,
} from '../src/mountains.js';
import { CHORDS, chordAtProgress, notesAt, TOTAL_BEATS } from '../src/score.js';
import { DEFAULT_SOUND } from '../src/sound-settings.js';

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const garden = {
  trees: [
    { ...INITIAL_TREES[0], muted: true, music: { chord: 'Gm', steps: { 0: 'rest' }, octave: -1 } },
    ...INITIAL_TREES.slice(1, -1),
  ],
  mountains: { ...DEFAULT_MOUNTAINS, white: { midi: 43, level: 0, duration: 2.5 } },
  score: { bars: { 29: { chord: 'C' } } },
  bpm: 97,
  levels: { ...INITIAL_LEVELS, flute: 0.31 },
  muted: { harp: true },
  sound: { ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, manual: 0.25 } },
};

test('13 вершин разделены, звучат на долях по гармонии такта, деревья остаются в долине', () => {
  const random = seeded(42);
  const { minX, maxX, minY, maxY, gap } = MOUNTAIN_BOUNDS;
  for (let i = 0; i < 128; i++) {
    const { mountains, trees } = generateLandscape(garden, 'all', random);
    const peaks = Object.values(mountains).sort((a, b) => a.x - b.x);
    assert.equal(peaks.length, 13);
    assert.deepEqual(Object.keys(mountains).sort(), Object.keys(DEFAULT_MOUNTAINS).sort());
    for (const [index, { x, y, midi }] of peaks.entries()) {
      assert.ok(x >= minX && x <= maxX && y >= minY && y <= maxY);
      if (index) assert.ok(x - peaks[index - 1].x >= gap);
      assert.ok(Number.isInteger((x * TOTAL_BEATS) / MOUNTAIN_WIDTH));
      assert.ok(Number.isInteger(midi) && midi >= MOUNTAIN_MIDI_MIN && midi <= MOUNTAIN_MIDI_MAX);
      assert.ok(chordAtProgress(x / MOUNTAIN_WIDTH, garden.score).pitchClasses.includes(midi % 12));
    }
    assert.equal(peaks.at(-1), mountains.east);
    assert.equal(mountains.east.midi, CHORDS.C.bass);
    assert.equal(trees.length, garden.trees.length);
    assert.ok(trees.every(({ x, y }) => x > 0 && x < 1 && y > 0 && y < 1));
  }
});

test('Другой пейзаж меняет ритм и высоту баса гор и оркестровые партии', () => {
  const first = generateLandscape(garden, 'all', seeded(17));
  const second = generateLandscape(garden, 'all', seeded(73));
  const peaks = ({ mountains }) => Object.values(mountains).sort((a, b) => a.x - b.x);
  const score = ({ trees }) =>
    Array.from({ length: TOTAL_BEATS * 2 }, (_, step) =>
      notesAt(step, trees, garden.score).map(({ voice, midi }) => [voice, midi]),
    );
  assert.notDeepEqual(peaks(first).map((p) => p.x), peaks(second).map((p) => p.x));
  assert.notDeepEqual(peaks(first).map((p) => p.midi), peaks(second).map((p) => p.midi));
  assert.notDeepEqual(score(first), score(second));
});

test('Режимы независимы, настройки деревьев, вершин и пульта сохраняются, отмена занимает один шаг', () => {
  const original = structuredClone(garden);
  const start = editSession(startSession(garden), { type: 'select', id: garden.trees[3].id });
  const recipes = (trees) => trees.map(({ x, y, ...rest }) => rest);
  for (const scope of ['trees', 'mountains', 'all']) {
    const changes = generateLandscape(garden, scope, seeded(7));
    assert.deepEqual(Object.keys(changes).sort(), scope === 'all' ? ['mountains', 'trees'] : [scope]);
    for (const key of Object.keys(changes)) assert.notDeepEqual(changes[key], original[key]);
    const result = editSession(start, { type: 'landscape', changes });
    assert.equal(result.selectedId, start.selectedId);
    assert.deepEqual(result.garden, { ...original, ...changes });
    assert.deepEqual(recipes(result.garden.trees), recipes(original.trees));
    for (const [id, { level, duration }] of Object.entries(result.garden.mountains)) {
      assert.equal(level, original.mountains[id].level);
      assert.equal(duration, original.mountains[id].duration);
    }
    assert.deepEqual(editSession(result, { type: 'undo' }), start);
    assert.deepEqual(garden, original);
  }
});

test('Старые рощи открываются с исходным рельефом, новая геометрия сохраняется в версии 5', () => {
  const old = JSON.parse(serializeGrove(garden));
  assert.equal(old.version, 4);
  for (const version of [1, 2, 3, 4]) {
    const mountains = version < 3 ? undefined : old.mountains;
    const restored = parseGrove(JSON.stringify({ ...old, version, mountains }));
    assert.deepEqual(restored.mountains, mountains ?? DEFAULT_MOUNTAINS);
  }
  const generated = { ...garden, ...generateLandscape(garden, 'all', seeded(3)) };
  const saved = serializeGrove(generated);
  assert.equal(JSON.parse(saved).version, 5);
  assert.deepEqual(parseGrove(saved), generated);
});

test('На пустой поляне горы не сажают деревья, новые посадки можно полностью отменить', () => {
  const empty = startSession({ ...garden, trees: [] });
  for (const scope of ['mountains', 'trees', 'all']) {
    const changes = generateLandscape(empty.garden, scope, seeded(31));
    const next = editSession(empty, { type: 'landscape', changes });
    assert.equal(next.garden.trees.length, scope === 'mountains' ? 0 : INITIAL_TREES.length);
    assert.deepEqual(editSession(next, { type: 'undo' }), empty);
  }
});

test('Генерация оставляет место для мотива, переклички и последнего аккорда', () => {
  const random = seeded(2026);
  const source = { ...garden, trees: INITIAL_TREES, score: { bars: {} }, muted: {} };
  for (let i = 0; i < 64; i++) {
    const { trees, mountains } = generateLandscape(source, 'all', random);
    const voices = (from, to) => new Set(trees
      .filter((t) => t.x * TOTAL_BEATS >= from && t.x * TOTAL_BEATS < to)
      .map((t) => t.voice));
    assert.ok(voices(0, 8).has('strings'));
    const summit = voices(56, 96);
    for (const voice of ['flute', 'harp', 'strings']) assert.ok(summit.has(voice));
    assert.ok(voices(96, 112).has('harp'));
    assert.equal(voices(112, 120).size, 0);
    assert.equal(mountains.east.midi, CHORDS.Dm.bass);
    assert.ok(mountains.summit.x >= 560 && mountains.summit.x < 960);
  }
});
