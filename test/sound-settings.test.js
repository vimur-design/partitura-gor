import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PREVIEW, DEFAULT_SOUND, isValidSound, normalizeSound } from '../src/sound-settings.js';
import { LandscapeAudio } from '../src/audio.js';
import { INITIAL_TREES } from '../src/garden.js';
import { getTreePhrase } from '../src/tree-phrase.js';

test('Микшер читает прежние и неполные настройки и сохраняет нулевую громкость', () => {
  assert.equal(isValidSound(undefined), true);
  assert.deepEqual(normalizeSound({}), DEFAULT_SOUND);
  const mix = normalizeSound({
    layers: { master: 0 },
    voices: { flute: { waveform: 'square', pan: -1, vibratoDepth: 0 } },
  });
  assert.equal(mix.layers.master, 0);
  assert.equal(mix.voices.flute.pan, -1);
  assert.equal(mix.voices.flute.vibratoDepth, 0);
  assert.equal(mix.voices.flute.release, DEFAULT_SOUND.voices.flute.release);
  assert.equal(isValidSound(mix), true);
  assert.deepEqual(normalizeSound(mix), mix);
  for (const invalid of [
    null,
    { layers: [] },
    { layers: { master: 2 } },
    { voices: { harp: { octave: 0.5 } } },
    { voices: { bass: { vibratoRate: 2 } } },
    { voices: { flute: { waveform: 'noise' } } },
  ]) {
    assert.equal(isValidSound(invalid), false);
  }
});

test('Каждый голос сохраняет свою ноту пробы, длительность и силу, включая тишину', () => {
  const previews = { strings: { midi: 76, duration: 8, velocity: 0 }, harp: { duration: 0.05 } };
  assert.ok(isValidSound({ previews }));
  const mix = normalizeSound({ previews });
  assert.deepEqual(mix.previews.strings, previews.strings);
  assert.deepEqual(mix.previews.harp, { ...DEFAULT_PREVIEW, duration: 0.05 });
  assert.deepEqual(mix.previews.flute, DEFAULT_PREVIEW);
  assert.deepEqual(normalizeSound(mix), mix);
  assert.ok(isValidSound(mix));
  for (const invalid of [
    { flute: { midi: 69.5 } },
    { flute: { midi: 108 } },
    { strings: { duration: 0 } },
    { harp: { velocity: 1.01 } },
    { bass: { unknown: 0.3 } },
    { violin: {} },
    { flute: null },
    [],
  ])
    assert.equal(isValidSound({ previews: invalid }), false);
});

test('Посадка учитывает настройки пробы, а прослушивание выписанной ноты сохраняет её запись', async () => {
  const engine = new LandscapeAudio();
  engine.prepare = async () => true;
  engine.ctx = { currentTime: 0 };
  engine.mixer = { master: { gain: { cancelAndHoldAtTime() {}, setTargetAtTime() {} } } };
  const heard = [];
  engine.trigger = ({ voice, midi, duration, velocity }) => heard.push({ voice, midi, duration, velocity });
  await engine.audition('flute', 0, 0);
  const baseline = heard.at(-1);
  engine.update({ sound: { previews: { flute: { duration: 2, velocity: 0.4 } } } });
  await engine.audition('flute', 0, 0);
  assert.deepEqual(heard.at(-1), { ...baseline, duration: 2, velocity: 0.4 });
  engine.update({ sound: { previews: { flute: { midi: 42, duration: 0.1, velocity: 1 } } } });
  await engine.audition('flute', 0, 0);
  await engine.audition('flute', 1, 0.75);
  assert.deepEqual(heard.slice(-2), Array(2).fill({ voice: 'flute', midi: 42, duration: 0.1, velocity: 1 }));
  engine.update({ sound: { previews: { flute: { midi: 45, velocity: 0 } } } });
  assert.equal(await engine.audition('flute'), false);
  await engine.auditionNote('flute', 72, { duration: 3, velocity: 0.63 });
  assert.deepEqual(heard.at(-1), { voice: 'flute', midi: 72, duration: 3, velocity: 0.63 });
});

test('Отключённые каналы блокируют ручную игру и пробу даже при остановленном транспорте', async () => {
  const engine = new LandscapeAudio();
  const tree = INITIAL_TREES[0];
  const branch = getTreePhrase(tree).branches[0];
  engine.prepare = () => assert.fail('Заглушённый источник попытался включить AudioContext');
  engine.update({ trees: INITIAL_TREES });
  for (const layers of [{ master: 0 }, { preview: 0 }]) {
    engine.update({ sound: { layers } });
    assert.equal(await engine.audition('strings', 0.5, 0.1), false);
    assert.equal(await engine.auditionNote('strings', 65), false);
  }
  for (const layers of [{ master: 0 }, { manual: 0 }, { wood: 0, tone: 0 }]) {
    engine.update({ sound: { layers } });
    assert.equal(await engine.strikeBranch(tree, branch), false);
  }
  engine.update({ sound: { routes: { strings: { preview: 0, manual: 0 } } } });
  assert.equal(await engine.strikeBranch(tree, branch), false);
  assert.equal(await engine.auditionNote('strings', 65), false);
  engine.update({ sound: {}, levels: { strings: 0 } });
  assert.equal(await engine.strikeBranch(tree, branch), false);
  assert.equal(await engine.auditionNote('strings', 65), false);
});

test('Переход к выбранному такту доступен в паузе и сохраняет размер всего круга', () => {
  const engine = new LandscapeAudio();
  let frame;
  engine.update({ onFrame: (v) => (frame = v) });
  engine.seekBar(30);
  assert.equal(frame.bar, 30);
  assert.equal(engine.beat, 116);
  engine.seekBar(31);
  assert.equal(engine.beat, 116);
  engine.seek(1);
  assert.equal(frame.bar, 7);
  assert.equal(engine.playing, false);
});

test('Правка последнего такта сохраняет звучащие ноты первого и ручную пробу, перепланируя будущие атаки', () => {
  const engine = new LandscapeAudio();
  engine.update({ trees: INITIAL_TREES });
  engine.ctx = { currentTime: 1.2 };
  engine.playing = true;
  engine.anchorTime = 0;
  engine.nextStep = 5;
  const stopped = [];
  const tree = INITIAL_TREES[0];
  const add = (id, attrs) => {
    const note = {
      time: 1,
      voice: 'strings',
      stop() {
        stopped.push(id);
      },
      ...attrs,
    };
    engine.notes.add(note);
  };
  add('оркестр', { scoreStep: 2 });
  add('дерево', { tree });
  add('ручная ветвь', { tree, manual: true, time: 1.205 });
  add('проба', { manual: true, time: 1.21 });
  add('будущий оркестр', { scoreStep: 4, time: 1.5 });
  add('будущая ветвь', { tree, time: 1.24 });
  engine.update({ score: { bars: { 30: { chord: 'F' } } } });
  assert.deepEqual(stopped, ['будущий оркестр', 'будущая ветвь']);
  assert.equal(engine.nextStep, 4);
  assert.equal(engine.notes.size, 4);
  engine.reset();
  assert.equal(engine.notes.size, 0);
});

test('Каждый голос сохраняет четыре независимых входа и поддерживает частичную матрицу старой рощи', () => {
  const routes = { strings: { score: 0, manual: 0.45 }, flute: { preview: 0.2 } };
  assert.ok(isValidSound({ routes }));
  const mix = normalizeSound({ routes });
  assert.deepEqual(mix.routes.strings, { score: 0, arpeggio: 1, manual: 0.45, preview: 1 });
  assert.equal(mix.routes.flute.score, 1);
  assert.equal(mix.routes.flute.preview, 0.2);
  assert.deepEqual(mix.routes.bass, DEFAULT_SOUND.routes.bass);
  assert.deepEqual(normalizeSound(mix), mix);
  for (const invalid of [
    { bass: { score: 1.1 } },
    { strings: { wood: 1 } },
    { harp: null },
    { ghost: { score: 1 } },
  ]) {
    assert.equal(isValidSound({ routes: invalid }), false);
  }
});
