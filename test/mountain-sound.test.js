import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from './presets.js';
import {
  bassPitch, mountainsFor, moveSummit, mountainProjection,
  DEFAULT_MOUNTAINS, MOUNTAIN_BOUNDS, MOUNTAIN_WIDTH,
} from '../src/mountains.js';
import { mountainProfile } from '../src/mountain-profile.js';
import { mountainScore, mountainCurve, mountainGain, ridgeAt, slopeDrop } from '../src/mountain-sound.js';
import { chordAtProgress, TOTAL_BEATS } from '../src/score.js';
import { generateLandscape } from '../src/generate-landscape.js';
import { LandscapeAudio } from '../src/audio.js';
import { serializeGrove, parseGrove } from '../src/grove-file.js';
import { readGarden } from '../src/garden.js';

test('Высота горы управляет силой, яркостью и выбором ноты внутри аккорда', () => {
  const { minY, maxY } = MOUNTAIN_BOUNDS;
  for (const { id, x, progress } of mountainsFor()) {
    const chord = chordAtProgress(progress);
    let previous = null;
    for (let y = maxY; y >= minY; y -= 3) {
      const midi = bassPitch(x, y);
      assert.ok(chord.pitchClasses.includes(midi % 12));
      const peak = mountainScore({ [id]: { x, y, midi } }).get(id);
      if (previous) {
        assert.ok(peak.midi >= previous.midi);
        assert.ok(peak.velocity > previous.velocity);
        assert.ok(peak.brightness > previous.brightness);
        assert.equal(peak.beat, previous.beat);
      }
      previous = peak;
    }
    assert.ok(previous.midi > bassPitch(x, maxY));
  }
});

test('Весь слышимый склон следует реальному контуру, пик точно под меткой, по краям тишина', () => {
  let seed = 7457;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const garden = { mountains: DEFAULT_MOUNTAINS };
  for (let i = 0; i < 32; i++) {
    const { mountains } = i ? generateLandscape(garden, 'mountains', rand) : garden;
    for (const peak of mountainScore(mountains).values()) {
      assert.ok(0 <= peak.start && peak.start < peak.beat && peak.beat < peak.end && peak.end <= TOTAL_BEATS);
      assert.equal(mountainGain(peak, peak.start), 0);
      assert.equal(mountainGain(peak, peak.beat), 1);
      assert.equal(mountainGain(peak, peak.end), 0);
      for (const patch of [undefined, { attack: 1, release: 2 }, { attack: 0.001, release: 0.01 }]) {
        let last = 0, crests = 0;
        for (const [beat, gain] of mountainCurve(peak, patch)) {
          const x = (beat * MOUNTAIN_WIDTH) / TOTAL_BEATS;
          const height = mountainProfile(peak.seed, (x - peak.x) / (0.6 * peak.width));
          assert.ok(Math.abs(height + slopeDrop(peak, beat) - 1) < 1e-10);
          assert.ok(beat <= peak.beat ? gain > last : gain < last);
          if (gain === 1) {
            assert.equal(beat, peak.beat);
            crests++;
          }
          last = gain;
        }
        assert.equal(last, 0);
        assert.equal(crests, 1);
      }
    }
  }
});

test('Расширение удлиняет оба склона до границ картины, сохраняя время пика, высоту и ноту', () => {
  for (const { id } of mountainsFor()) {
    const [short, normal, long] = [0.05, 1.4, 8].map((duration) =>
      mountainScore({ [id]: { duration, midi: 46 } }).get(id));
    for (const [narrow, wide] of [[short, normal], [normal, long]]) {
      assert.ok(wide.width > narrow.width && wide.end - wide.start > narrow.end - narrow.start);
      assert.ok(narrow.start === 0 ? wide.start === 0 : wide.start < narrow.start);
      assert.ok(narrow.end === TOTAL_BEATS ? wide.end === TOTAL_BEATS : wide.end > narrow.end);
      assert.equal(wide.beat, narrow.beat);
      assert.equal(wide.y, narrow.y);
      assert.equal(wide.midi, 46);
    }
  }
});

test('Горная партия сохраняет каждую ноту и пик, в долинах и при повторе нет пауз', () => {
  for (const file of ['current', 'original']) {
    const grove = loadPreset(file);
    const peaks = mountainScore(grove.mountains, { loop: true });
    const ordered = [...peaks.values()];
    const drawing = mountainsFor(grove.mountains).sort((a, b) => a.x - b.x);
    assert.equal(ordered.length, 13);
    for (const [i, peak] of ordered.entries()) {
      const marker = drawing[i];
      assert.equal(peak.midi, grove.mountains[marker.id].midi);
      assert.equal(peak.level, grove.mountains[marker.id].level);
      assert.equal(peak.beat, marker.progress * TOTAL_BEATS);
      const crest = ridgeAt(peaks, peak.beat);
      assert.ok(Math.abs(crest.y - marker.y) < 1e-9);
      assert.equal(crest.gain, peak.level * peak.velocity);
      const previous = ordered.at(i - 1);
      const overlap = previous.end - peak.start - (i ? 0 : TOTAL_BEATS);
      assert.ok(overlap > 0 && Math.abs(overlap - peak.fadeIn) < 1e-9);
      assert.equal(previous.fadeOut, peak.fadeIn);
    }
    for (let i = 0; i <= TOTAL_BEATS * 100; i++) {
      const beat = TOTAL_BEATS + i / 100;
      const point = ridgeAt(peaks, beat, grove.sound.voices.bass);
      assert.ok(point?.gain > 0.05 && point.gain <= 1, 'Провал на доле ' + beat);
      assert.ok(Math.abs(point.progress - (beat % TOTAL_BEATS) / TOTAL_BEATS) < 1e-10);
    }
  }
});

test('При смене ведущей ноты маркер плавно переходит с одного склона на другой', () => {
  const peaks = mountainScore();
  const ordered = [...peaks.values()];
  for (const [i, right] of ordered.entries()) {
    if (!i) continue;
    const left = ordered[i - 1];
    let previous = ridgeAt(peaks, right.start);
    for (let j = 1; j <= 500; j++) {
      const at = right.start + (left.end - right.start) * j / 500;
      const point = ridgeAt(peaks, at);
      assert.ok(Math.abs(point.y - previous.y) < 2);
      assert.ok(Math.abs(point.gain - previous.gain) < 0.01);
      previous = point;
    }
  }
});

test('Тишина сохраняется в разрыве между подножиями и при нулевом уровне вершины', () => {
  const peaks = mountainScore({ west: { level: 0 } });
  assert.equal(ridgeAt(peaks, peaks.get('west').beat), null);
  const separated = Object.fromEntries(mountainsFor().map(({ id }, i) =>
    [id, { x: i < 6 ? 50 + 30 * i : 900 + 30 * (i - 6), y: 110, duration: 0.05 }]));
  assert.equal(ridgeAt(mountainScore(separated), TOTAL_BEATS / 2), null);
});

test('Изменённый вручную силуэт и его звучание восстанавливаются из файла рощи', () => {
  const garden = readGarden();
  const west = { x: 54, y: 68, duration: 3.5, level: 0.5, midi: bassPitch(54, 68) };
  const mountains = { ...garden.mountains, west };
  const loaded = parseGrove(serializeGrove({ ...garden, mountains }));
  assert.deepEqual(loaded.mountains.west, west);
  assert.deepEqual(mountainScore(loaded.mountains), mountainScore(mountains));
});

test('При подъёме ручная нота не опускается, при спуске не поднимается, регистр баса сохранён', () => {
  for (const { id, x, y } of mountainsFor()) {
    for (const midi of [24, 29, 36, 38, 41, 53, 59]) {
      const settings = { ...DEFAULT_MOUNTAINS, [id]: { midi, level: 0.48, duration: 2 } };
      for (const nextY of [36, 71, 123, 174]) {
        const moved = moveSummit(settings, id, { y: nextY })[id];
        assert.ok((y - nextY) * (moved.midi - midi) >= 0);
        assert.ok(moved.midi >= 24 && moved.midi <= 59);
        assert.equal(moved.x, x);
        assert.equal(moved.level, 0.48);
        assert.equal(moved.duration, 2);
      }
    }
  }
  assert.equal(moveSummit(DEFAULT_MOUNTAINS, 'west', { y: 88 }).west.midi, 45);
});

test('Шкала времени остаётся выше поднятой вершины, соседние горы не прячут метки', () => {
  for (const [w, h] of [[258, 280], [768, 300], [940, 330], [1316, 420]]) {
    const { sy, offsetY } = mountainProjection(w, h);
    const top = offsetY + MOUNTAIN_BOUNDS.minY * sy;
    assert.ok(0.6 * h + 1.1 * (top - 0.6 * h) > 35);
  }
  for (const { id } of mountainsFor()) {
    for (const y of [36, 174]) {
      const moved = moveSummit(DEFAULT_MOUNTAINS, id, { y });
      const peaks = mountainsFor({ ...moved, [id]: { ...moved[id], duration: 8 } });
      for (const [index, peak] of peaks.entries()) {
        for (const front of peaks.slice(index + 1)) {
          const h = mountainProfile(front.seed, (peak.x - front.x) / (0.6 * front.width));
          assert.ok(front.y + front.height * (1 - h) >= peak.y);
        }
      }
    }
  }
});

test('Светлая точка проходит через вершину и исчезает при отключении слоя или паузе', () => {
  const engine = new LandscapeAudio();
  const peak = engine.peaks.get('white');
  let frame;
  engine.update({ onFrame: (value) => { frame = value; } });
  engine.playing = true;
  engine.ctx = { currentTime: 0 };
  engine.anchorBeat = peak.beat;
  engine.sendFrame();
  assert.ok(Math.abs(frame.ridge.y - peak.y) < 1e-9);
  const top = frame.ridge.gain;
  for (const offset of [-1, 1]) {
    engine.anchorBeat = peak.beat + offset;
    engine.sendFrame();
    assert.ok(frame.ridge.y > peak.y && frame.ridge.gain < top);
  }
  engine.update({ sound: { layers: { mountains: 0 } } });
  engine.sendFrame();
  assert.equal(frame.ridge, null);
  engine.update({ sound: {} });
  engine.pause();
  assert.equal(frame.ridge, null);
});
