import { mountainsFor, elevation, MOUNTAIN_WIDTH, slopeScale } from './mountains.js';
import { mountainProfile } from './mountain-profile.js';
import { TOTAL_BEATS } from './score.js';
import { DEFAULT_SOUND } from './sound-settings.js';

const unitsPerBeat = MOUNTAIN_WIDTH / TOTAL_BEATS;
const edgeFade = 0.7;

export function slopeDrop(peak, beat) {
  return 1 - mountainProfile(peak.seed, (beat - peak.beat) / peak.radius);
}

function retimePeak(peak, previous, next, settings) {
  const { beat, radius } = peak;
  const reach = (gap) => Math.min(radius * 0.25, gap * 0.57) * slopeScale(settings.duration);
  const originalStart = beat - reach(beat - (previous?.beat ?? 0));
  const originalEnd = beat + reach((next?.beat ?? TOTAL_BEATS) - beat);
  const length = originalEnd - originalStart;
  const start = settings.timing.beat ?? originalStart;
  const duration = Math.min(settings.timing.duration ?? length, TOTAL_BEATS - start);
  const timeScale = duration / length;
  return {
    ...peak, originalStart, timeScale, start, end: start + duration,
    beat: start + (beat - originalStart) * timeScale, radius: radius * timeScale,
  };
}

function joinFaces(left, right) {
  const low = Math.max(left.beat, right.start);
  const high = Math.min(right.beat, left.end);
  if (low >= high) return;
  const share = left.radius / (left.radius + right.radius);
  const middle = low + (high - low) * (0.25 + 0.5 * share);
  const half = Math.min(1.6, (high - low) * 0.22);
  left.end = middle + half;
  right.start = middle - half;
  left.fadeOut = right.fadeIn = 2 * half;
  left.sameOut = right.sameIn = left.midi === right.midi;
}

export function mountainScore(settings, { loop = false } = {}) {
  const peaks = mountainsFor(settings).sort((a, b) => a.x - b.x).map((summit) => {
    const { progress, width, y } = summit;
    const beat = progress * TOTAL_BEATS;
    const radius = (width * 0.6) / unitsPerBeat;
    return {
      ...summit, beat, radius,
      start: Math.max(0, beat - radius), end: Math.min(TOTAL_BEATS, beat + radius),
      fadeIn: 0, fadeOut: 0, pan: (progress - 0.5) * 0.24,
      velocity: 0.49 + 0.48 * elevation(y),
      brightness: 0.35 + 0.65 * elevation(y),
    };
  });
  for (let i = 1; i < peaks.length; i++) joinFaces(peaks[i - 1], peaks[i]);
  const first = peaks[0], last = peaks.at(-1);
  if (first.start === 0) first.fadeIn = edgeFade;
  if (last.end === TOTAL_BEATS) {
    last.fadeOut = edgeFade;
    if (loop && first.start === 0 && !settings?.[first.id]?.timing && !settings?.[last.id]?.timing &&
        last.beat + last.radius >= TOTAL_BEATS + edgeFade) {
      last.end += edgeFade;
      last.sameOut = first.sameIn = last.midi === first.midi;
    }
  }
  const score = peaks.map((original, i) => {
    const note = settings?.[original.id];
    const peak = note?.timing ? retimePeak(original, peaks[i - 1], peaks[i + 1], note) : original;
    peak.westDrop = slopeDrop(peak, peak.start);
    peak.eastDrop = slopeDrop(peak, peak.end);
    return peak;
  });
  return new Map(score.sort((a, b) => a.start - b.start).map((peak) => [peak.id, peak]));
}

function crossfade(distance, width, unison) {
  if (distance >= width) return 1;
  const t = distance / width;
  const mix = t * t * (3 - 2 * t);
  return unison ? mix : Math.sin(Math.PI / 2 * mix);
}

export function mountainGain(peak, beat, patch = DEFAULT_SOUND.voices.bass) {
  if (beat <= peak.start || beat >= peak.end) return 0;
  const rising = beat < peak.beat;
  const drop = slopeDrop(peak, beat);
  const relative = drop / (rising ? peak.westDrop : peak.eastDrop);
  const key = rising ? 'attack' : 'release';
  const shape = (patch[key] / DEFAULT_SOUND.voices.bass[key]) ** 0.18;
  const exponent = rising ? shape : 1 / shape;
  if (peak.timeScale) return Math.max(0, 1 - relative) ** (1.55 * exponent);

  const height = (1 - drop) * (1 - 0.35 * relative);
  const mix = rising
    ? crossfade(beat - peak.start, peak.fadeIn, peak.sameIn)
    : crossfade(peak.end - beat, peak.fadeOut, peak.sameOut);
  return mix * height ** exponent;
}

export function* mountainCurve(peak, patch, from = peak.start, steps = 32) {
  let left = from;
  const points = peak.timeScale ? [peak.beat, peak.end] :
    [peak.start + peak.fadeIn, peak.beat, peak.end - peak.fadeOut, peak.end];
  for (const right of points) {
    if (right <= left) continue;
    for (let i = 1; i < steps; i++) {
      const beat = left + ((right - left) * i) / steps;
      yield [beat, mountainGain(peak, beat, patch)];
    }
    yield [right, mountainGain(peak, right, patch)];
    left = right;
  }
}

export function ridgeAt(peaks, beat, patch) {
  const position = beat % TOTAL_BEATS;
  let power = 0, height = 0, location = 0, gain = 0, previousMidi;
  for (const peak of peaks.values()) {
    const tail = beat >= TOTAL_BEATS && position + TOTAL_BEATS < peak.end;
    const at = tail ? position + TOTAL_BEATS : position;
    if (at <= peak.start || at >= peak.end || peak.level === 0) continue;
    const amplitude = mountainGain(peak, at, patch) * peak.velocity * peak.level;
    const weight = amplitude ** 2;
    gain = previousMidi === peak.midi ? gain + amplitude : Math.hypot(gain, amplitude);
    previousMidi = peak.midi;
    const original = peak.timeScale ? peak.originalStart + (at - peak.start) / peak.timeScale : position;
    power += weight;
    const face = tail ? peaks.values().next().value : peak;
    height += weight * (face.y + face.height * slopeDrop(face, position));
    location += weight * original;
  }
  return power ? { gain, y: height / power, progress: location / power / TOTAL_BEATS } : null;
}
