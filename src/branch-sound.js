import { getTreePhrase, treeSvgHeight } from './tree-phrase.js';
import { branchExpression, TOTAL_BEATS } from './score.js';
import { branchId, editBranch } from './cloud-parts.js';

const TAU = 2 * Math.PI;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const mallet = Float64Array.from({ length: 512 }, (_, i) => Math.sin((i / 511) * 3.14));
const realMix = Math.sin(((1 - 0.55) * Math.PI) / 2);
const filterMix = Math.cos(((1 - 0.55) * Math.PI) / 2);
const buffers = new WeakMap();

export function renderBranchInto(samples, sampleRate, branch) {
  const decay = Math.max(0.001, branch.decay);
  const omega = (TAU * branch.frequency) / sampleRate;
  const cosine = Math.cos(omega),
    sine = Math.sin(omega);
  const bandwidth = ((Math.E / decay) * TAU) / sampleRate;
  const b = 2 * cosine * Math.exp(-bandwidth / 2);
  const c = -Math.exp(-bandwidth);
  const a = 1 - (b + c);
  const radius = Math.exp(-1 / (sampleRate * decay * 0.08));
  const lowRadius = Math.exp(0.81 * 0.125) * 0.882497;
  const lowA1 = -2 * lowRadius * Math.cos((TAU * 12000) / sampleRate);
  const lowA2 = lowRadius * lowRadius;
  const highOmega = (TAU * 60) / sampleRate;
  const highCos = Math.cos(highOmega),
    highAlpha = Math.sin(highOmega) / 30;
  const highB = ((1 + highCos) * 0.5) / (1 + highAlpha);
  const highA1 = (-2 * highCos) / (1 + highAlpha);
  const highA2 = (1 - highAlpha) / (1 + highAlpha);
  let lp1 = 0,
    lp2 = 0,
    hp1 = 0,
    hp2 = 0;
  let y1 = 0,
    y2 = 0,
    re = 0,
    im = 0;
  const malletLength = sampleRate / 2500;
  for (let i = 0; i < samples.length; i++) {
    let excitation = 0;
    if (i < malletLength) {
      const index = (i * 511) / malletLength;
      const base = Math.floor(index);
      const pulse = mallet[base] + (index - base) * (mallet[Math.min(511, base + 1)] - mallet[base]);
      const lp = 15 * pulse * (1 + lowA1 + lowA2) - lp1 * lowA1 - lp2 * lowA2;
      excitation = highB * (lp - 2 * lp1 + lp2) - highA1 * hp1 - highA2 * hp2;
      lp2 = lp1;
      lp1 = lp;
      hp2 = hp1;
      hp1 = excitation;
    }
    const resonant = a * excitation + b * y1 + c * y2;
    const real = 0.1 * excitation + radius * (cosine * re - sine * im);
    const imaginary = radius * (sine * re + cosine * im);
    y2 = y1;
    y1 = clamp(resonant, -1, 1);
    re = clamp(real, -1, 1);
    im = clamp(imaginary, -1, 1);
    samples[i] = resonant * filterMix + real * realMix;
  }
  const fade = Math.min(samples.length, Math.ceil(0.035 * sampleRate));
  for (let i = 0; i < fade; i++) samples[samples.length - 1 - i] *= i / fade;
}

function branchBuffer(ctx, branch, maxSeconds) {
  let cache = buffers.get(ctx);
  if (!cache) {
    cache = new Map();
    buffers.set(ctx, cache);
  }
  const key = `${branch.frequency}/${branch.decay}/${maxSeconds}`;
  let buffer = cache.get(key);
  if (buffer) cache.delete(key);
  else {
    const duration = clamp(branch.decay * 1.05, 0.045, maxSeconds);
    buffer = ctx.createBuffer(1, Math.ceil(duration * ctx.sampleRate), ctx.sampleRate);
    renderBranchInto(buffer.getChannelData(0), ctx.sampleRate, branch);
  }
  cache.set(key, buffer);
  if (cache.size > 20) cache.delete(cache.keys().next().value);
  return buffer;
}

const plans = new WeakMap();

export function planCrossings(trees, treeSpans, score, cloudEdits) {
  const cached = plans.get(trees);
  if (cached && cached.spans === treeSpans && cached.score === score && cached.cloudEdits === cloudEdits)
    return cached.events;
  const events = [];
  for (const tree of trees) {
    if (tree.muted || tree.music?.level === 0 || !tree.id) continue;
    const phrase = getTreePhrase(tree, score);
    const measured = treeSpans?.get(tree.id);
    const span = Number.isFinite(measured) && measured > 0 ? measured : (treeSvgHeight(tree.y) * 0.85) / 1200;
    const first = phrase.steps[0].position,
      last = phrase.steps.at(-1).position;
    const xAt = (p) => tree.x + (p - 0.5) * span;
    const endOfLap = 1 - 1e-8;
    let left = clamp(xAt(first), 0, endOfLap),
      right = clamp(xAt(last), 0, endOfLap);
    const footWidth = Math.min(0.04 * span, xAt(last) - xAt(first), endOfLap);
    if (xAt(first) < 0) right = Math.max(right, footWidth);
    if (xAt(last) > endOfLap) left = Math.min(left, endOfLap - footWidth);
    const beatsPerNote = ((right - left) * TOTAL_BEATS) / (phrase.steps.length - 1);
    for (const [stepIndex, step] of phrase.steps.entries()) {
      const dynamics = step.branch.dynamics;
      if (step.rest || dynamics?.level === 0) continue;
      const beat = (left + ((step.position - first) / (last - first)) * (right - left)) * TOTAL_BEATS;
      const { level, gate } = branchExpression(beat);
      const accent = stepIndex === 0 ? 1 : 0.87;
      events.push({
        tree,
        branch: step.branch,
        stepIndex,
        beat,
        velocity: accent * level * (dynamics?.level ?? 1),
        duration: dynamics?.duration ?? clamp(beatsPerNote * gate, 0.14, 1.25),
        melody: true,
      });
    }
  }
  events.sort((a, b) => a.beat - b.beat);
  balanceHits(events.filter((hit) => !hit.tree.music?.branchesOnly));
  balanceHits(events.filter((hit) => hit.tree.music?.branchesOnly));
  const result = cloudEdits ? events.flatMap((hit) => {
    const change = cloudEdits[branchId(hit)];
    return change === null ? [] : change ? editBranch(hit, change) : hit;
  }).sort((a, b) => a.beat - b.beat) : events;
  plans.set(trees, { spans: treeSpans, score, events: result, cloudEdits });
  return result;
}

function balanceHits(events) {
  let nearStart = 0,
    nearEnd = 0,
    previousCell = -1;
  const played = new Set();
  const lastResonance = new Map();
  for (const hit of events) {
    while (events[nearStart].beat < hit.beat - 0.18) nearStart++;
    while (nearEnd < events.length && events[nearEnd].beat <= hit.beat + 0.18) nearEnd++;
    const neighbors = nearEnd - nearStart;
    const crowded = neighbors > 12;
    hit.velocity /= Math.sqrt(Math.max(1, Math.min(12, neighbors) / 2));
    const cell = Math.floor(hit.beat * 20);
    if (cell !== previousCell) {
      played.clear();
      previousCell = cell;
    }
    const settings = hit.branch.dynamics;
    const key = `${hit.tree.voice}/${hit.branch.midi}/${settings?.duration ?? ''}/${settings?.level ?? 1}`;
    hit.melody = !played.has(key);
    played.add(key);
    hit.resonate = !crowded || hit.beat - (lastResonance.get(hit.tree.voice) ?? -Infinity) >= 0.23;
    if (hit.resonate) lastResonance.set(hit.tree.voice, hit.beat);
    hit.maxResonanceSeconds = crowded ? 0.6 : 6;
  }
}

export function branchCrossings(trees, from, to, treeSpans, score, cloudEdits) {
  const hits = [];
  if (to <= from) return hits;
  const events = planCrossings(trees, treeSpans, score, cloudEdits);
  for (let lap = Math.floor(from / TOTAL_BEATS); lap < Math.ceil(to / TOTAL_BEATS); lap++) {
    const start = lap * TOTAL_BEATS;
    for (const event of events) {
      const beat = start + event.beat;
      if (beat >= to) break;
      if (beat >= from) hits.push({ ...event, beat, lap });
    }
  }
  return hits;
}

export function playBranch(ctx, output, tree, branch, when, velocity, onEnded, maxSeconds = 6, gateSeconds) {
  const source = ctx.createBufferSource();
  source.buffer = branchBuffer(ctx, branch, maxSeconds);
  const pan = ctx.createStereoPanner();
  pan.pan.value = clamp(0.62 * (tree.x * 2 - 1) + 0.38 * branch.pan, -1, 1);
  const gain = ctx.createGain();
  gain.gain.value = velocity * (0.045 + 0.26 * Math.sqrt(Math.min(1, branch.bodyGain)));
  if (gateSeconds !== undefined && gateSeconds < source.buffer.duration) {
    const fadeSeconds = Math.min(0.012, gateSeconds / 4);
    gain.gain.setValueAtTime(gain.gain.value, when + gateSeconds - fadeSeconds);
    gain.gain.linearRampToValueAtTime(0, when + gateSeconds);
  }
  source.connect(gain).connect(pan).connect(output);
  const note = {
    time: when,
    end: when + Math.min(source.buffer.duration, gateSeconds ?? Infinity),
    tree,
    branch,
    stop(now) {
      if (now <= when) {
        source.stop(now);
      } else {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.008);
        source.stop(now + 0.045);
      }
    },
  };
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    pan.disconnect();
    onEnded?.(note);
  };
  source.start(when);
  if (gateSeconds !== undefined && gateSeconds < source.buffer.duration) source.stop(when + gateSeconds);
  return note;
}
