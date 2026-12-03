import React, { useState } from 'react';
import { NOTE_LIMITS, VOICES } from './score.js';
import { pitchName } from './pitch-name.js';
import { DEFAULT_SOUND, SOUND_LAYERS, VOICE_PARAMS, VOICE_ROUTES, WAVEFORMS } from './sound-settings.js';
import ScoreEditor from './ScoreEditor.jsx';
import './sound-console.css';

const panels = [
  { id: 'layers', label: 'Слои' },
  { id: 'voices', label: 'Тембры' },
  { id: 'score', label: 'Партитура' },
];
const layerGroups = [
  { title: 'Исполнение', ids: ['mountains', 'bass', 'orchestra', 'arpeggio', 'manual', 'preview'] },
  { title: 'Звук ветви', ids: ['wood', 'tone'] },
  { title: 'Выход', ids: ['room', 'master'] },
];
const layersById = Object.fromEntries(SOUND_LAYERS.map((spec) => [spec.id, spec]));
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });
const pitches = Array.from({ length: NOTE_LIMITS.high - NOTE_LIMITS.low + 1 }, (_, i) => NOTE_LIMITS.low + i);

function Fader({ label, name = label, value, min, max, step, display, onChange }) {
  return (
    <label className="console-fader">
      <span>{label}</span>
      <b aria-hidden="true">{display}</b>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={name}
        aria-valuetext={display}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

function Layers({ sound, setSound }) {
  const [voice, setVoice] = useState('strings');
  const voiceName = VOICES.find((item) => item.id === voice).name;
  return (
    <>
      <div className="console-layer-grid">
        {layerGroups.map(({ title, ids }) => (
          <fieldset className="console-group" key={title}>
            <legend>{title}</legend>
            {ids.map((id) => {
              const percent = Math.round(100 * sound.layers[id]);
              return (
                <Fader
                  key={id}
                  label={layersById[id].label}
                  min={0}
                  max={100}
                  step={1}
                  value={percent}
                  display={percent + '%'}
                  onChange={(n) =>
                    setSound((prev) => ({ ...prev, layers: { ...prev.layers, [id]: n / 100 } }))
                  }
                />
              );
            })}
          </fieldset>
        ))}
      </div>
      <details className="console-routing">
        <summary>Уровни слоёв по голосам</summary>
        <div className="routing-body">
          <label className="routing-voice">
            Голос
            <select
              aria-label="Голос для настройки слоёв"
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
            >
              {VOICES.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div className="console-route-faders">
            {VOICE_ROUTES.map(({ id, label }) => {
              const percent = Math.round(sound.routes[voice][id] * 100);
              return (
                <Fader
                  key={id}
                  label={label}
                  name={label + ' · ' + voiceName}
                  min={0}
                  max={100}
                  step={1}
                  value={percent}
                  display={percent + '%'}
                  onChange={(n) =>
                    setSound((prev) => ({
                      ...prev,
                      routes: { ...prev.routes, [voice]: { ...prev.routes[voice], [id]: n / 100 } },
                    }))
                  }
                />
              );
            })}
          </div>
        </div>
      </details>
    </>
  );
}

function parameterText(id, value, unit) {
  if (id === 'harmonics') return Math.round(value * 100) + '%';
  if (id === 'pan') {
    if (value === 0) return 'Центр';
    return Math.round(Math.abs(value) * 100) + '% ' + (value < 0 ? 'влево' : 'вправо');
  }
  if (id === 'octave' && value > 0) return '+' + value;
  return number.format(value) + (unit ? ' ' + unit : '');
}

function previewBlock(sound, levels, voice) {
  return !sound.layers.master
    ? 'Общая громкость на нуле'
    : !levels[voice]
      ? 'Голос приглушён'
      : !sound.layers.preview || !sound.routes[voice].preview
        ? 'Проба голоса приглушена'
        : '';
}

function VoicePatch({ sound, setSound, audition, levels, voice, setVoice }) {
  const patch = sound.voices[voice];
  const preview = sound.previews?.[voice] ?? DEFAULT_SOUND.previews[voice];
  function changePreview(key, value) {
    setSound((prev) => ({
      ...prev,
      previews: {
        ...prev.previews,
        [voice]: { ...(prev.previews?.[voice] ?? DEFAULT_SOUND.previews[voice]), [key]: value },
      },
    }));
  }
  const change = (id, value) =>
    setSound((prev) => ({
      ...prev,
      voices: { ...prev.voices, [voice]: { ...prev.voices[voice], [id]: value } },
    }));
  const blocked =
    previewBlock(sound, levels, voice) || (preview.velocity === 0 && 'Сила пробной ноты на нуле');
  return (
    <div className="console-patch">
      <div className="console-patch-head">
        <label>
          Голос{' '}
          <select
            aria-label="Голос для настройки тембра"
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
          >
            {VOICES.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="console-btn"
          disabled={Boolean(blocked)}
          onClick={() => audition(voice)}
        >
          Прослушать голос
        </button>
        {blocked && <span className="console-hint">{blocked}</span>}
      </div>
      <div className="console-knobs">
        <label className="console-wave">
          Волна осциллятора
          <select
            aria-label="Волна осциллятора"
            value={patch.waveform}
            onChange={(e) => change('waveform', e.target.value)}
          >
            {WAVEFORMS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {VOICE_PARAMS.filter((param) => !param.voice || param.voice === voice).map(
          ({ id, label, min, max, step, unit }) => (
            <Fader
              key={id}
              label={label}
              min={min}
              max={max}
              step={step}
              value={patch[id]}
              display={parameterText(id, patch[id], unit)}
              onChange={(n) => change(id, n)}
            />
          ),
        )}
      </div>
      <button
        type="button"
        className="console-reset"
        onClick={() =>
          setSound((prev) => ({
            ...prev,
            voices: { ...prev.voices, [voice]: { ...DEFAULT_SOUND.voices[voice] } },
          }))
        }
      >
        Вернуть исходный тембр
      </button>
      <details className="console-routing">
        <summary>Пробная нота и звук посадки</summary>
        <div className="routing-body console-knobs">
          <label className="console-wave">
            Высота пробной ноты
            <select
              aria-label="Высота пробной ноты"
              value={preview.midi ?? ''}
              onChange={(e) => changePreview('midi', e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">По положению в долине</option>
              {pitches.map((midi) => (
                <option key={midi} value={midi}>
                  {pitchName(midi)}
                </option>
              ))}
            </select>
          </label>
          <Fader
            label="Длина пробной ноты, долей"
            min={NOTE_LIMITS.shortest}
            max={NOTE_LIMITS.longest}
            step={0.01}
            value={preview.duration}
            display={number.format(preview.duration)}
            onChange={(n) => changePreview('duration', n)}
          />
          <Fader
            label="Сила пробной ноты"
            min={0}
            max={100}
            step={1}
            value={Math.round(preview.velocity * 100)}
            display={Math.round(preview.velocity * 100) + '%'}
            onChange={(n) => changePreview('velocity', n / 100)}
          />
        </div>
      </details>
    </div>
  );
}

export default function SoundConsole({
  sound,
  setSound,
  score,
  setScore,
  trees,
  levels,
  audition,
  onPlayBar,
  onPreview,
}) {
  const [panel, setPanel] = useState('layers');
  const [voice, setVoice] = useState('strings');
  function choosePanel(event, index) {
    const entry = {
      ArrowRight: (index + 1) % panels.length,
      ArrowLeft: (index + panels.length - 1) % panels.length,
      Home: 0,
      End: panels.length - 1,
    }[event.key];
    if (entry === undefined) return;
    event.preventDefault();
    event.currentTarget.parentElement.children[entry].focus();
    setPanel(panels[entry].id);
  }
  return (
    <section id="sound-console" className="sound-console" aria-labelledby="console-title">
      <div className="console-head">
        <h2 id="console-title">Пульт звука</h2>
        <div className="console-tabs" role="tablist" aria-label="Пульт звука">
          {panels.map(({ id, label }, i) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={'console-tab-' + id}
              aria-selected={panel === id}
              tabIndex={panel === id ? 0 : -1}
              aria-controls={'console-panel-' + id}
              onClick={() => setPanel(id)}
              onKeyDown={(e) => choosePanel(e, i)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        role="tabpanel"
        id="console-panel-layers"
        aria-labelledby="console-tab-layers"
        hidden={panel !== 'layers'}
      >
        <Layers sound={sound} setSound={setSound} />
      </div>
      <div
        role="tabpanel"
        id="console-panel-voices"
        aria-labelledby="console-tab-voices"
        hidden={panel !== 'voices'}
      >
        <VoicePatch
          sound={sound}
          setSound={setSound}
          voice={voice}
          setVoice={setVoice}
          levels={levels}
          audition={audition}
        />
      </div>
      <div
        role="tabpanel"
        id="console-panel-score"
        aria-labelledby="console-tab-score"
        hidden={panel !== 'score'}
      >
        <ScoreEditor
          score={score}
          onChange={setScore}
          trees={trees}
          onPlayBar={onPlayBar}
          onPreview={onPreview}
          previewBlock={(voice) => previewBlock(sound, levels, voice)}
        />
      </div>
    </section>
  );
}
