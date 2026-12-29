import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from './presets.js';
import { cloudPositions, cloudScore, cloudY } from '../src/cloud-score.js';
import { notesAt, TOTAL_BEATS } from '../src/score.js';
import { planCrossings } from '../src/branch-sound.js';
import { treeSpan } from '../src/tree-position.js';
import { generateLandscape } from '../src/generate-landscape.js';
import { normalizeSound } from '../src/sound-settings.js';

const grove = loadPreset('current');
const { trees, score, mountains } = grove;
const spans = new Map(trees.map((tree) => [tree.id, treeSpan(tree.y, { width: 767, height: 300 })]));
const plan = (changes = {}) => cloudScore({ ...grove, spans, ...changes });
const bySource = (events, source) => events.filter((event) => event.source === source);
const notes = (events) => events.map(({ beat, midi, voice, duration }) =>
  [Number(beat.toFixed(8)), midi, voice, Number(duration.toFixed(8))]).sort();

test('Высокие ноты находятся выше низких, включая крайние регистры и соседние полутона', () => {
  for (let midi = -12; midi <= 144; midi++) {
    const y = cloudY(midi);
    assert.ok(y >= 0 && y <= 1);
    if (midi > -12) assert.ok(y < cloudY(midi - 1), 'Нарушен порядок у MIDI ' + midi);
  }
});

test('Тучи оркестра и фонового баса следуют вариациям каждого круга в пределах одной панорамы', () => {
  for (const lap of [0, 1]) {
    const expected = [];
    for (let i = 0; i < TOTAL_BEATS * 2; i++) {
      for (const event of notesAt(lap * TOTAL_BEATS * 2 + i, trees, score))
        expected.push({ ...event, beat: i / 2 });
    }
    const events = plan({ lap });
    assert.ok(events.every(({ beat }) => beat >= 0 && beat < TOTAL_BEATS));
    assert.deepEqual(notes(bySource(events, 'score')), notes(expected));
  }
});

test('Ветви контрабаса и других тембров видны в небе, а горы звучат отдельно', () => {
  const events = plan();
  const branches = planCrossings(trees, spans, score)
    .filter(({ melody, resonate }) => melody || resonate)
    .map(({ tree, branch, beat, duration }) => ({ voice: tree.voice, midi: branch.midi, beat, duration }));
  assert.ok(branches.some(({ voice }) => voice === 'bass'));
  assert.deepEqual(notes(bySource(events, 'tree')), notes(branches));
  assert.deepEqual(bySource(events, 'mountain'), []);
  assert.ok(events.every(({ id }) => !id.startsWith('m:')));
});

test('Настройки вершины и новый рельеф не меняют тучи, включая фоновый и ручной бас', () => {
  const id = 'a:3f774941-e40e-4641-bf6c-7079f2140065';
  const cloudEdits = { [id]: { voice: 'bass', beat: 10.5, midi: 36, duration: 0.75 } };
  const sky = (changes) => plan({ cloudEdits, ...changes });
  const events = sky();
  assert.ok(events.some((e) => e.id.startsWith('s:') && e.voice === 'bass'));
  assert.ok(events.some((e) => e.id === id && e.voice === 'bass' && e.beat === 10.5 && e.midi === 36));
  const west = { ...mountains.west, midi: 46, level: 0.2, duration: 2.5 };
  assert.deepEqual(sky({ mountains: { ...mountains, west } }), events);
  const ridge = generateLandscape(grove, 'mountains', () => 0.42);
  assert.notDeepEqual(ridge.mountains, mountains);
  assert.deepEqual(sky(ridge), events);
});

test('Октавы голосов поднимают и опускают тучи всех партий без сдвига во времени', () => {
  const sound = normalizeSound({ voices: {
    bass: { octave: -1 }, strings: { octave: 1 }, harp: { octave: -2 }, flute: { octave: 2 },
  } });
  const shifted = plan().map((e) => ({ ...e, midi: e.midi + 12 * sound.voices[e.voice].octave }));
  assert.deepEqual(notes(plan({ sound })), notes(shifted));
});

test('При соло гор небо пустеет, отключение самих гор оставляет все тучи', () => {
  const all = plan();
  const mix = (layers, routes) => plan({ sound: normalizeSound({ layers, routes }) });
  assert.deepEqual(mix({ master: 0 }), []);
  assert.deepEqual(mix({ bass: 0, orchestra: 0, arpeggio: 0, mountains: 1 }), []);
  assert.deepEqual(mix({ mountains: 0 }), mix({ mountains: 1 }));
  const muted = plan({ levels: { ...grove.levels, bass: 0 } });
  assert.deepEqual(notes(muted), notes(all.filter((e) => e.voice !== 'bass')));
  const routed = mix({ mountains: 0 }, { strings: { score: 0 }, flute: { arpeggio: 0 } });
  assert.deepEqual(notes(routed), notes(all.filter((e) =>
    (e.source === 'score' && e.voice !== 'strings') || (e.source === 'tree' && e.voice !== 'flute'))));
  assert.deepEqual(notes(mix({ wood: 0, tone: 0 })), notes(all.filter((e) => e.source !== 'tree')));
});

test('На пустой поляне вписанный аккорд виден целиком, паузы и нулевая сила не оставляют туч', () => {
  const chord = [61, 73, 61, 65].map((midi, i) => ({ midi, duration: 0.5, velocity: i === 3 ? 0 : 0.6 }));
  const written = { bars: { 30: { voices: { harp: { 6: [], 7: chord } } } } };
  const events = plan({ score: written, trees: [] });
  assert.deepEqual(notes(events), notes(chord.slice(0, 3).map((note) =>
    ({ ...note, voice: 'harp', beat: TOTAL_BEATS - 0.5 }))));
});

test('Только одновременный унисон делит тучу, повторы и октавы сохраняют свои места', () => {
  const note = (midi, duration = 1) => ({ midi, duration, velocity: 0.6 });
  const harp = { 0: [note(60), note(60, 2), note(61), note(72)], 3: [note(60)] };
  const events = plan({
    trees: [], score: { bars: { 16: { voices: { harp } } } },
  });
  const points = cloudPositions(events);
  assert.deepEqual(points.map(({ midi, x, y, storm }) => [midi, x, y, storm]), [
    [60, 0.5, cloudY(60), false],
    [61, 0.5, cloudY(61), true],
    [72, 0.5, cloudY(72), false],
    [60, 0.5 + 1.5 / TOTAL_BEATS, cloudY(60), false],
  ]);
  assert.equal(points[0].duration, 2);
  assert.deepEqual(events.map((e) => e.duration), [1, 2, 1, 1, 1]);
});
