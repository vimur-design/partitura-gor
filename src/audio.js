import {
  DEFAULT_PREVIEW,
  DEFAULT_SOUND,
  normalizeSound,
  SOUND_LAYERS,
  VOICE_ROUTES,
} from './sound-settings.js';
import { branchCrossings, planCrossings, playBranch } from './branch-sound.js';
import { branchId, orchestraAt } from './cloud-parts.js';
import { getTreePhrase } from './tree-phrase.js';
import { pitchClass } from './pitch-name.js';
import { DEFAULT_MOUNTAINS, MOUNTAINS, normalizeMountains } from './mountains.js';
import { mountainScore, mountainCurve, mountainGain, ridgeAt } from './mountain-sound.js';
import {
  chordAtProgress,
  DEFAULT_BPM,
  positionAt,
  SECTIONS,
  TOTAL_BARS,
  TOTAL_BEATS,
  VOICES,
} from './score.js';

const TIMBRES = {
  bass: {
    level: 0.32,
    layers: [
      ['triangle', 1, 0, 0.67],
      ['sine', 2, 0, 0.33],
    ],
  },
  strings: {
    level: 0.18,
    layers: [
      ['sawtooth', 1, -5, 0.46],
      ['sawtooth', 1, 5, 0.39],
      ['triangle', 2, 0, 0.15],
    ],
  },
  flute: {
    level: 0.29,
    layers: [
      ['sine', 1, 0, 0.85],
      ['triangle', 2, 0, 0.15],
    ],
  },
  harp: {
    level: 0.39,
    layers: [
      ['triangle', 1, 0, 0.74],
      ['sine', 2.002, 0, 0.26],
    ],
  },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const levelOf = (levels, id) => (Number.isFinite(levels?.[id]) ? clamp(levels[id], 0, 1) : 0.8);
const bpmOf = (bpm) => (Number.isFinite(bpm) ? clamp(bpm, 36, 200) : DEFAULT_BPM);
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function* mountainCrossings(peaks, from, to, finalPeaks) {
  for (let lap = Math.max(0, Math.floor(from / TOTAL_BEATS) - 1); lap < Math.ceil(to / TOTAL_BEATS); lap++) {
    const start = lap * TOTAL_BEATS;
    const score = finalPeaks && start + TOTAL_BEATS >= to ? finalPeaks : peaks;
    for (const peak of score.values()) {
      if (start + peak.start >= to) break;
      if (start + peak.end > from) {
        const first = Math.max(peak.start, from - start);
        yield { peak, first, beat: start + first, lap };
      }
    }
  }
}

function mountainNote(peak, first, phaseOrigin) {
  const { midi, pan, velocity, brightness } = peak;
  return { voice: 'bass', midi, duration: peak.end - first, velocity, brightness, pan, peak, first, phaseOrigin };
}

function audibleMountain(sound, levels, settings) {
  return (
    settings?.level > 0 &&
    sound.layers.mountains > 0 &&
    sound.layers.master > 0 &&
    levelOf(levels, 'bass') > 0
  );
}

function audibleVoice(sound, levels, voice, route) {
  const layer = route === 'preview' ? 'preview' : voice === 'bass' ? 'bass' : 'orchestra';
  return sound.layers.master > 0 && sound.layers[layer] > 0 &&
    sound.routes[voice][route] > 0 && levelOf(levels, voice) > 0;
}

function sameCrown(current, previous) {
  return (
    current &&
    current.seed === previous.seed &&
    current.shape === previous.shape &&
    current.density === previous.density &&
    current.height === previous.height &&
    current.width === previous.width &&
    current.voice === previous.voice &&
    current.x === previous.x &&
    current.y === previous.y &&
    current.crown === previous.crown &&
    current.growthX === previous.growthX &&
    current.music === previous.music
  );
}

function smooth(param, value, time, speed = 0.022) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(time);
  else {
    const current = param.value;
    param.cancelScheduledValues(time);
    param.setValueAtTime(current, time);
  }
  param.setTargetAtTime(value, time, speed);
}

function makeMixer(ctx, levels, sound, mountains) {
  const layerGains = Object.fromEntries(SOUND_LAYERS.map(({ id }) => [id, []]));
  function layer(id, output) {
    const node = ctx.createGain();
    node.gain.value = sound.layers[id];
    node.connect(output);
    layerGains[id].push(node.gain);
    return node;
  }
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -15;
  compressor.knee.value = 10;
  compressor.ratio.value = 4;
  const master = ctx.createGain();
  master.connect(ctx.destination);
  compressor.connect(layer('master', master));

  const room = ctx.createBiquadFilter();
  room.frequency.value = 2000;
  const reflections = layer('room', compressor);
  for (const [seconds, pan, level] of [
    [0.086, -0.55, 0.12],
    [0.157, 0.59, 0.09],
  ]) {
    const delay = ctx.createDelay(0.2);
    delay.delayTime.value = seconds;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    const gain = ctx.createGain();
    gain.gain.value = level / DEFAULT_SOUND.layers.room;
    room.connect(delay).connect(panner).connect(gain).connect(reflections);
  }
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  const channels = {};
  const routes = {};
  const routeGains = {};
  const pans = {};
  for (const { id } of VOICES) {
    const fader = ctx.createGain();
    fader.gain.value = levelOf(levels, id);
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = sound.voices[id].pan;
    fader.connect(stereo);
    if (id === 'bass') stereo.connect(analyser).connect(compressor);
    else {
      stereo.connect(compressor);
      stereo.connect(room);
    }
    channels[id] = fader;
    pans[id] = stereo.pan;
    routes[id] = {};
    routeGains[id] = {};
    for (const { id: route } of VOICE_ROUTES) {
      const group = route === 'score' ? (id === 'bass' ? 'bass' : 'orchestra') : route;
      const input = ctx.createGain();
      input.gain.value = sound.routes[id][route];
      input.connect(layer(group, fader));
      routeGains[id][route] = input.gain;
      routes[id][route] =
        route === 'manual' || route === 'arpeggio'
          ? { wood: layer('wood', input), tone: layer('tone', input) }
          : input;
    }
  }
  const mountainBus = layer('mountains', channels.bass);
  const mountainInputs = Object.fromEntries(
    MOUNTAINS.map(({ id }) => {
      const node = ctx.createGain();
      node.gain.value = mountains[id].level;
      node.connect(mountainBus);
      return [id, node];
    }),
  );
  return { channels, analyser, master, layerGains, routes, routeGains, pans, mountainInputs };
}

function soundNote(ctx, output, event, time, secondsPerBeat, patch, onEnded) {
  const spec = TIMBRES[event.voice];
  const duration = event.duration * secondsPerBeat;
  const end = time + duration + (event.peak ? 0 : patch.release);
  const amplitude = event.velocity * spec.level;
  const envelope = ctx.createGain();
  envelope.gain.value = 0;
  envelope.gain.setValueAtTime(0, time);
  if (event.peak) {
    const { peak, first } = event;
    const fadeIn = first > peak.start ? 0.018 : 0;
    let resumed = !fadeIn;
    for (const [beat, gain] of mountainCurve(peak, patch, first)) {
      const elapsed = (beat - first) * secondsPerBeat;
      if (!resumed && elapsed >= fadeIn) {
        const level = mountainGain(peak, first + fadeIn / secondsPerBeat, patch);
        envelope.gain.linearRampToValueAtTime(amplitude * level, time + fadeIn);
        resumed = true;
      }
      const fade = fadeIn ? Math.min(1, elapsed / fadeIn) : 1;
      envelope.gain.linearRampToValueAtTime(amplitude * gain * fade, time + elapsed);
    }
  } else {
    const naturalAttack = DEFAULT_SOUND.voices[event.voice].attack;
    const attackTime = (Math.min(naturalAttack, duration * 0.45) * patch.attack) / naturalAttack;
    const attack = Math.min(attackTime, duration);
    const peak = Math.max(0.0001, (amplitude * attack) / attackTime);
    envelope.gain.linearRampToValueAtTime(peak, time + attack);
    if (attack < duration)
      envelope.gain.exponentialRampToValueAtTime(
        peak * (event.voice === 'harp' ? 0.095 : 0.78),
        time + duration,
      );
    envelope.gain.exponentialRampToValueAtTime(0.00001, end);
  }
  const filter = ctx.createBiquadFilter();
  filter.Q.value = 0.6;
  const cutoff = Math.min(ctx.sampleRate / 2, patch.cutoff * (0.66 + 0.64 * event.brightness));
  filter.frequency.setValueAtTime(cutoff, time);
  if (event.voice === 'harp') filter.frequency.exponentialRampToValueAtTime(cutoff * 0.26, end);
  const pan = ctx.createStereoPanner();
  pan.pan.value = event.pan;
  filter.connect(envelope).connect(pan).connect(output);

  const sources = [];
  const oscillators = [];
  const blends = [];
  let vibratoDepth, vibrato;
  if (event.voice === 'flute') {
    vibrato = ctx.createOscillator();
    vibrato.frequency.value = patch.vibratoRate;
    vibratoDepth = ctx.createGain();
    vibratoDepth.gain.setValueAtTime(0, time);
    vibratoDepth.gain.linearRampToValueAtTime(patch.vibratoDepth, time + Math.min(0.28, duration));
    vibrato.connect(vibratoDepth);
    sources.push(vibrato);
  }
  function partial(index, settings) {
    const [, ratio, , level] = spec.layers[index];
    const frequency = hz(event.midi + 12 * settings.octave) * ratio;
    const nyquist = ctx.sampleRate / 2;
    const gain = frequency >= nyquist ? 0 : level * (index === 0 ? 1 : settings.harmonics);
    return { frequency: Math.min(nyquist, frequency), gain };
  }
  for (const [index, [type, , cents]] of spec.layers.entries()) {
    const part = partial(index, patch);
    const oscillator = ctx.createOscillator();
    const blend = ctx.createGain();
    oscillator.type = index === 0 && patch.waveform !== 'native' ? patch.waveform : type;
    oscillator.frequency.value = part.frequency;
    oscillators.push(oscillator);
    oscillator.detune.value = cents;
    vibratoDepth?.connect(oscillator.detune);
    blend.gain.value = part.gain;
    blends.push(blend);
    oscillator.connect(blend).connect(filter);
    sources.push(oscillator);
  }
  let start = time;
  if (event.phaseOrigin !== undefined) {
    const frequency = hz(event.midi + 12 * patch.octave);
    const cycles = Math.floor((time - event.phaseOrigin) * frequency);
    start = Math.max(ctx.currentTime, event.phaseOrigin + cycles / frequency);
  }
  for (const source of sources) {
    source.start(start);
    source.stop(end + 0.015);
  }
  function tunePartials(settings, now, changePitch) {
    oscillators.forEach((osc, index) => {
      const part = partial(index, settings);
      if (changePitch) smooth(osc.frequency, part.frequency, now);
      smooth(blends[index].gain, part.gain, now);
    });
  }
  const note = {
    time,
    end,
    get midi() { return event.midi; },
    setMidi(midi, settings, now) {
      event.midi = midi;
      tunePartials(settings, now, true);
    },
    updateVoice(next, previous, now) {
      if (vibrato && next.vibratoRate !== previous.vibratoRate)
        smooth(vibrato.frequency, next.vibratoRate, now);
      if (vibratoDepth && next.vibratoDepth !== previous.vibratoDepth)
        smooth(vibratoDepth.gain, next.vibratoDepth, now);
      if (next.waveform !== previous.waveform)
        oscillators[0].type = next.waveform === 'native' ? spec.layers[0][0] : next.waveform;
      if (next.octave !== previous.octave || next.harmonics !== previous.harmonics) {
        tunePartials(next, now, next.octave !== previous.octave);
      }
      if (next.cutoff !== previous.cutoff) {
        const nextCutoff = Math.min(ctx.sampleRate / 2, next.cutoff * (0.66 + 0.64 * event.brightness));
        if (event.voice === 'harp') {
          const progress = clamp((now - time) / (end - time), 0, 1);
          filter.frequency.cancelScheduledValues(now);
          filter.frequency.setValueAtTime(nextCutoff * 0.26 ** progress, now);
          if (now < end) filter.frequency.exponentialRampToValueAtTime(nextCutoff * 0.26, end);
        } else smooth(filter.frequency, nextCutoff, now);
      }
    },
    stop(now) {
      smooth(envelope.gain, 0, now, 0.009);
      for (const source of sources) source.stop(now + 0.055);
    },
  };
  sources[0].onended = () => {
    pan.disconnect();
    onEnded?.(note);
  };
  return note;
}

const treeLevel = (tree) => tree.music?.level ?? 1;
const audibleTree = (sound, levels, tree, layer) =>
  !tree.muted &&
  treeLevel(tree) > 0 &&
  levelOf(levels, tree.voice) > 0 &&
  sound.layers.master > 0 &&
  sound.layers[layer] > 0 &&
  sound.routes[tree.voice][layer] > 0 &&
  (sound.layers.tone > 0 || sound.layers.wood > 0);

function soundTreeNote(
  ctx,
  mixer,
  tree,
  branch,
  time,
  velocity,
  secondsPerBeat,
  step,
  sound,
  route,
  onEnded,
) {
  const patch = sound.voices[tree.voice];
  velocity *= treeLevel(tree);
  const sources = [];
  const woodFrequency = branch.frequency * 2 ** patch.octave;
  if (step?.resonate !== false && sound.layers.wood > 0 && woodFrequency < ctx.sampleRate / 2) {
    const wood = patch.octave === 0 ? branch : { ...branch, frequency: woodFrequency };
    sources.push(
      playBranch(
        ctx,
        mixer.routes[tree.voice][route].wood,
        tree,
        wood,
        time,
        velocity * 0.71,
        onEnded,
        step?.maxResonanceSeconds,
        branch.dynamics?.duration === undefined ? undefined : branch.dynamics.duration * secondsPerBeat,
      ),
    );
  }
  if (step?.melody !== false && sound.layers.tone > 0) {
    const note = soundNote(
      ctx,
      mixer.routes[tree.voice][route].tone,
      {
        voice: tree.voice,
        midi: branch.midi,
        velocity,
        duration: step?.duration ?? branch.dynamics?.duration ?? 0.5,
        brightness: 0.81,
        pan: clamp(0.6 * (tree.x * 2 - 1) + 0.4 * branch.pan, -1, 1),
      },
      time,
      secondsPerBeat,
      patch,
      onEnded,
    );
    note.tree = tree;
    sources.push(note);
  }
  return sources;
}

export async function renderScore(
  ctx,
  {
    bpm,
    trees = [],
    levels,
    treeSpans,
    score,
    cloudEdits,
    sound: requestedSound,
    mountains: requestedMountains,
    muted,
    beats = TOTAL_BEATS,
  } = {},
) {
  const sound = normalizeSound(requestedSound);
  if (muted) levels = Object.fromEntries(VOICES.map(({ id }) => [id, muted[id] ? 0 : levelOf(levels, id)]));
  const mountains = normalizeMountains(requestedMountains);
  const mixer = makeMixer(ctx, levels, sound, mountains);
  const secondsPerBeat = 60 / bpmOf(bpm);
  for (let step = 0; step / 2 < beats; step++) {
    const when = 0.01 + (step / 2) * secondsPerBeat;
    for (const event of orchestraAt(step, trees, score, cloudEdits)) {
      if (audibleVoice(sound, levels, event.voice, 'score'))
        soundNote(
          ctx,
          mixer.routes[event.voice].score,
          event,
          when,
          secondsPerBeat,
          sound.voices[event.voice],
        );
    }
  }
  for (const hit of branchCrossings(trees, 0, beats, treeSpans, score, cloudEdits)) {
    if (audibleTree(sound, levels, hit.tree, 'arpeggio')) {
      soundTreeNote(
        ctx,
        mixer,
        hit.tree,
        hit.branch,
        0.01 + hit.beat * secondsPerBeat,
        hit.velocity,
        secondsPerBeat,
        hit,
        sound,
        'arpeggio',
      );
    }
  }
  const finalPeaks = mountainScore(mountains);
  const repeating = beats > TOTAL_BEATS ? mountainScore(mountains, { loop: true }) : finalPeaks;
  for (const { peak, beat, first } of mountainCrossings(repeating, 0, beats, finalPeaks)) {
    const settings = mountains[peak.id];
    if (audibleMountain(sound, levels, settings))
      soundNote(
        ctx,
        mixer.mountainInputs[peak.id],
        mountainNote(peak, first, 0.01),
        0.01 + beat * secondsPerBeat,
        secondsPerBeat,
        sound.voices.bass,
      );
  }
  return ctx.startRendering();
}

export class LandscapeAudio {
  constructor() {
    this.bpm = DEFAULT_BPM;
    this.trees = [];
    this.levels = {};
    this.sound = DEFAULT_SOUND;
    this.mountains = DEFAULT_MOUNTAINS;
    this.peaks = mountainScore(this.mountains, { loop: true });
    this.mountainListeners = new Set();
    this.playedMountains = new Map();
    this.anchorBeat = 0;
    this.anchorTime = 0;
    this.playing = false;
    this.version = 0;
    this.notes = new Set();
    this.pitchListeners = new Set();
    this.pitchFrame = null;
    this.lastPitches = [];
    this.soundingEvents = [];
    this.onsets = Array(12).fill(-1);
    this.strikeListeners = new Set();
    this.branchThroughBeat = 0;
    this.playedSteps = new Map();
    this.bassBuffer = new Float32Array(1024);
    this.bass = 0;
  }

  async prepare() {
    if (this.disposed) return false;
    if (!this.ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) throw new Error('Этот браузер не поддерживает Web Audio.');
      this.ctx = new Context();
      this.mixer = makeMixer(this.ctx, this.levels, this.sound, this.mountains);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return !this.disposed;
  }

  get beat() {
    if (!this.playing) return this.anchorBeat;
    return this.anchorBeat + (Math.max(0, this.ctx.currentTime - this.anchorTime) * this.bpm) / 60;
  }

  update({ bpm, trees, levels, treeSpans, score, sound, mountains, cloudEdits = this.cloudEdits, onFrame } = {}) {
    const previousEdits = this.cloudEdits;
    const changedClouds = cloudEdits !== previousEdits;
    this.cloudEdits = cloudEdits;
    if (onFrame) this.onFrame = onFrame;
    if (sound !== undefined && sound !== this.soundInput) {
      const previous = this.sound;
      this.soundInput = sound;
      this.sound = normalizeSound(sound);
      if (this.mixer) {
        const now = this.ctx.currentTime;
        for (const { id } of SOUND_LAYERS) {
          if (this.sound.layers[id] !== previous.layers[id])
            for (const gain of this.mixer.layerGains[id]) smooth(gain, this.sound.layers[id], now);
        }
        for (const { id } of VOICES) {
          const patch = this.sound.voices[id];
          for (const { id: route } of VOICE_ROUTES) {
            const level = this.sound.routes[id][route];
            if (previous.routes[id][route] !== level) smooth(this.mixer.routeGains[id][route], level, now);
          }
          if (previous.voices[id].pan !== patch.pan) smooth(this.mixer.pans[id], patch.pan, now);
        }
        for (const note of this.notes) {
          const voice = note.tree?.voice ?? note.voice;
          if (voice && note.updateVoice)
            note.updateVoice(this.sound.voices[voice], previous.voices[voice], now);
        }
      }
    }
    if (mountains !== undefined && mountains !== this.mountainsInput) {
      const previous = this.mountains;
      this.mountainsInput = mountains;
      this.mountains = normalizeMountains(mountains);
      const previousPeaks = this.peaks;
      this.peaks = mountainScore(this.mountains, { loop: true });
      if (this.mixer) {
        const now = this.ctx.currentTime;
        const moved = new Set();
        for (const { id } of MOUNTAINS) {
          if (previous[id].level !== this.mountains[id].level)
            smooth(this.mixer.mountainInputs[id].gain, this.mountains[id].level, now);
          const before = previousPeaks.get(id);
          const after = this.peaks.get(id);
          if (before === after) continue;
          if (!before || !after || before.beat !== after.beat || before.y !== after.y || before.width !== after.width ||
              before.start !== after.start || before.end !== after.end ||
              before.fadeIn !== after.fadeIn || before.fadeOut !== after.fadeOut) {
            moved.add(id);
            this.playedMountains.delete(id);
          }
        }
        this.cutNotes((note) => {
          if (!note.mountainId) return false;
          if (moved.has(note.mountainId)) return true;
          const before = previousPeaks.get(note.mountainId);
          const after = this.peaks.get(note.mountainId);
          if (after && before?.midi !== after.midi) note.setMidi?.(after.midi, this.sound.voices.bass, now);
          return false;
        });
      }
    }
    const recompose = changedClouds ||
      (score !== undefined && score !== this.score) || (trees !== undefined && trees !== this.trees);
    if (score !== undefined) this.score = score;
    const resized = treeSpans !== undefined && treeSpans !== this.treeSpans;
    if (resized) this.treeSpans = treeSpans;
    if (recompose || resized) {
      if (trees) this.trees = trees;
      planCrossings(this.trees, this.treeSpans, this.score, cloudEdits);
      const active = new Map(this.trees.filter((tree) => !tree.muted).map((tree) => [tree.id, tree]));
      const activeVoices = new Set([...active.values()].filter((tree) => !tree.music?.branchesOnly).map((tree) => tree.voice));
      if (activeVoices.size) activeVoices.add('bass');
      const now = this.ctx?.currentTime ?? 0;
      let firstQueuedStep = Infinity;
      this.cutNotes((note) => {
        if (note.mountainId) return false;
        if (recompose && !note.manual && note.time > now) {
          if (note.scoreStep !== undefined) firstQueuedStep = Math.min(firstQueuedStep, note.scoreStep);
          return true;
        }
        if (changedClouds && note.cloudId && previousEdits?.[note.cloudId] !== cloudEdits?.[note.cloudId])
          return true;
        if (!note.tree) return !note.explicit && !note.manual && !activeVoices.has(note.voice);
        const current = active.get(note.tree.id);
        return !sameCrown(current, note.tree) || (note.time > this.ctx.currentTime && !note.manual);
      });
      this.branchThroughBeat = this.beat;
      if (recompose && this.playing) {
        const next = now < this.anchorTime ? Math.ceil(this.anchorBeat * 2) : Math.floor(this.beat * 2) + 1;
        this.nextStep = Math.min(firstQueuedStep, next);
      }
      this.forgetQueuedSteps(active);
      if (changedClouds) {
        for (const key of this.playedSteps.keys()) {
          const id = 't:' + key;
          if (previousEdits?.[id] !== cloudEdits?.[id]) this.playedSteps.delete(key);
        }
      }
    }
    if (levels) {
      const previousLevels = this.levels;
      this.levels = { ...previousLevels, ...levels };
      if (this.mixer) {
        for (const { id } of VOICES) {
          if (Number.isFinite(levels[id]) && levelOf(previousLevels, id) !== levelOf(this.levels, id)) {
            smooth(this.mixer.channels[id].gain, levelOf(this.levels, id), this.ctx.currentTime);
            if (levelOf(previousLevels, id) === 0) this.branchThroughBeat = this.beat;
          }
        }
      }
    }
    if (bpm !== undefined && bpmOf(bpm) !== this.bpm) {
      if (this.playing) {
        const now = this.ctx.currentTime;
        this.anchorBeat = this.beat;
        this.anchorTime = now;
        this.cutNotes((note) => !note.manual && (note.mountainId || note.time > now));
        this.nextStep = Math.ceil((this.anchorBeat + 0.00001) * 2);
        this.branchThroughBeat = this.anchorBeat;
        this.playedMountains.clear();
        this.forgetQueuedSteps();
      }
      this.bpm = bpmOf(bpm);
    }
  }

  async play(options) {
    this.update(options);
    if (this.playing) return true;
    const version = ++this.version;
    if (!(await this.prepare()) || this.version !== version) return false;
    this.playing = true;
    this.startClock();
    this.timer = setInterval(() => this.tick(), 27);
    return true;
  }

  startClock() {
    this.anchorTime = this.ctx.currentTime + 0.025;
    this.nextStep = Math.ceil(this.anchorBeat * 2);
    this.branchThroughBeat = this.anchorBeat;
    this.playedMountains.clear();
    smooth(this.mixer.master.gain, 1, this.ctx.currentTime, 0.008);
    this.tick();
  }

  tick() {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    const beat = this.beat;
    const secondsPerBeat = 60 / this.bpm;
    this.nextStep = Math.max(this.nextStep, Math.ceil((beat - 0.04) * 2));
    let when = this.anchorTime + (this.nextStep / 2 - this.anchorBeat) * secondsPerBeat;
    while (when <= now + 0.11) {
      for (const event of orchestraAt(this.nextStep, this.trees, this.score, this.cloudEdits)) {
        this.trigger(event, Math.max(now + 0.002, when), secondsPerBeat, 'score', this.nextStep);
      }
      this.nextStep++;
      when += 0.5 * secondsPerBeat;
    }
    const from = Math.max(this.branchThroughBeat, beat - 0.04);
    const to = this.anchorBeat + (now + 0.11 - this.anchorTime) / secondsPerBeat;
    for (const hit of branchCrossings(this.trees, from, to, this.treeSpans, this.score, this.cloudEdits)) {
      if (!audibleTree(this.sound, this.levels, hit.tree, 'arpeggio')) continue;
      const key = `${hit.tree.id}:${hit.stepIndex}`;
      if (this.playedSteps.get(key)?.lap === hit.lap) continue;
      const when = Math.max(now + 0.002, this.anchorTime + (hit.beat - this.anchorBeat) * secondsPerBeat);
      this.triggerBranch(hit.tree, hit.branch, when, hit.velocity, false, hit);
      this.playedSteps.set(key, { treeId: hit.tree.id, x: hit.tree.x, lap: hit.lap, when });
    }
    this.branchThroughBeat = to;
    for (const { peak, first, beat: hitBeat, lap } of mountainCrossings(this.peaks, beat, to)) {
      if (this.playedMountains.get(peak.id) === lap) continue;
      const when = Math.max(now + 0.002, this.anchorTime + (hitBeat - this.anchorBeat) * secondsPerBeat);
      this.triggerMountain(peak, when, false, first);
      this.playedMountains.set(peak.id, lap);
    }
    this.mixer.analyser.getFloatTimeDomainData(this.bassBuffer);
    let sum = 0;
    for (const sample of this.bassBuffer) sum += sample * sample;
    const masterLevel = this.sound.layers.master / DEFAULT_SOUND.layers.master;
    const amplitude = Math.min(1, Math.sqrt(sum / this.bassBuffer.length) * 7 * masterLevel);
    this.bass += (amplitude - this.bass) * (amplitude > this.bass ? 0.65 : 0.24);
    this.sendFrame();
  }

  trigger(event, when, secondsPerBeat, route = 'score', scoreStep) {
    if (!audibleVoice(this.sound, this.levels, event.voice, route)) return false;
    const output = this.mixer.routes[event.voice][route];
    const note = soundNote(
      this.ctx,
      output,
      event,
      when,
      secondsPerBeat,
      this.sound.voices[event.voice],
      (ended) => this.notes.delete(ended),
    );
    note.voice = event.voice;
    note.manual = route === 'preview';
    note.explicit = event.explicit;
    note.scoreStep = scoreStep;
    note.cloudId = event.cloudId;
    note.beat = (scoreStep !== undefined ? scoreStep / 2 : event.previewBeat ?? this.beat) % TOTAL_BEATS;
    this.trackNote(note);
    return true;
  }

  soundingPitches(onsets, events) {
    const { ctx, sound, levels } = this;
    if (!ctx || ctx.state !== 'running' || !sound.layers.master) return [];
    const now = ctx.currentTime;
    const pitches = new Set();
    for (const note of this.notes) {
      if (!(note.time <= now && now < note.end)) continue;
      const voice = note.tree?.voice ?? note.voice;
      if (note.mountainId) continue;
      if (note.tree) {
        if (!audibleTree(sound, levels, note.tree, note.manual ? 'manual' : 'arpeggio')) continue;
        if (!sound.layers[note.branch ? 'wood' : 'tone']) continue;
      } else if (!audibleVoice(sound, levels, voice, note.manual ? 'preview' : 'score')) continue;
      const midi = note.branch
        ? Math.round(69 + 12 * Math.log2(note.branch.frequency / 440))
        : note.midi + sound.voices[voice].octave * 12;
      pitches.add(midi);
      if (events) events.push({ midi, beat: note.beat, time: note.time });
      if (onsets) {
        const key = pitchClass(midi);
        onsets[key] = Math.max(onsets[key], note.time);
      }
    }
    return [...pitches].sort((a, b) => a - b);
  }

  trackNote(note) {
    this.notes.add(note);
    this.watchPitches();
  }

  watchPitches() {
    if (this.pitchFrame !== null || !this.pitchListeners.size) return;
    this.pitchFrame = requestAnimationFrame(() => {
      this.pitchFrame = null;
      const onsets = this.onsets.slice();
      const events = [];
      const next = this.soundingPitches(onsets, events);
      if (events.length !== this.soundingEvents.length || events.some(({ midi, beat, time }, i) => {
        const old = this.soundingEvents[i];
        return old.midi !== midi || old.beat !== beat || old.time !== time;
      })) {
        this.lastPitches = next;
        this.onsets = onsets;
        this.soundingEvents = events;
        for (const listener of this.pitchListeners) listener({ pitches: next, onsets, events });
      }
      if (this.notes.size) this.watchPitches();
    });
  }

  subscribePitches(listener) {
    if (!this.pitchListeners.size) {
      this.soundingEvents = [];
      this.lastPitches = this.soundingPitches(this.onsets, this.soundingEvents);
    }
    this.pitchListeners.add(listener);
    listener({ pitches: this.lastPitches, onsets: this.onsets, events: this.soundingEvents });
    if (this.notes.size) this.watchPitches();
    return () => {
      this.pitchListeners.delete(listener);
      if (!this.pitchListeners.size && this.pitchFrame !== null) {
        cancelAnimationFrame(this.pitchFrame);
        this.pitchFrame = null;
      }
    };
  }

  subscribeMountainHits(listener) {
    this.mountainListeners.add(listener);
    return () => this.mountainListeners.delete(listener);
  }

  triggerMountain(peak, when, manual = false, first = peak.start) {
    const { id } = peak;
    const secondsPerBeat = manual ? Math.min(0.23, 2.5 / (peak.end - peak.start)) : 60 / this.bpm;
    const note = soundNote(
      this.ctx,
      this.mixer.mountainInputs[id],
      mountainNote(peak, first, manual ? undefined : this.anchorTime),
      when,
      secondsPerBeat,
      this.sound.voices.bass,
      (ended) => this.notes.delete(ended),
    );
    note.voice = 'bass';
    note.mountainId = id;
    note.beat = peak.start;
    note.manual = manual;
    this.trackNote(note);
    if (this.mountainListeners.size && first <= peak.beat) {
      const crest = when + (peak.beat - first) * secondsPerBeat;
      note.noticeTimer = setTimeout(
        () => {
          const settings = this.mountains[id];
          if (!this.notes.has(note) || !audibleMountain(this.sound, this.levels, settings)) return;
          for (const listener of this.mountainListeners)
            listener({
              id,
              midi: note.midi,
              soundingMidi: note.midi + this.sound.voices.bass.octave * 12,
              level: settings.level,
              manual,
            });
        },
        Math.max(0, crest - this.ctx.currentTime) * 1000,
      );
    }
  }

  async auditionMountain(id) {
    if (!audibleMountain(this.sound, this.levels, this.mountains[id])) return false;
    const version = this.version;
    if (
      !(await this.prepare()) ||
      version !== this.version ||
      !audibleMountain(this.sound, this.levels, this.mountains[id])
    )
      return false;
    const now = this.ctx.currentTime;
    if (!this.playing) smooth(this.mixer.master.gain, 1, now, 0.008);
    this.cutNotes((note) => note.manual && note.mountainId);
    this.triggerMountain(this.peaks.get(id), now + 0.008, true);
    return true;
  }

  subscribeStrikes(listener) {
    this.strikeListeners.add(listener);
    return () => this.strikeListeners.delete(listener);
  }

  triggerBranch(tree, branch, when, velocity, manual = false, step = null) {
    const route = manual ? 'manual' : 'arpeggio';
    const sources = soundTreeNote(
      this.ctx,
      this.mixer,
      tree,
      branch,
      when,
      velocity,
      60 / this.bpm,
      step,
      this.sound,
      route,
      (ended) => this.notes.delete(ended),
    );
    for (const source of sources) {
      source.manual = manual;
      source.cloudId = step ? branchId(step) : undefined;
      source.beat = step?.beat !== undefined ? step.beat % TOTAL_BEATS : tree.x * TOTAL_BEATS;
      this.trackNote(source);
    }
    if (!this.strikeListeners.size) return;
    const notice = { tree, time: when, manual };
    this.notes.add(notice);
    const notify = () => {
      if (!this.notes.delete(notice) || !audibleTree(this.sound, this.levels, tree, route)) return;
      for (const listener of this.strikeListeners)
        listener({
          treeId: tree.id,
          branchId: branch.id,
          midi: branch.midi,
          soundingMidi: branch.midi + 12 * this.sound.voices[tree.voice].octave,
          stepIndex: step?.stepIndex ?? null,
          velocity,
        });
    };
    notice.noticeTimer = setTimeout(notify, Math.max(0, when - this.ctx.currentTime) * 1000);
  }

  async strikeBranch(tree, branch) {
    const version = this.version;
    if (!tree || !branch || !audibleTree(this.sound, this.levels, tree, 'manual')) return false;
    if (branch.rest || branch.dynamics?.level === 0) return false;
    if (!(await this.prepare()) || this.version !== version) return false;
    const current = this.trees.find((item) => item.id === tree.id);
    if (!sameCrown(current, tree) || !audibleTree(this.sound, this.levels, current, 'manual')) return false;
    const limb = getTreePhrase(current, this.score).branches.find((item) => item.id === branch.id);
    if (!limb || limb.rest || limb.dynamics?.level === 0) return false;
    const now = this.ctx.currentTime;
    if (!this.playing) smooth(this.mixer.master.gain, 1, now, 0.008);
    this.triggerBranch(current, limb, now + 0.004, 0.8 * (limb.dynamics?.level ?? 1), true);
    return true;
  }

  forgetQueuedSteps(active) {
    const now = this.ctx?.currentTime ?? 0;
    for (const [key, hit] of this.playedSteps) {
      if (hit.when > now || (active && active.get(hit.treeId)?.x !== hit.x)) this.playedSteps.delete(key);
    }
  }

  cutNotes(predicate = () => true) {
    for (const note of this.notes) {
      if (!predicate(note)) continue;
      if (note.noticeTimer !== undefined) clearTimeout(note.noticeTimer);
      note.stop?.(this.ctx.currentTime);
      this.notes.delete(note);
    }
  }

  sendFrame() {
    if (!this.onFrame) return;
    const beat = this.beat;
    const position = positionAt(beat);
    const ridge = this.playing && this.sound.layers.mountains && this.sound.layers.master && levelOf(this.levels, 'bass')
      ? ridgeAt(this.peaks, beat, this.sound.voices.bass) : null;
    this.onFrame({ ...position, bass: this.bass, ridge });
  }

  pause() {
    ++this.version;
    this.anchorBeat = this.beat;
    this.playing = false;
    clearInterval(this.timer);
    this.cutNotes();
    this.forgetQueuedSteps();
    if (this.mixer) smooth(this.mixer.master.gain, 0, this.ctx.currentTime, 0.01);
    this.bass = 0;
    this.sendFrame();
  }

  reset() {
    this.pause();
    this.playedSteps.clear();
    this.playedMountains.clear();
    this.anchorBeat = 0;
    this.sendFrame();
  }

  seek(sectionIndex) {
    if (Number.isInteger(sectionIndex) && SECTIONS[sectionIndex])
      this.seekBar(SECTIONS[sectionIndex].startBar);
  }

  seekBar(bar) {
    if (!Number.isInteger(bar) || bar < 1 || bar > TOTAL_BARS) return;
    this.cutNotes();
    this.playedSteps.clear();
    this.playedMountains.clear();
    this.bass = 0;
    this.anchorBeat = (bar - 1) * 4;
    if (this.playing) this.startClock();
    else this.sendFrame();
  }

  async audition(voice, y = 0.5, x) {
    if (!Object.hasOwn(TIMBRES, voice)) return false;
    const preview = { ...this.sound.previews[voice], beat: x === undefined ? undefined : x * TOTAL_BEATS };
    if (preview.midi !== null) return this.auditionNote(voice, preview.midi, preview);
    const { pitchClasses } = chordAtProgress(x ?? 0, this.score);
    const degrees = pitchClasses.map((pc) => (pc - pitchClasses[0] + 12) % 12);
    const triad = [...degrees, 12, 12 + degrees[1]];
    const base = { bass: 36, strings: 48, flute: 72, harp: 60 }[voice] + pitchClasses[0];
    const degree = Math.round((1 - clamp(y, 0, 1)) * (triad.length - 1));
    return this.auditionNote(voice, base + triad[degree], preview);
  }

  async auditionNote(
    voice,
    midi,
    { duration = DEFAULT_PREVIEW.duration, velocity = DEFAULT_PREVIEW.velocity, beat, cloudId } = {},
  ) {
    const version = this.version;
    if (
      !Object.hasOwn(TIMBRES, voice) ||
      !Number.isFinite(midi) ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !Number.isFinite(velocity) ||
      velocity <= 0
    )
      return false;
    if (!audibleVoice(this.sound, this.levels, voice, 'preview')) return false;
    if (!(await this.prepare()) || this.version !== version) return false;
    const now = this.ctx.currentTime;
    if (!this.playing) smooth(this.mixer.master.gain, 1, now, 0.008);
    return this.trigger(
      { voice, midi, velocity: Math.min(1, velocity), pan: 0, duration, brightness: 0.76, previewBeat: beat, cloudId },
      now + 0.008,
      60 / this.bpm,
      'preview',
    );
  }

  getRecordingStream() {
    if (!this.mixer) return null;
    if (!this.recorder) {
      this.recorder = this.ctx.createMediaStreamDestination();
      this.mixer.master.connect(this.recorder);
    }
    return this.recorder.stream;
  }

  dispose() {
    this.onFrame = null;
    this.pitchListeners.clear();
    if (this.pitchFrame !== null) cancelAnimationFrame(this.pitchFrame);
    this.pitchFrame = null;
    this.strikeListeners.clear();
    this.mountainListeners.clear();
    this.disposed = true;
    this.pause();
    this.recorder?.stream.getTracks().forEach((track) => track.stop());
    return this.ctx && this.ctx.state !== 'closed' ? this.ctx.close() : undefined;
  }
}
