import { notesAt, TOTAL_BEATS } from './score.js';

export const branchId = (hit) => 't:' + hit.tree.id + ':' + hit.stepIndex;

const destinations = new WeakMap();
function arrivals(edits, step) {
  if (!edits) return [];
  let index = destinations.get(edits);
  if (!index) {
    index = new Map();
    for (const [id, edit] of Object.entries(edits)) {
      if (edit?.beat === undefined || !(id.startsWith('s:') || id.startsWith('a:'))) continue;
      const target = edit.beat * 2;
      const origin = id.startsWith('s:') ? Number(id.split(':')[1]) : null;
      if (origin === target) continue;
      if (!index.has(target)) index.set(target, []);
      index.get(target).push({ id, edit, origin });
    }
    destinations.set(edits, index);
  }
  return index.get(step) ?? [];
}

function sourceNotes(step, trees, score) {
  const counts = {};
  return notesAt(step, trees, score).map((note) => {
    const ordinal = counts[note.voice] ?? 0;
    counts[note.voice] = ordinal + 1;
    return { ...note, cloudId: ['s', step % (TOTAL_BEATS * 2), note.voice, ordinal].join(':') };
  });
}

export function orchestraAt(absoluteStep, trees, score, edits) {
  const step = absoluteStep % (TOTAL_BEATS * 2);
  const events = [];
  for (const note of sourceNotes(absoluteStep, trees, score)) {
    const change = edits?.[note.cloudId];
    if (change === null || (change?.beat !== undefined && change.beat * 2 !== step)) continue;
    events.push(change ? { ...note, ...change } : note);
  }
  for (const { id, edit, origin } of arrivals(edits, step)) {
    if (origin === null) {
      events.push({ ...edit, cloudId: id, velocity: 0.65, brightness: 0.76, pan: 0, explicit: true });
    } else {
      const original = sourceNotes(absoluteStep - step + origin, trees, score).find((n) => n.cloudId === id);
      if (original) events.push({ ...original, ...edit });
    }
  }
  return events;
}

export function editBranch(hit, edit) {
  const branch = { ...hit.branch };
  if (edit.midi !== undefined) {
    branch.midi = edit.midi;
    branch.frequency = 440 * 2 ** ((edit.midi - 69) / 12);
  }
  if (edit.duration !== undefined) branch.dynamics = { ...branch.dynamics, duration: edit.duration };
  return { ...hit, beat: edit.beat ?? hit.beat, duration: edit.duration ?? hit.duration, branch };
}
