import test from 'node:test';
import assert from 'node:assert/strict';
import { LandscapeAudio } from '../src/audio.js';
import { DEFAULT_MOUNTAINS, MOUNTAINS, MOUNTAIN_WIDTH } from '../src/mountains.js';
import { TOTAL_BEATS } from '../src/score.js';

const peaks = [...MOUNTAINS].sort((a, b) => a.progress - b.progress);
const ids = (notes) => notes.map((note) => note.mountainId);

function near(actual, expected, tolerance = 0) {
  assert.ok(Math.abs(actual - expected) < tolerance + 1e-8, `${actual} ≠ ${expected}`);
}

function tickAt(engine, beat) {
  engine.ctx.currentTime = engine.anchorTime + ((beat - engine.anchorBeat) * 60) / engine.bpm;
  engine.tick();
}

function clock(t) {
  const engine = new LandscapeAudio();
  const gain = { cancelAndHoldAtTime() {}, setTargetAtTime() {} };
  engine.ctx = {
    currentTime: 0,
    state: 'running',
    close() {
      this.state = 'closed';
    },
  };
  engine.mixer = {
    master: { gain },
    mountainInputs: Object.fromEntries(peaks.map(({ id }) => [id, { gain }])),
    analyser: {
      getFloatTimeDomainData(samples) {
        samples.fill(0);
      },
    },
  };
  engine.trigger = () => {};
  const attacks = [];
  const byId = Object.fromEntries(peaks.map(({ id }) => [id, []]));
  engine.triggerMountain = (peak, when, manual = false, first = peak.start) => {
    const note = {
      mountainId: peak.id,
      time: when,
      first,
      peakTime: manual ? null : when + ((peak.beat - first) * 60) / engine.bpm,
      end: when + ((peak.end - first) * 60) / engine.bpm,
      manual,
      midi: engine.mountains[peak.id].midi,
      pan: peak.pan,
      cancelled: false,
      setMidi(midi) {
        this.midi = midi;
      },
      stop() {
        this.cancelled = true;
      },
    };
    engine.notes.add(note);
    attacks.push(note);
    byId[peak.id].push(note);
  };
  t.after(() => engine.dispose());
  return { engine, attacks, byId };
}

test('В новой панораме порядок нот, время и стереопозиция пробы следуют вершинам', async (t) => {
  const { engine, attacks } = clock(t);
  const mountains = Object.fromEntries(
    peaks.map(({ id }, i) => [id, { x: 1140 - 90 * i, y: 36 + 10 * i, midi: 30 + i }]),
  );
  await engine.play({ bpm: 80, mountains, trees: [] });
  for (let ms = 27; ms < 90000; ms += 27) {
    engine.ctx.currentTime = ms / 1000;
    engine.tick();
  }
  const order = peaks.map(({ id }) => id).reverse();
  assert.deepEqual(ids(attacks), [...order, order[0]]);
  near(attacks.at(-1).time, engine.anchorTime + 90);
  const firstLap = attacks.slice(0, peaks.length);
  for (const note of firstLap) {
    const { x, midi } = mountains[note.mountainId];
    const progress = x / MOUNTAIN_WIDTH;
    const { start } = engine.peaks.get(note.mountainId);
    near(note.time, engine.anchorTime + start * 0.75);
    near(note.peakTime, engine.anchorTime + progress * 90);
    assert.ok(note.time < note.peakTime);
    assert.equal(note.midi, midi);
    assert.equal(note.pan, (progress - 0.5) * 0.24);
  }
  await engine.auditionMountain('west');
  assert.equal(attacks.at(-1).manual, true);
  assert.equal(attacks.at(-1).pan, firstLap.at(-1).pan);
});

test('Смена рельефа в окне планирования отменяет прежнюю атаку и учитывает новую без повтора', async (t) => {
  const { engine, attacks, byId: { pine, white } } = clock(t);
  const layout = (x) => ({ white: { x, y: 90, midi: 43 } });
  await engine.play({ bpm: 120, mountains: layout(360), trees: [] });
  const original = engine.peaks.get('white');
  tickAt(engine, original.start - 0.14);
  assert.deepEqual(ids(attacks), ['west', 'pine', 'white']);
  near(white[0].time, engine.anchorTime + original.start * 0.5);
  assert.ok(white[0].time > engine.ctx.currentTime);
  engine.update({ mountains: layout(359) });
  assert.equal(white[0].cancelled, true);
  engine.tick();
  assert.equal(white.length, 2);
  near(white[1].time, engine.anchorTime + engine.peaks.get('white').start * 0.5);
  near(white[1].peakTime, engine.anchorTime + 17.95);
  engine.update({ mountains: { ...layout(359), summit: { x: 800, y: 52 } } });
  engine.tick();
  assert.equal(white[1].cancelled, false);
  assert.equal(pine[0].cancelled, false);
  assert.deepEqual(ids(attacks), ['west', 'pine', 'white', 'white']);
  engine.update({ mountains: layout(121) });
  assert.ok(engine.peaks.get('white').end < engine.beat);
  engine.tick();
  assert.equal(white[1].cancelled, true);
  assert.equal(pine[0].cancelled, true);
  assert.deepEqual(ids(attacks), ['west', 'pine', 'white', 'white', 'pine']);
  near(pine[1].first, engine.beat);
});

test('Все вершины играют по одному разу на круг, без деревьев и в координате курсора', async (t) => {
  const { engine, attacks } = clock(t);
  await engine.play({ bpm: 120, trees: [] });
  for (let ms = 27; ms < 120000; ms += 27) {
    engine.ctx.currentTime = ms / 1000;
    engine.tick();
  }
  assert.deepEqual(
    ids(attacks),
    [...peaks, ...peaks, peaks[0]].map((peak) => peak.id),
  );
  for (let i = 0; i < attacks.length; i++) {
    const peak = peaks[i % peaks.length];
    const lap = Math.floor(i / peaks.length);
    const { start } = engine.peaks.get(peak.id);
    near(attacks[i].first, start);
    near(attacks[i].time, 0.025 + (lap * TOTAL_BEATS + start) * 0.5);
    near(attacks[i].peakTime, 0.025 + (lap + peak.progress) * TOTAL_BEATS * 0.5);
  }
});

test('На стыке кругов первая гора вступает один раз до окончания последней', async (t) => {
  const { engine, attacks, byId: { west, east } } = clock(t);
  await engine.play({ bpm: 120, trees: [] });
  assert.deepEqual(ids(attacks), ['west']);
  near(west[0].first, 0);
  const seam = engine.anchorTime + TOTAL_BEATS * 0.5;
  tickAt(engine, engine.peaks.get('east').start - 0.1);
  tickAt(engine, TOTAL_BEATS - 0.14);
  assert.deepEqual(ids(attacks), ['west', 'evening', 'east', 'west']);
  near(east[0].end, seam + 0.7 * 0.5);
  near(west[1].time, seam);
  near(west[1].first, 0);
  for (const offset of [-0.02, 0, 0.17, 0.35, 0.69]) {
    tickAt(engine, TOTAL_BEATS + offset);
    assert.equal(east[0].cancelled, false);
    assert.ok(east[0].end > engine.ctx.currentTime);
  }
  tickAt(engine, TOTAL_BEATS + 0.71);
  assert.deepEqual(ids(attacks), ['west', 'evening', 'east', 'west']);
  assert.equal(west[1].cancelled, false);
  assert.ok(east[0].end < engine.ctx.currentTime && engine.ctx.currentTime < west[1].peakTime);
});

test('Переход и смена темпа в седловине продолжают оба склона с текущей доли', async (t) => {
  const { engine, attacks, byId: { west, pine, white } } = clock(t);
  await engine.play({ bpm: 80, trees: [] });
  engine.seekBar(6);
  near(engine.beat, 20);
  assert.deepEqual(ids(attacks), ['west', 'pine', 'white']);
  assert.equal(west[0].cancelled, true);
  assert.ok(pine[0].peakTime < engine.anchorTime && engine.anchorTime < white[0].peakTime);
  for (const note of [pine[0], white[0]]) {
    near(note.first, 20);
    near(note.time, engine.anchorTime);
    assert.ok(note.end > note.time);
  }
  tickAt(engine, 20.25);
  engine.update({ bpm: 60 });
  assert.ok(pine[0].cancelled && white[0].cancelled);
  engine.tick();
  near(engine.beat, 20.25);
  for (const note of [pine[1], white[1]]) {
    const peak = engine.peaks.get(note.mountainId);
    near(note.first, 20.25);
    near(note.time, engine.ctx.currentTime + 0.002);
    near(note.peakTime, note.time + peak.beat - note.first);
    near(note.end, note.time + peak.end - note.first);
    assert.equal(note.midi, peak.midi);
  }
  tickAt(engine, 20.5);
  tickAt(engine, engine.peaks.get('pine').end);
  assert.deepEqual(ids(attacks), ['west', 'pine', 'white', 'pine', 'white']);
  assert.equal(white[1].cancelled, false);
});

test('Настройка горы, темп, пауза и переход берегут порядок отложенных горных нот', async (t) => {
  const { engine, byId: { mist, west } } = clock(t);
  await engine.play({ bpm: 120, trees: [] });
  const peak = engine.peaks.get('mist');
  const firstBeat = peak.start;
  const firstTime = engine.anchorTime + firstBeat * 0.5;
  engine.ctx.currentTime = firstTime - 0.07;
  engine.tick();
  assert.equal(mist.length, 1);
  engine.update({
    treeSpans: new Map(),
    trees: [],
    score: { bars: {} },
    mountains: { ...DEFAULT_MOUNTAINS, [peak.id]: { midi: 45, level: 0.61 } },
  });
  assert.equal(mist[0].midi, 45);
  assert.equal(mist[0].cancelled, false);
  engine.tick();
  assert.equal(mist.length, 1);
  engine.update({ bpm: 60 });
  assert.equal(mist[0].cancelled, true);
  engine.ctx.currentTime += 0.05;
  engine.tick();
  assert.equal(mist.length, 2);
  assert.equal(mist[1].midi, 45);
  near(mist[1].time, firstTime + 0.07);
  near(mist[1].peakTime, firstTime + 0.07 + peak.beat - firstBeat);
  engine.pause();
  assert.equal(mist[1].cancelled, true);
  engine.ctx.currentTime += 1;
  await engine.play();
  assert.equal(mist.length, 2);
  engine.ctx.currentTime += 0.05;
  engine.tick();
  assert.equal(mist.length, 3);
  near(mist[2].time, engine.anchorTime + 0.09);
  engine.ctx.currentTime = mist[2].time + 0.015;
  engine.pause();
  assert.equal(mist[2].cancelled, true);
  await engine.play();
  engine.tick();
  assert.equal(mist.length, 4);
  near(mist[3].first, firstBeat + 0.015);
  near(mist[3].peakTime, engine.anchorTime + peak.beat - engine.anchorBeat);
  engine.seekBar(1);
  assert.equal(mist[3].cancelled, true);
  engine.ctx.currentTime = engine.anchorTime + firstBeat - 0.05;
  engine.tick();
  assert.equal(mist.length, 5);
  near(mist[4].first, firstBeat);
  assert.equal(west.length, 5);
  near(west.at(-1).first, 0);
});

test('Переход к такту на подъёме или на спуске продолжает склон с позиции курсора', async (t) => {
  const { engine, byId: { white, west, silver } } = clock(t);
  await engine.play({ bpm: 80, mountains: { white: { x: 300, y: 90 } } });
  const peak = engine.peaks.get('white');
  assert.ok(peak.start < 28 && peak.beat === 30 && peak.end > 32);
  engine.seekBar(8);
  assert.equal(white.length, 1);
  assert.equal(white[0].mountainId, 'white');
  near(white[0].first, 28);
  near(white[0].time, engine.anchorTime);
  near(white[0].peakTime, engine.anchorTime + 1.5);

  engine.seekBar(9);
  assert.equal(white[0].cancelled, true);
  assert.equal(white.length, 2);
  assert.equal(white[1].mountainId, 'white');
  near(white[1].first, 32);
  near(white[1].time, engine.anchorTime);
  assert.ok(white[1].peakTime < white[1].time);
  tickAt(engine, peak.end);
  assert.equal(white.length, 2);
  assert.equal(west.length, 1);
  assert.equal(west[0].cancelled, true);
  assert.equal(silver.length, 1);
  near(silver[0].first, peak.end);
});

test('Смена темпа в середине горы сохраняет позицию и пересчитывает время до вершины', async (t) => {
  const { engine, byId: { white, pine, silver } } = clock(t);
  await engine.play({ bpm: 120, mountains: { white: { x: 300, y: 90 } } });
  const peak = engine.peaks.get('white');
  tickAt(engine, peak.start - 0.1);
  assert.equal(white.length, 1);
  for (const [beat, bpm] of [[28, 60], [32, 90]]) {
    tickAt(engine, beat);
    const previous = white.at(-1);
    engine.update({ bpm });
    assert.equal(previous.cancelled, true);
    engine.tick();
    const resumed = white.at(-1);
    assert.equal(resumed.mountainId, 'white');
    near(resumed.first, beat);
    near(resumed.time, engine.ctx.currentTime, 0.002);
    near(resumed.peakTime, engine.ctx.currentTime + ((peak.beat - beat) * 60) / bpm, 0.002);
  }
  tickAt(engine, peak.end);
  assert.equal(white.length, 3);
  assert.equal(pine.length, 1);
  assert.equal(silver.length, 1);
  near(silver[0].first, peak.end);
});

test('Перенос вершины вперёд во время подъёма прерывает старый склон и планирует новый', async (t) => {
  const { engine, byId: { white, silver } } = clock(t);
  const layout = (x) => ({ white: { x, y: 90 } });
  await engine.play({ bpm: 120, mountains: layout(300) });
  tickAt(engine, 28);
  assert.equal(white.length, 1);
  near(white[0].first, 28);
  near(white[0].peakTime, engine.anchorTime + 15, 0.002);

  engine.update({ mountains: layout(482) });
  assert.equal(white[0].cancelled, true);
  tickAt(engine, 30);
  assert.equal(white.length, 1);
  const moved = engine.peaks.get('white');
  tickAt(engine, moved.start - 0.1);
  near(white[1].first, moved.start);
  near(white[1].time, engine.anchorTime + moved.start * 0.5);
  near(white[1].peakTime, engine.anchorTime + 24.1);
  tickAt(engine, moved.beat);
  assert.equal(white.length, 2);
  assert.equal(silver.length, 1);
  near(silver[0].first, 30);
  assert.equal(silver[0].cancelled, false);
});

test('Проба горы подчиняется её уровню, голосу, мастеру и слою гор', async () => {
  const engine = new LandscapeAudio();
  const { id } = peaks[0];
  engine.prepare = () => assert.fail('Выключенная гора попыталась открыть AudioContext');
  assert.equal(await engine.auditionMountain('нет такой горы'), false);
  for (const layers of [{ mountains: 0 }, { master: 0 }]) {
    engine.update({ sound: { layers } });
    assert.equal(await engine.auditionMountain(id), false);
  }
  engine.update({ sound: {}, levels: { bass: 0 } });
  assert.equal(await engine.auditionMountain(id), false);
  engine.update({ levels: { bass: 1 }, mountains: { [id]: { level: 0 } } });
  assert.equal(await engine.auditionMountain(id), false);

  engine.prepare = async () => true;
  engine.ctx = { currentTime: 0 };
  const hits = [];
  engine.triggerMountain = (peak, when, manual) => hits.push([peak.id, when, manual]);
  engine.update({
    mountains: DEFAULT_MOUNTAINS,
    sound: {
      layers: { bass: 0, manual: 0, preview: 0 },
      routes: { bass: { score: 0, manual: 0, preview: 0 } },
    },
  });
  engine.mixer = { master: { gain: { cancelAndHoldAtTime() {}, setTargetAtTime() {} } } };
  assert.equal(await engine.auditionMountain(id), true);
  assert.deepEqual(hits, [[id, 0.008, true]]);
});
