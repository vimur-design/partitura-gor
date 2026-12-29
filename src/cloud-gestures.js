import { cloudY } from './cloud-score.js';
import { NOTE_LIMITS, TOTAL_BEATS } from './score.js';
import { CLOUD_KEYS, pitchClass } from './pitch-name.js';

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const nearestHalf = (beat) => clamp(Math.round(beat * 2) / 2, 0, TOTAL_BEATS - 0.5);
const quantize = (n) => Math.round(n * 20) / 20;

export function pitchAt(y) {
  if (y < 0.08) return Math.round(96 + (0.08 - y) * 600);
  if (y > 0.92) return 24 - Math.round((y - 0.92) * 450);
  return Math.round(96 - (y - 0.08) * 72 / 0.84);
}

export function placeCloud(x, y, voice, octave) {
  const beat = nearestHalf(x * TOTAL_BEATS);
  const midi = clamp(pitchAt(y), NOTE_LIMITS.low, NOTE_LIMITS.high);
  return { voice, midi: midi - 12 * octave, beat, duration: 1 };
}

export function cloudTarget(point, change) {
  let { beat, midi, duration } = point;
  if (change.beat !== undefined) {
    beat = point.members.some((event) => event.source === 'score')
      ? nearestHalf(change.beat)
      : clamp(quantize(change.beat), 0, TOTAL_BEATS - NOTE_LIMITS.shortest);
  }
  if (change.midi !== undefined) {
    const offsets = point.members.map((event) => event.midi - event.baseMidi);
    midi = clamp(change.midi, Math.max(0, -12 + Math.max(...offsets)), Math.min(127, 144 + Math.min(...offsets)));
  }
  if (change.duration !== undefined) {
    duration = clamp(quantize(change.duration), NOTE_LIMITS.shortest, 16);
  }
  return { ...point, midi, beat, duration, storm: CLOUD_KEYS[pitchClass(midi)].storm,
    x: beat / TOTAL_BEATS, y: cloudY(midi) };
}

export function dragCloud(point, dx, dy, width, height, resize) {
  const delta = TOTAL_BEATS * dx / width;
  if (resize) {
    const direction = point.x > 0.8 ? -1 : 1;
    return cloudTarget(point, { duration: point.duration + delta * direction });
  }
  const change = {};
  if (Math.abs(dx) >= 3) change.beat = point.beat + delta;
  if (Math.abs(dy) >= 3) change.midi = pitchAt(point.y + dy / height);
  return cloudTarget(point, change);
}

export function changeCloud(edits, point, target) {
  const next = { ...edits };
  let changed = false;
  for (const event of point.members) {
    const { id } = event;
    if (!target) {
      if (id.startsWith('a:')) delete next[id];
      else next[id] = null;
      changed = true;
      continue;
    }
    const patch = {};
    if (target.beat !== point.beat) patch.beat = target.beat;
    if (target.midi !== point.midi) patch.midi = event.baseMidi + target.midi - point.midi;
    if (target.duration !== point.duration) patch.duration = target.duration;
    if (Object.keys(patch).length) {
      next[id] = { ...next[id], ...patch };
      changed = true;
    }
  }
  return changed ? next : edits;
}
