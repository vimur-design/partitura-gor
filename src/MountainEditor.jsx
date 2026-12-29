import React from 'react';
import { MOUNTAIN_MIDI_MIN, MOUNTAIN_MIDI_MAX, peakTime } from './mountains.js';
import { mountainScore } from './mountain-sound.js';
import { DEFAULT_BPM, NOTE_LIMITS, TOTAL_BEATS } from './score.js';
import { pitchName } from './pitch-name.js';
import { Icon } from './Artwork.jsx';
import './mountain-editor.css';

const pitches = Array.from(
  { length: MOUNTAIN_MIDI_MAX - MOUNTAIN_MIDI_MIN + 1 },
  (_, i) => MOUNTAIN_MIDI_MIN + i,
);

export function MountainEditor({
  settings,
  solo,
  onSolo,
  bpm = DEFAULT_BPM,
  selectedId,
  onSelect,
  onChange,
  onAudition,
  blockReason,
  octave,
}) {
  const peaksInOrder = React.useMemo(() => mountainScore(settings, { loop: true }), [settings]);
  const selected = peaksInOrder.get(selectedId);
  const { level, duration } = settings[selectedId];
  const { midi } = selected;
  const seconds = ((selected.end - selected.start) * 60) / bpm;
  const durationLabel = seconds.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' с';
  const percent = Math.round(level * 100);
  const reason = level === 0 ? 'Громкость этой горы на нуле' : blockReason;
  return (
    <section id="mountain-editor" className="peak-editor" aria-labelledby="peak-heading">
      <div className="peak-heading">
        <h2 id="peak-heading">Бас гор</h2>
        <button
          type="button"
          role="switch"
          aria-label="Соло гор"
          aria-checked={solo}
          title={solo ? 'Вернуть сопровождение' : 'Слушать горы без сопровождения'}
          onClick={() => onSolo(!solo)}
          className="peak-solo"
        >
          <span aria-hidden="true" /> Соло
        </button>
        <p>По горизонтали меняйте время пика, по вертикали — высоту ноты.</p>
      </div>
      <div className="peak-fields">
        <label htmlFor="peak-choice">
          Вершина · <span title="Момент наибольшей громкости">{peakTime(selected.beat / TOTAL_BEATS, bpm)}</span>
        </label>
        <select
          id="peak-choice"
          aria-label="Выбрать гору"
          value={selectedId}
          onChange={(e) => onSelect(e.target.value)}
        >
          {[...peaksInOrder.values()].map((peak) => (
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
          {!pitches.includes(midi) && <option value={midi}>{pitchName(midi)}</option>}
          {pitches.map((n) => (
            <option key={n} value={n}>
              {pitchName(n)}
            </option>
          ))}
        </select>
        {octave !== 0 && <small>С учётом октавы контрабаса звучит {pitchName(midi + octave * 12)}.</small>}
      </div>
      <div className="peak-fields peak-slider">
        <label htmlFor="peak-duration" title="Чем шире гора, тем дольше звучит бас">
          Ширина <span aria-hidden="true">{durationLabel}</span>
        </label>
        <input
          id="peak-duration"
          type="range"
          aria-label="Ширина горы и длительность ноты"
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

export const firstMountainId = mountainScore().keys().next().value;
