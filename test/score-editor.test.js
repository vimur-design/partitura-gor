import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHORDS,
  chordAtProgress,
  chordForBar,
  normalizeScore,
  notesAt,
  TOTAL_BEATS,
  VOICES,
} from '../src/score.js';

const note = { midi: 66, duration: 1.25, velocity: 0.45 };
const trees = VOICES.map(({ id }) => ({ voice: id, x: 0, y: 0.4 }));
const first = (events, voice) => events.filter((event) => event.voice === voice);

test('Ноты редактора управляют каждым из четырёх голосов и повторяются в выбранном шаге', () => {
  const bar = 30,
    slot = 7;
  const step = (bar - 1) * 8 + slot;
  for (const { id } of VOICES) {
    const written = [note, { ...note, midi: 71, duration: 0.35, velocity: 0.91 }];
    const score = normalizeScore({ bars: { [bar]: { voices: { [id]: { [slot]: written } } } } });
    const events = notesAt(step, [], score);
    assert.deepEqual(
      events.map(({ midi, velocity, duration }) => ({ midi, duration, velocity })),
      written,
    );
    assert.ok(events.every((event) => event.voice === id && event.explicit));
    assert.deepEqual(notesAt(step - 1, [], score), []);
    assert.deepEqual(notesAt(step + TOTAL_BEATS * 2, [], score), events);
    assert.equal(chordAtProgress(1, score), CHORDS.Dm);
  }
});

test('Аккорд такта одинаков для автооркестра и деревьев, абсолютная записанная высота сохраняется', () => {
  const score = normalizeScore({ bars: { 1: { chord: 'F', voices: { flute: { 0: [note] } } } } });
  assert.equal(chordAtProgress(0.025, score), CHORDS.F);
  assert.equal(chordAtProgress(0.04, score), CHORDS.Dm);
  assert.equal(chordForBar(1, score), CHORDS.F);
  const events = notesAt(0, trees, score);
  assert.deepEqual(
    first(events, 'flute').map((event) => event.midi),
    [66],
  );
  assert.ok(
    events
      .filter((event) => !event.explicit)
      .every((event) => CHORDS.F.pitchClasses.includes(event.midi % 12)),
  );
});

test('Пауза убирает один голос на одном шаге; пустой редактор восстанавливает исходные голоса', () => {
  const score = normalizeScore({
    bars: { 1: { voices: { bass: { 0: [] }, harp: { 0: [{ ...note, velocity: 0 }] } } } },
  });
  const original = notesAt(0, trees);
  assert.ok(first(original, 'bass').length && first(original, 'harp').length);
  assert.deepEqual(
    notesAt(0, trees, score),
    original.filter(({ voice }) => !['bass', 'harp'].includes(voice)),
  );
  assert.deepEqual(notesAt(8, trees, score), notesAt(8, trees));
  assert.deepEqual(notesAt(0, trees, normalizeScore()), original);
  assert.deepEqual(normalizeScore({ bars: { 1: { chord: 'Dm', voices: { strings: {} } } } }), { bars: {} });
});

test('Повреждённая нота не создаёт случайную паузу; строгий импорт отклоняет повреждённую партитуру', () => {
  const score = {
    bars: {
      4: { chord: 'Am', voices: { bass: { 1: [{ ...note, midi: 900 }], 2: [] }, flute: { 3: [note] } } },
    },
  };
  assert.throws(() => normalizeScore(score, { strict: true }), /партитур/);
  assert.deepEqual(normalizeScore(score), {
    bars: { 4: { chord: 'Am', voices: { bass: { 2: [] }, flute: { 3: [note] } } } },
  });
  assert.deepEqual(normalizeScore(undefined, { strict: true }), { bars: {} });
  for (const input of [
    null,
    [],
    { bars: { 31: {} } },
    { bars: { 2: { chord: '__proto__' } } },
    { bars: { 1: { voices: { bass: { 8: [] } } } } },
  ])
    assert.throws(() => normalizeScore(input, { strict: true }), /партитур/);
  const canonical = normalizeScore(score);
  assert.deepEqual(normalizeScore(JSON.parse(JSON.stringify(canonical)), { strict: true }), canonical);
});

test('Громкость одного дерева изменяет вклад в рощу, ноль убирает его из всех автоматических партий', () => {
  const tree = { voice: 'harp', x: 0, y: 0.5 };
  const at = (level) => notesAt(0, [{ ...tree, music: { level } }]);
  assert.deepEqual(at(1), notesAt(0, [tree]));
  assert.deepEqual(at(0), []);
  assert.equal(first(at(0.25), 'harp')[0].velocity, first(at(1), 'harp')[0].velocity * 0.25);
});
