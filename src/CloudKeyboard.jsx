import React, { memo, useEffect, useState } from 'react';
import { CLOUD_KEYS, pitchClass, pitchClassName, pitchName } from './pitch-name.js';
import { VOICES } from './score.js';
import { Cloud } from './CloudArt.jsx';
import CloudRoll from './CloudRoll.jsx';
import './cloud-keyboard.css';

const BASE = { bass: 36, strings: 60, harp: 60, flute: 72 };
const winds = [1, -3, -4, 3, 4, -2, 2, 3, -3, -5, 1, 1];
const widths = [0.96, 0.88, 0.83, 1.01, 1.03, 0.88, 0.93, 0.98, 1.02, 0.91, 0.83, 0.98];

export default memo(function CloudKeyboard({
  engine, clouds, bpm, progress, keyboard, voice, octave, onPlay, hideCaption, ...editor
}) {
  const [{ pitches, onsets, events }, setSounding] = useState({ pitches: [], onsets: [], events: [] });
  useEffect(() => engine.subscribePitches(setSounding), [engine]);
  const name = VOICES.find((v) => v.id === voice).name;
  const now = pitches.map(pitchName).join(' · ');
  if (!keyboard) return (
    <div className="cloud-sky cloud-timeline">
      <CloudRoll clouds={clouds} events={events} bpm={bpm} voice={voice} octave={octave}
        onPlay={onPlay} hideCaption={hideCaption} now={now} {...editor} />
      {progress !== null && (
        <div className="cloud-playhead" aria-hidden="true" style={{ left: progress * 100 + '%' }} />
      )}
    </div>
  );
  return (
    <div className="cloud-sky" role="group" aria-label="Клавиши в небе">
      {!hideCaption && (
        <div className="cloud-caption" title={now || 'На тучах можно играть'}>
          {now || 'Сыграйте на тучах'}
        </div>
      )}
      {CLOUD_KEYS.map(({ pitch, storm, x }) => {
        const midi = BASE[voice] + pitch;
        const key = pitchName(midi + octave * 12);
        const active = pitches.filter((value) => pitchClass(value) === pitch).map(pitchName);
        const label = (storm ? 'Чёрная' : 'Белая') + ' клавиша · ' + key + ' · ' + name;
        return (
          <button
            key={pitch}
            type="button"
            className={storm ? 'cloud-key storm' : 'cloud-key'}
            style={{ left: x * 100 + '%', '--wind': winds[pitch] + 'px', '--size': widths[pitch] }}
            data-sounding={active.length ? active.join(' ') : undefined}
            aria-label={'Сыграть · ' + label}
            aria-description={active.length ? 'Звучит ' + active.join(', ') : undefined}
            title={label}
            onClick={() => onPlay(voice, midi)}
          >
            <Cloud pitch={pitch} storm={storm} onset={onsets[pitch]} />
            <span aria-hidden="true">{pitchClassName(pitch)}</span>
          </button>
        );
      })}
    </div>
  );
});
