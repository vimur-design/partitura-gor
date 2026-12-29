import test from 'node:test';
import { loadPreset } from './presets.js';
import assert from 'node:assert/strict';
import {
  BEATS_PER_BAR,
  chordAtProgress,
  DEFAULT_BPM,
  grovesAt,
  notesAt,
  positionAt,
  SECTIONS,
  TOTAL_BARS,
  TOTAL_BEATS,
  VOICES,
} from '../src/score.js';
import { LandscapeAudio } from '../src/audio.js';

const forest = Array.from({ length: 64 }, (_, index) => ({
  x: index / 64,
  y: 0.5,
  voice: VOICES[index % VOICES.length].id,
}));
const steps = (from, to, trees) =>
  Array.from({ length: to - from }, (_, i) => notesAt(from + i, trees)).flat();

test('При 80 BPM форма длится ровно 90 секунд и повторяется после тридцатого такта', () => {
  assert.equal((TOTAL_BEATS * 60) / DEFAULT_BPM, 90);
  assert.equal(TOTAL_BARS, 30);
  assert.deepEqual(
    SECTIONS.map((s) => ((s.startBar - 1) * BEATS_PER_BAR * 60) / DEFAULT_BPM),
    [0, 18, 42, 72],
  );
  for (const [index, section] of SECTIONS.entries()) {
    const first = (section.startBar - 1) * BEATS_PER_BAR;
    assert.deepEqual(positionAt(first), {
      progress: first / TOTAL_BEATS,
      sectionIndex: index,
      bar: section.startBar,
    });
    assert.equal(positionAt(section.endBar * BEATS_PER_BAR - 0.01).bar, section.endBar);
  }
  assert.equal(positionAt(TOTAL_BEATS - 0.01).bar, 30);
  assert.deepEqual(positionAt(TOTAL_BEATS), positionAt(0));
});

test('У пьесы слышимые границы разделов и диатонические трезвучия', () => {
  const sections = SECTIONS.map((s) => {
    const start = (s.startBar - 1) * BEATS_PER_BAR * 2,
      end = s.endBar * BEATS_PER_BAR * 2;
    return steps(start, end, forest).length / (s.endBar - s.startBar + 1);
  });
  assert.ok(sections[0] * 1.5 < sections[1]);
  assert.ok(sections[1] * 1.2 < sections[2]);
  assert.ok(sections[3] < sections[2] * 0.52);
  const scale = new Set([2, 4, 5, 7, 9, 10, 0]);
  const used = new Set();
  for (let step = 0; step < TOTAL_BEATS * 2; step++) {
    const chord = chordAtProgress(step / (TOTAL_BEATS * 2));
    assert.equal(chord.pitchClasses.length, 3);
    assert.ok(chord.pitchClasses.every((pc) => scale.has(pc)));
    for (const note of notesAt(step, forest)) {
      used.add(note.voice);
      assert.ok(chord.pitchClasses.includes(note.midi % 12));
      assert.ok(note.velocity > 0 && note.velocity <= 1);
      assert.ok(note.midi >= 24 && note.midi <= 98);
    }
  }
  assert.equal(used.size, 4);
  assert.equal(chordAtProgress(0).name, 'Dm');
  assert.equal(chordAtProgress(1).name, 'Dm');
  assert.equal(steps(46, 48, forest).length, 0, 'вдох перед развитием');
  assert.ok(
    [108, 109, 110].every((step) => notesAt(step, forest).some((n) => n.voice === 'bass')),
    'восходящий затакт к кульминации',
  );
  assert.equal(steps(190, 192, forest).length, 0, 'снятие оркестра перед кодой');
  assert.equal(steps(236, 240, forest).length, 0, 'пространство после последнего аккорда');
});

test('Положение и порода дерева меняют место вступления, голос и регистр', () => {
  const tree = { x: 0, y: 0.9, voice: 'harp' };
  const near = notesAt(0, [tree]);
  const far = notesAt(0, [{ ...tree, x: 0.5 }]);
  assert.deepEqual(
    near.map((note) => note.voice),
    ['bass', 'harp'],
  );
  assert.deepEqual(
    far.map((note) => note.voice),
    ['bass'],
  );
  assert.ok(far[0].velocity < near[0].velocity * 0.15);
  assert.ok(notesAt(0, [{ ...tree, y: 0.1 }])[1].midi > near[1].midi);
  assert.equal(notesAt(0, [{ ...tree, voice: 'strings' }]).at(-1).voice, 'strings');
  const lowBass = notesAt(0, [{ ...tree, voice: 'bass' }])[0];
  const highBass = notesAt(0, [{ ...tree, voice: 'bass', y: 0.1 }])[0];
  assert.equal(highBass.midi - lowBass.midi, 12);
  assert.equal(steps(0, TOTAL_BEATS * 2, []).length, 0);
  const boundary = grovesAt(0.995, [tree]).strength;
  assert.ok(Math.abs(boundary - grovesAt(0.005, [tree]).strength) < 1e-10);
});

test('Вариации воспроизводятся после перехода и меняются на следующем круге', () => {
  const first = steps(0, 32, forest);
  assert.deepEqual(first, steps(0, 32, forest));
  const second = steps(TOTAL_BEATS * 2, TOTAL_BEATS * 2 + 32, forest);
  assert.deepEqual(
    first.map((note) => note.voice),
    second.map((note) => note.voice),
  );
  assert.notDeepEqual(
    first.map((note) => note.velocity),
    second.map((note) => note.velocity),
  );
});

test('Зов меняет ритм и голос, в коде разворачивается и разрешается в ре', () => {
  function line(bar, voice) {
    const start = (bar - 1) * 8;
    return Array.from({ length: 8 }, (_, slot) =>
      notesAt(start + slot, forest)
        .filter((n) => n.voice === voice)
        .map((n) => [slot, n.midi % 12]),
    ).flat();
  }
  assert.deepEqual(line(1, 'strings'), [[0, 2], [4, 9], [6, 5]]);
  assert.deepEqual(line(9, 'bass'), [[0, 2], [3, 9], [6, 5]]);
  assert.deepEqual(line(15, 'harp'), [[0, 2], [1, 9], [2, 5]]);
  assert.deepEqual(line(15, 'flute'), [[4, 2], [5, 9], [6, 5]]);
  assert.deepEqual(line(16, 'flute'), line(15, 'harp'));
  assert.deepEqual(line(29, 'harp'), [[0, 5], [2, 9], [4, 2]]);
  for (const { id } of VOICES) assert.deepEqual(line(30, id), [[0, 2]]);
});

test('В обеих сохранённых рощах учащаются атаки и расширяется звучание, в коде остаётся пространство', () => {
  for (const name of ['original', 'current']) {
    const { trees, score } = loadPreset(name);
    const sections = SECTIONS.map(({ startBar, endBar }) => {
      const bars = endBar - startBar + 1;
      const slots = Array.from({ length: 8 * bars }, (_, i) =>
        notesAt(8 * (startBar - 1) + i, trees, score),
      );
      const attacks = slots.filter((chord) => chord.some((n) => n.velocity > 0.15)).length / bars;
      const width = Math.max(...slots.flat().map((n) => Math.abs(n.pan)));
      return { attacks, width };
    });
    const [opening, walk, summit, coda] = sections;
    assert.ok(walk.attacks > 1.5 * opening.attacks);
    assert.ok(summit.attacks > 1.15 * walk.attacks);
    assert.ok(coda.attacks < 0.4 * summit.attacks);
    assert.ok(summit.width > walk.width && walk.width > opening.width && coda.width < walk.width);
    const upper = (lap) =>
      steps(112 + lap * TOTAL_BEATS * 2, 192 + lap * TOTAL_BEATS * 2, trees)
        .filter((n) => n.voice === 'strings')
        .map((n) => n.midi);
    assert.notDeepEqual(upper(0), upper(1));
  }
});

test('На широкой поляне ритм различим и следует уровню последнего звучащего дерева', () => {
  const isolated = { x: 0, y: 0.5, voice: 'harp' };
  const line = (level) => steps(72, 80, [{ ...isolated, music: { level } }]);
  const full = line(1);
  assert.equal(full.length, 3);
  assert.ok(full.every((n) => n.voice === 'bass' && n.velocity > 0.15));
  assert.deepEqual(line(0.5), full.map((n) => ({ ...n, velocity: n.velocity / 2 })));
  assert.deepEqual(line(0), []);
});

function transport() {
  const audio = new LandscapeAudio();
  audio.ctx = {
    state: 'running',
    currentTime: 0,
    close() {
      this.state = 'closed';
    },
  };
  const parameter = { cancelAndHoldAtTime() {}, setTargetAtTime() {} };
  audio.mixer = {
    analyser: {
      getFloatTimeDomainData(buffer) {
        buffer.fill(0.03);
      },
    },
    master: { gain: parameter },
    channels: Object.fromEntries(VOICES.map(({ id }) => [id, { gain: parameter }])),
  };
  const triggered = [];
  audio.trigger = (event, time) => triggered.push({ event, time });
  audio.triggerMountain = () => {};
  return { audio, triggered };
}

test('Пауза сохраняет позицию, темп меняется непрерывно, seek переключает раздел', async (t) => {
  const { audio, triggered } = transport();
  t.after(() => audio.dispose());
  let frame;
  await audio.play({
    bpm: 120,
    trees: forest,
    onFrame: (value) => {
      frame = value;
    },
  });
  assert.ok(triggered.length > 0);
  assert.ok(frame.bass > 0);
  audio.ctx.currentTime = 1.025;
  assert.ok(Math.abs(audio.beat - 2) < 1e-10);
  audio.update({ bpm: 60 });
  assert.ok(Math.abs(audio.beat - 2) < 1e-10);
  audio.ctx.currentTime = 2.025;
  assert.ok(Math.abs(audio.beat - 3) < 1e-10);
  audio.pause();
  audio.ctx.currentTime += 10;
  assert.ok(Math.abs(audio.beat - 3) < 1e-10);
  assert.equal(frame.bass, 0);
  audio.seek(2);
  assert.equal(frame.bar, 15);
  await audio.play();
  audio.seek(3);
  assert.equal(frame.bar, 25);
  assert.equal(audio.playing, true);
  audio.reset();
  assert.deepEqual(frame, { bar: 1, bass: 0, sectionIndex: 0, progress: 0, ridge: null });
});

test('Отложенное включение AudioContext не возобновляет игру после остановки', async () => {
  const { audio } = transport();
  let finishResume;
  audio.prepare = () =>
    new Promise((resolve) => {
      finishResume = resolve;
    });
  const play = audio.play({ trees: forest });
  audio.pause();
  finishResume(true);
  assert.equal(await play, false);
  assert.equal(audio.playing, false);
  await audio.dispose();
});
