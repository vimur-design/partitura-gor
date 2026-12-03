import { getTreeBranches } from './branches.js';
import { CHORDS, chordAtProgress } from './score.js';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const lowMidi = { bass: 40, strings: 52, flute: 64, harp: 57 };
const cache = new WeakMap();

export function treeSvgHeight(y, sceneHeight = 395) {
  return (51 + 46 * clamp(y, 0, 1)) * clamp(sceneHeight / 395, 0.79, 1.15);
}

function tuned(branch, midi) {
  return { ...branch, midi, frequency: hz(midi) };
}

export function getTreePhrase(tree, score) {
  const music = tree.music ?? {};
  const chord = Object.hasOwn(CHORDS, music.chord) ? CHORDS[music.chord] : chordAtProgress(tree.x, score);
  const cached = cache.get(tree);
  if (cached?.chord === chord) return cached;
  const crown = getTreeBranches(tree);
  const floor = lowMidi[tree.voice] + (tree.y < 0.33 ? 5 : 0) + 12 * (music.octave ?? 0);
  const root = floor + ((chord.pitchClasses[0] - (floor % 12) + 12) % 12);
  const pitches = Array.from(
    { length: 7 },
    (_, degree) =>
      root +
      ((chord.pitchClasses[degree % 3] - chord.pitchClasses[0] + 12) % 12) +
      12 * Math.floor(degree / 3),
  );
  const bounds = crown.branches.map((branch) => {
    let left = 100,
      right = 0;
    for (const [x] of branch.points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    return { left, right, tip: branch.points.at(-1)[0] };
  });
  const left = Math.min(...bounds.map((b) => b.left));
  const right = Math.max(...bounds.map((b) => b.right));
  const middle = (left + right) / 2;
  const radius = Math.max(5.5, (right - left) / 2);
  const start = clamp(middle - radius, 0, 100),
    end = clamp(middle + radius, 0, 100);
  const branches = crown.branches.map((branch) => {
    const target = root + clamp(branch.midi - 56, 0, 25);
    const midi = pitches.reduce((best, n) => (Math.abs(n - target) < Math.abs(best - target) ? n : best));
    return { ...tuned(branch, midi), decay: branch.decay * (music.decay ?? 1) };
  });
  const count = Math.min(6, Math.max(3, 3 + Math.floor((end - start) / 23)), Math.max(3, branches.length));
  const used = new Set();
  const steps = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = start + (0.045 + 0.91 * t) * (end - start);
    let chosen = 0,
      best = Infinity;
    bounds.forEach(({ left, right, tip }, index) => {
      const miss = Math.max(0, left - x, x - right);
      const cost =
        (used.has(index) && used.size < branches.length ? 1000 : 0) + 4 * miss + 0.3 * Math.abs(tip - x);
      if (cost < best) {
        best = cost;
        chosen = index;
      }
    });
    const defaultDegree = [0, 1, 2, 3, 2, 1][i];
    const selected = music.steps?.[i];
    const rest = selected === 'rest';
    const midi = pitches[Number.isInteger(selected) ? selected : defaultDegree];
    const branch = tuned(branches[chosen], midi);
    if (!used.has(chosen)) branches[chosen] = branch;
    used.add(chosen);
    steps.push({
      branchId: branch.id,
      midi,
      defaultMidi: pitches[defaultDegree],
      position: x / 100,
      branch: music.stepDynamics?.[i] ? { ...branch, dynamics: music.stepDynamics[i] } : branch,
      rest,
    });
  }
  for (const [index, branch] of branches.entries()) {
    const note = music.limbs?.[index];
    branches[index] = {
      ...tuned(branch, Number.isInteger(note) ? pitches[note] : branch.midi),
      defaultMidi: branch.midi,
      rest: note === 'rest',
      ...(music.limbDynamics?.[index] && { dynamics: music.limbDynamics[index] }),
    };
  }
  const result = { chord, branches, steps, pitches, root: crown.root };
  cache.set(tree, result);
  return result;
}
