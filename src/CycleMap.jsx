import React, { useMemo } from 'react';
import { BEATS_PER_BAR, SECTIONS, TOTAL_BEATS } from './score.js';
import { mountainScore, ridgeAt } from './mountain-sound.js';

function drawStrokes(clouds) {
  const beats = new Float32Array(TOTAL_BEATS);
  for (const { beat, velocity } of clouds) beats[Math.floor(beat)] += velocity;
  return SECTIONS.map(({ startBar, endBar }) => {
    const start = (startBar - 1) * BEATS_PER_BAR;
    const end = endBar * BEATS_PER_BAR;
    let strokes = '';
    for (let i = start; i < end; i++) {
      const amount = beats[i];
      if (amount > 0) strokes += `M${i - start + 0.5} 22v-${Math.round(2 + 20 * amount / (1 + amount))}`;
    }
    return { start, end, strokes };
  });
}

function drawPeaks(parts, mountains, sound, levels) {
  const { layers } = sound;
  const peaks = mountainScore(mountains, { loop: true });
  const scale = layers.mountains * levels.bass * layers.master;
  const markers = [...peaks.values()].map((peak) => peak.beat);
  return parts.map(({ start, end, strokes }) => {
    let accents = '';
    if (scale > 0) {
      const times = Array.from({ length: (end - start) * 8 + 1 }, (_, i) => start + i / 8);
      times.push(...markers.filter((beat) => beat > start && beat < end));
      let pen = 'M';
      for (const beat of times.sort((a, b) => a - b)) {
        const gain = ridgeAt(peaks, beat + TOTAL_BEATS, sound.voices.bass)?.gain ?? 0;
        const y = 22 - 21 * gain * Math.sqrt(scale);
        accents += `${pen}${(beat - start).toFixed(3)} ${y.toFixed(2)}`;
        pen = gain > 0 ? 'L' : 'M';
      }
    }
    return { start, end, strokes, accents };
  });
}

const grid = SECTIONS.map((s) => `minmax(0, ${s.endBar - s.startBar + 1}fr)`).join(' ');
const two = (n) => String(n).padStart(2, '0');

export default function CycleMap({ clouds, mountains, sound, levels, frame, engine, duration }) {
  const strokes = useMemo(() => drawStrokes(clouds), [clouds]);
  const parts = useMemo(() => drawPeaks(strokes, mountains, sound, levels), [strokes, mountains, sound, levels]);
  return (
    <div className="parts" style={{ '--section-grid': grid }} role="group" aria-label="Перейти к части композиции">
      {SECTIONS.map(({ name, startBar, endBar }, i) => {
        const { start, end, strokes, accents } = parts[i];
        const current = frame.sectionIndex === i;
        const fraction = (frame.progress * TOTAL_BEATS - start) / (end - start);
        const seconds = Math.floor((start * duration) / TOTAL_BEATS);
        return (
          <button
            key={name}
            type="button"
            onClick={() => engine.seek(i)}
            className={current ? 'active-part' : ''}
            aria-current={current ? 'step' : undefined}
            aria-label={`Перейти к части ${name}`}
            title={`${name} · ${Math.floor(seconds / 60)}:${two(seconds % 60)}\nЗелёные штрихи — оркестр и ветви, рыжая линия — бас гор`}
          >
            <span className="part-title"><i />{name}</span>
            <span className="bar-range">{two(startBar)} — {two(endBar)}</span>
            <svg aria-hidden="true" viewBox={`0 0 ${end - start} 22`} preserveAspectRatio="none">
              <path d={strokes} strokeWidth=".58" />
              <path d={accents} vectorEffect="non-scaling-stroke" strokeWidth="1.7" />
            </svg>
            <span className="part-line">
              <span style={{ width: `${100 * Math.max(0, Math.min(1, fraction))}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
