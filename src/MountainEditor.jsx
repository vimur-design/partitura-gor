import React from 'react';
import { MOUNTAINS, MOUNTAIN_MIDI_MIN, MOUNTAIN_MIDI_MAX } from './mountains.js';
import { NOTE_LIMITS } from './score.js';
import { pitchName } from './pitch-name.js';
import { Icon } from './Artwork.jsx';
import './mountain-editor.css';

const peaksInOrder = [...MOUNTAINS].sort((a, b) => a.x - b.x);
const pitches = Array.from(
  { length: MOUNTAIN_MIDI_MAX - MOUNTAIN_MIDI_MIN + 1 },
  (_, i) => MOUNTAIN_MIDI_MIN + i,
);

export function MountainEditor({
  settings,
  selectedId,
  onSelect,
  onChange,
  onAudition,
  blockReason,
  octave,
}) {
  const { midi, level, duration } = settings[selectedId];
  const durationLabel = duration.toLocaleString('ru-RU');
  const percent = Math.round(level * 100);
  const reason = level === 0 ? 'Громкость этой горы на нуле' : blockReason;
  return (
    <section id="mountain-editor" className="peak-editor" aria-labelledby="peak-heading">
      <div className="peak-heading">
        <h2 id="peak-heading">Бас гор</h2>
        <p>Выберите вершину на карте или в списке.</p>
      </div>
      <div className="peak-fields">
        <label htmlFor="peak-choice">Вершина</label>
        <select
          id="peak-choice"
          aria-label="Выбрать гору"
          value={selectedId}
          onChange={(e) => onSelect(e.target.value)}
        >
          {peaksInOrder.map((peak) => (
            <option key={peak.id} value={peak.id}>
              {peak.name}
            </option>
          ))}
        </select>
      </div>
      <div className="peak-fields">
        <label htmlFor="peak-note">Нота</label>
        <select
          id="peak-note"
          aria-label="Нота горы"
          value={midi}
          onChange={(e) => onChange({ midi: Number(e.target.value) })}
        >
          {pitches.map((n) => (
            <option key={n} value={n}>
              {pitchName(n)}
            </option>
          ))}
        </select>
        {octave !== 0 && <small>С учётом октавы контрабаса звучит {pitchName(midi + octave * 12)}.</small>}
      </div>
      <div className="peak-fields peak-slider">
        <label htmlFor="peak-duration">
          Длина, доли <span aria-hidden="true">{durationLabel}</span>
        </label>
        <input
          id="peak-duration"
          type="range"
          aria-label="Длительность ноты горы в долях"
          aria-valuetext={durationLabel}
          min={NOTE_LIMITS.shortest}
          max={NOTE_LIMITS.longest}
          step="0.05"
          value={duration}
          onChange={(e) => onChange({ duration: e.currentTarget.valueAsNumber })}
        />
      </div>
      <div className="peak-fields peak-slider">
        <label htmlFor="peak-volume">
          Громкость <span aria-hidden="true">{percent}%</span>
        </label>
        <input
          id="peak-volume"
          type="range"
          aria-label="Громкость горы"
          aria-valuetext={percent + '%'}
          min="0"
          max="100"
          value={percent}
          onChange={(e) => onChange({ level: e.currentTarget.valueAsNumber / 100 })}
        />
      </div>
      <div className="peak-audition">
        <button
          type="button"
          disabled={Boolean(reason)}
          onClick={() => onAudition(selectedId)}
          aria-describedby={reason ? 'peak-muted-note' : undefined}
        >
          <Icon name="play" size={14} /> Прослушать гору
        </button>
        {reason && <small id="peak-muted-note">{reason}</small>}
      </div>
    </section>
  );
}

export const firstMountainId = peaksInOrder[0].id;
