import test from 'node:test';
import assert from 'node:assert/strict';
import { LandscapeAudio, renderScore } from '../src/audio.js';
import { INITIAL_TREES, readGarden } from '../src/garden.js';
import { cloudKey, cloudPositions, cloudScore } from '../src/cloud-score.js';
import { mountainScore } from '../src/mountain-sound.js';
import { TOTAL_BEATS } from '../src/score.js';
import { getTreePhrase } from '../src/tree-phrase.js';
import { CLOUD_KEYS, pitchClass, pitchClassName } from '../src/pitch-name.js';

const param = () => ({
  setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
  cancelAndHoldAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {},
});
const node = (fields) => ({ connect(target) { return target; }, disconnect() {}, ...fields });
const source = () => node({ start() {}, stop() {} });
class AudioClock {
  state = 'running';
  sampleRate = 44100;
  currentTime = 0;
  oscillators = [];
  createDynamicsCompressor() { return node({ threshold: param(), knee: param(), ratio: param() }); }
  createGain() { return node({ gain: param() }); }
  createDelay() { return node({ delayTime: param() }); }
  createBiquadFilter() { return node({ frequency: param(), Q: param() }); }
  createStereoPanner() { return node({ pan: param() }); }
  createAnalyser() { return node({ getFloatTimeDomainData() {} }); }
  createOscillator() {
    const oscillator = node({
      frequency: param(), detune: param(),
      start(time) { this.begin = time; }, stop(time) { this.end = time; },
    });
    this.oscillators.push(oscillator);
    return oscillator;
  }
  startRendering() {
    return this.oscillators.map(({ begin, end, frequency }) => ({ begin, end, hz: frequency.value }));
  }
  createBufferSource() { return source(); }
  createBuffer(_, size, rate) { return { duration: size / rate, getChannelData: () => new Float32Array(size) }; }
  close() { this.state = 'closed'; }
}

function setup(t) {
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = AudioClock;
  const engine = new LandscapeAudio();
  t.after(() => {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
    return engine.dispose();
  });
  const check = (...expected) => {
    const notes = engine.soundingPitches();
    assert.equal(notes.length, expected.length, 'Одна туча на каждую высоту');
    assert.deepEqual(new Set(notes), new Set(expected));
  };
  return { engine, check };
}

test('Семь серых и пять грозовых туч соответствуют клавишам во всех октавах', () => {
  assert.equal(CLOUD_KEYS.length, 12);
  assert.deepEqual(CLOUD_KEYS.filter((key) => key.storm).map((key) => key.pitch), [1, 3, 6, 8, 10]);
  for (const { pitch, x, storm } of CLOUD_KEYS) {
    assert.ok(x > 0 && x < 1);
    if (storm) assert.ok(Math.abs(x - (CLOUD_KEYS[pitch - 1].x + CLOUD_KEYS[pitch + 1].x) / 2) < 1e-10);
    for (let n = -1; n <= 11; n++) {
      const midi = pitch + 12 * n;
      assert.equal(pitchClass(midi), pitch);
      assert.equal(/[♭♯]/.test(pitchClassName(midi)), storm);
    }
  }
});

test('Подсветка различает повторные удары, затихает после сброса и не запускает часы в тишине', async (t) => {
  const { engine } = setup(t);
  const before = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  let frame;
  globalThis.requestAnimationFrame = (fn) => { frame = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = undefined; };
  t.after(() => {
    [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = before;
  });
  const snapshots = [];
  const stop = engine.subscribePitches((snapshot) => snapshots.push(snapshot));
  assert.equal(frame, undefined);
  const draw = (time) => {
    engine.ctx.currentTime = time;
    const update = frame;
    frame = undefined;
    update();
  };
  await engine.auditionNote('strings', 62);
  draw(0.05);
  assert.deepEqual(snapshots.at(-1).pitches, [62]);
  const first = snapshots.at(-1).onsets[2];
  draw(0.09);
  assert.equal(snapshots.length, 2);
  await engine.auditionNote('strings', 62);
  draw(0.15);
  assert.ok(snapshots.at(-1).onsets[2] > first);
  await engine.auditionNote('flute', 74);
  draw(0.21);
  assert.deepEqual(snapshots.at(-1).pitches, [62, 74]);
  engine.reset();
  draw(0.23);
  assert.deepEqual(snapshots.at(-1).pitches, []);
  assert.equal(frame, undefined);
  await engine.auditionMountain('west');
  engine.ctx.currentTime = 0.45;
  if (frame) draw(0.45);
  assert.deepEqual(snapshots.at(-1).events, []);
  assert.deepEqual(snapshots.at(-1).pitches, []);
  stop();
});

test('Тучи следуют часам звука, объединяют унисон и учитывают живую правку микшера', async (t) => {
  const { engine, check } = setup(t);
  const chord = [61, 65, 61].map((midi) => ({ midi, velocity: 0.8, duration: 1 }));
  const score = { bars: { 1: { voices: { strings: { 0: chord } } } } };
  await engine.play({ trees: [INITIAL_TREES[0]], score });
  check();
  engine.ctx.currentTime = engine.anchorTime + 0.1;
  check(38, 61, 65);
  engine.update({ sound: { voices: { strings: { octave: 1 } } } });
  check(38, 73, 77);
  engine.update({ sound: { routes: { strings: { score: 0 } } } });
  check(38);
  engine.update({ sound: { layers: { bass: 0 } } });
  check(61, 65);
  engine.update({ sound: { layers: { master: 0 } } });
  check();
  engine.update({ sound: {}, levels: { bass: 0 } });
  check(61, 65);
  engine.pause();
  check();
});

test('На паузе проба голоса подсвечивает тучу, ручная игра на горе звучит отдельно', async (t) => {
  const { engine, check } = setup(t);
  await engine.auditionNote('harp', 70, { duration: 0.5 });
  check();
  engine.ctx.currentTime = 0.1;
  check(70);
  engine.update({ sound: { layers: { preview: 0 } } });
  check();
  engine.update({ sound: { layers: { bass: 0, orchestra: 0, arpeggio: 0 } } });
  engine.ctx.currentTime = 1;
  check();
  assert.equal(await engine.auditionMountain('west'), true);
  engine.ctx.currentTime = 1.3;
  const west = [...engine.notes].find((note) => note.mountainId === 'west');
  assert.ok(west.manual && west.time < engine.ctx.currentTime && west.end > engine.ctx.currentTime);
  assert.equal(west.midi, 38);
  check();
  engine.update({ mountains: { west: { midi: 39 } } });
  assert.equal(west.midi, 39);
  check();
});

test('Два слоя одной ветви дают одну высоту, ручная игра и перебор отключаются раздельно', async (t) => {
  const { engine, check } = setup(t);
  const tree = INITIAL_TREES[0];
  const { branches, steps } = getTreePhrase(tree);
  engine.update({ trees: [tree], sound: { voices: { strings: { octave: -1 } } } });
  await engine.strikeBranch(tree, branches[0]);
  engine.ctx.currentTime = 0.05;
  check(branches[0].midi - 12);
  engine.update({ sound: { ...engine.sound, layers: { tone: 0 } } });
  check(branches[0].midi - 12);
  engine.update({ sound: { layers: { manual: 0, wood: 0 } } });
  check();
  const step = steps[1];
  engine.triggerBranch(tree, step.branch, 0.1, 0.8);
  engine.ctx.currentTime = 0.2;
  check(step.midi);
  engine.update({ sound: { layers: { manual: 0, arpeggio: 0 } } });
  check();
});

test('При повторе одной ноты в разных местах первая туча гаснет независимо от второй', async (t) => {
  const { engine } = setup(t);
  const note = { midi: 37, duration: 0.6, velocity: 0.8 };
  const score = { bars: { 1: { voices: { bass: { 0: [note], 1: [note] } } } } };
  await engine.play({ bpm: 120, trees: [], score });
  const positions = (seconds) => {
    engine.ctx.currentTime = engine.anchorTime + seconds;
    engine.tick();
    const events = [];
    engine.soundingPitches(undefined, events);
    return events.map(({ beat, midi }) => [beat, midi]);
  };
  assert.deepEqual(positions(0.2), [[0, 37]]);
  assert.deepEqual(positions(0.3), [[0, 37], [0.5, 37]]);
  assert.deepEqual(positions(0.55), [[0.5, 37]]);
  assert.deepEqual(positions(0.8), []);
});

test('На втором круге тучи совпадают с нотами оркестра и ветвей без партии гор', async (t) => {
  const { engine } = setup(t);
  const garden = readGarden();
  engine.anchorBeat = TOTAL_BEATS - 0.5;
  await engine.play(garden);
  const start = engine.anchorTime + 0.5 * 60 / engine.bpm;
  const end = start + TOTAL_BEATS * 60 / engine.bpm;
  const heard = new Set();
  for (let time = engine.anchorTime; time < end; time += 0.04) {
    engine.ctx.currentTime = time;
    engine.tick();
    const events = [];
    engine.soundingPitches(undefined, events);
    for (const hit of events) if (hit.time >= start) heard.add(cloudKey(hit.beat, hit.midi));
  }
  const sky = cloudPositions(cloudScore({ ...garden, lap: 1 }));
  assert.deepEqual(heard, new Set(sky.map((cloud) => cloud.key)));
});

function advance(engine, seconds) {
  const end = engine.anchorTime + seconds;
  while (engine.ctx.currentTime < end) {
    engine.ctx.currentTime = Math.min(end, engine.ctx.currentTime + 0.04);
    engine.tick();
  }
}

test('Правки туч удаляют и переносят отдельные ноты аккорда, добавленная нота звучит в октаве голоса', async (t) => {
  const { engine, check } = setup(t);
  const chord = [60, 64, 67].map((midi) => ({ midi, velocity: 0.8, duration: 3 }));
  const score = { bars: { 1: { voices: { strings: { 0: chord } } } } };
  const cloudEdits = {
    's:0:strings:0': null,
    's:0:strings:1': { beat: 1, midi: 63, duration: 0.25 },
    'a:c95252c4-f206-482d-bab8-18c4c3f91a75': { beat: 0.5, midi: 70, duration: 0.5, voice: 'harp' },
  };
  const sound = { voices: { strings: { release: 0.02 }, harp: { octave: 1, release: 0.02 } } };
  await engine.play({ trees: [], bpm: 120, score, cloudEdits, sound });
  advance(engine, 0.1);
  check(67);
  advance(engine, 0.3);
  check(67, 82);
  advance(engine, 0.55);
  check(67, 63);
  advance(engine, 0.7);
  check(67);
});

test('Перенос ветви меняет её звук без дублирования на прежнем месте', async (t) => {
  const { engine, check } = setup(t);
  const tree = INITIAL_TREES[0];
  const cloudEdits = {
    [`t:${tree.id}:0`]: { beat: 0.25, midi: 66, duration: 0.5 },
  };
  for (let i = 1; i < 6; i++) cloudEdits[`t:${tree.id}:${i}`] = null;
  const sound = { layers: { orchestra: 0, bass: 0 }, voices: { strings: { release: 0.02 } } };
  await engine.play({ trees: [tree], bpm: 120, sound, cloudEdits });
  advance(engine, 0.2);
  check(66);
  advance(engine, 0.5);
  check();
  for (let time = 1.05; time < 5; time += 0.04) {
    advance(engine, time);
    check();
  }
});

const oldMountainEdits = { 'm:west': { beat: 0.5, midi: 43, duration: 0.75 }, 'm:mist': null };

test('В соло и в ансамбле гора звучит без тучи, а фоновый бас той же высоты подсвечивается', async (t) => {
  const { engine, check } = setup(t);
  const score = { bars: { 1: { voices: { bass: { 6: [{ midi: 38, duration: 1, velocity: 0.8 }] } } } } };
  const solo = { layers: { bass: 0, orchestra: 0, arpeggio: 0 } };
  await engine.play({ bpm: 120, trees: [], score, sound: solo, cloudEdits: oldMountainEdits });
  advance(engine, 1.25);
  const west = [...engine.notes].find((note) => note.mountainId === 'west');
  assert.ok(west && west.time < engine.ctx.currentTime && west.end > engine.ctx.currentTime);
  assert.equal(west.midi, 38);
  assert.ok(engine.ctx.oscillators.some((osc) => osc.begin === west.time && osc.end > engine.ctx.currentTime));
  check();
  engine.update({ sound: {}, cloudEdits: { 'm:west': null } });
  advance(engine, 1.3);
  assert.ok(engine.notes.has(west));
  check();
  advance(engine, 1.6);
  check(38);
  const events = [];
  engine.soundingPitches(undefined, events);
  assert.deepEqual(events.map(({ midi, beat }) => [midi, beat]), [[38, 3]]);
  advance(engine, 2.3);
  assert.ok(engine.notes.has(west) && west.end > engine.ctx.currentTime);
  check();
});

test('Старые правки туч не меняют расписание, частоты и длительность гор в автономном рендере', async () => {
  const { mountains } = readGarden();
  assert.deepEqual(mountainScore(mountains, oldMountainEdits), mountainScore(mountains));
  const render = (cloudEdits) => renderScore(new AudioClock(), {
    mountains, bpm: 120, trees: [], beats: 10, cloudEdits,
  });
  const original = await render();
  assert.equal(new Set(original.map(({ begin }) => begin)).size, 2);
  assert.deepEqual(await render(oldMountainEdits), original);
});

test('При рендере двух кругов соседние Ре2 звучат в фазе, последний спуск заканчивается к финалу', async () => {
  const { mountains } = readGarden();
  const peaks = [...mountainScore(mountains).values()];
  for (const bpm of [48, 80, 137]) {
    const seconds = TOTAL_BEATS * 60 / bpm;
    const voices = await renderScore(new AudioClock(), { bpm, beats: TOTAL_BEATS * 2, mountains, trees: [] });
    const bass = voices.filter((_, i) => i % 2 === 0);
    assert.equal(bass.length, peaks.length * 2);
    const east = bass[peaks.length - 1], west = bass[peaks.length];
    assert.ok(east.end > west.begin);
    assert.equal(east.hz, west.hz);
    const cycles = (west.begin - east.begin) * west.hz;
    assert.ok(Math.abs(cycles - Math.round(cycles)) < 1e-8);
    assert.ok(Math.abs(bass.at(-1).end - (0.01 + seconds * 2 + 0.015)) < 1e-8);
  }
});

test('Правка за 80 мс до вступления отменяет старую атаку и ставит ровно одну новую', async (t) => {
  const { engine, check } = setup(t);
  const note = { midi: 62, duration: 2, velocity: 0.8 };
  const score = { bars: { 1: { voices: { strings: { 1: [note] } } } } };
  await engine.play({ trees: [], bpm: 120, score });
  advance(engine, 0.17);
  const queued = [...engine.notes].find((n) => n.cloudId === 's:1:strings:0');
  assert.ok(queued.time > engine.ctx.currentTime);
  engine.update({ cloudEdits: { 's:1:strings:0': { beat: 1.5, midi: 69 } } });
  assert.ok(!engine.notes.has(queued));
  advance(engine, 0.3);
  check();
  advance(engine, 0.8);
  const hits = [];
  engine.soundingPitches(undefined, hits);
  assert.deepEqual(hits.map(({ beat, midi }) => [beat, midi]), [[1.5, 69]]);
});

test('При автономном рендере изменение длины тучи меняет время остановки осцилляторов', async () => {
  const score = { bars: { 1: { voices: { bass: { 0: [{ midi: 38, velocity: 0.8, duration: 0.5 }] } } } } };
  async function lengths(cloudEdits) {
    const oscillators = await renderScore(new AudioClock(), {
      bpm: 120, beats: 2, score, cloudEdits, sound: { layers: { mountains: 0 } },
    });
    return oscillators.map(({ begin, end }) => end - begin);
  }
  const before = await lengths();
  const after = await lengths({ 's:0:bass:0': { duration: 1.5 } });
  assert.ok(before.length > 0 && before.length === after.length);
  after.forEach((length, i) => assert.ok(Math.abs(length - before[i] - 0.5) < 1e-8));
});
