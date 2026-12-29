import { TOTAL_BEATS } from './score.js';
import { branchId, orchestraAt } from './cloud-parts.js';
import { planCrossings } from './branch-sound.js';
import { CLOUD_KEYS, pitchClass } from './pitch-name.js';

export function cloudY(midi) {
  if (midi < 24) return Math.min(1, 0.92 + (24 - midi) / 450);
  if (midi > 96) return Math.max(0, 0.08 - (midi - 96) / 600);
  return 0.08 + ((96 - midi) * 0.84) / 72;
}

export function cloudKey(beat, midi) {
  return Math.round(beat * 1e8) + '/' + midi;
}

export function cloudScore({ trees, score, sound, levels, spans, lap = 0, cloudEdits }) {
  const events = [];
  const { layers, routes, voices } = sound;
  if (!layers.master) return events;
  function add(id, source, beat, voice, note, strength) {
    const velocity = strength * levels[voice] * layers.master;
    if (!(velocity > 0)) return;
    const midi = note.midi + voices[voice].octave * 12;
    events.push({
      id, source, beat, midi, voice, velocity, duration: note.duration, baseMidi: note.midi,
      resized: cloudEdits?.[id]?.duration !== undefined,
      key: cloudKey(beat, midi), storm: CLOUD_KEYS[pitchClass(midi)].storm,
    });
  }

  for (let step = 0; step < TOTAL_BEATS * 2; step++) {
    for (const note of orchestraAt(lap * TOTAL_BEATS * 2 + step, trees, score, cloudEdits)) {
      const { voice, velocity } = note;
      const layer = voice === 'bass' ? layers.bass : layers.orchestra;
      add(note.cloudId, 'score', step / 2, voice, note, velocity * routes[voice].score * layer);
    }
  }
  for (const hit of planCrossings(trees, spans, score, cloudEdits)) {
    const { voice, music } = hit.tree;
    const gain = Math.max(hit.melody ? layers.tone : 0, hit.resonate ? layers.wood : 0);
    add(branchId(hit), 'tree', hit.beat, voice, { midi: hit.branch.midi, duration: hit.duration },
      hit.velocity * (music?.level ?? 1) * routes[voice].arpeggio * layers.arpeggio * gain);
  }
  return events.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
}

export function cloudPositions(events) {
  const points = new Map();
  for (const event of events) {
    const existing = points.get(event.key);
    if (existing) {
      existing.members.push(event);
      existing.resized ||= event.resized;
      existing.duration = Math.max(existing.duration, event.duration);
      existing.velocity = Math.max(existing.velocity, event.velocity);
    } else {
      points.set(event.key, { ...event, members: [event], x: event.beat / TOTAL_BEATS, y: cloudY(event.midi) });
    }
  }
  return [...points.values()];
}
