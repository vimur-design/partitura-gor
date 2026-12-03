import React, { useMemo, useState } from 'react';
import { CHORDS, chordForBar, normalizeScore, notesAt, NOTE_LIMITS, SECTIONS, VOICES } from './score.js';
import { Icon } from './Artwork.jsx';
import { pitchName } from './pitch-name.js';
import './score-editor.css';

const EMPTY_TREES = [];
const BEAT_LABELS = ['1', '1 и', '2', '2 и', '3', '3 и', '4', '4 и'];
const CHORD_LABELS = {
  Dm: 'Ре минор',
  'B♭': 'Си-бемоль мажор',
  F: 'Фа мажор',
  C: 'До мажор',
  Gm: 'Соль минор',
  Am: 'Ля минор',
};
const durationFormat = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
const pitches = Array.from({ length: NOTE_LIMITS.high - NOTE_LIMITS.low + 1 }, (_, i) => NOTE_LIMITS.low + i);

function noteFromEvent({ midi, duration, velocity }) {
  return { midi, duration, velocity };
}

export default function ScoreEditor({
  score,
  onChange,
  trees = EMPTY_TREES,
  onPlayBar,
  onPreview,
  previewBlock,
}) {
  const [bar, setBar] = useState(1);
  const [voice, setVoice] = useState('bass');
  const [slot, setSlot] = useState(0);
  const barEdits = score?.bars?.[bar] ?? {};
  const slots = barEdits.voices?.[voice] ?? {};
  const chord = chordForBar(bar, score);
  const originalChord = chordForBar(bar);
  const cells = useMemo(
    () =>
      BEAT_LABELS.map((_, index) => {
        const edited = score?.bars?.[bar]?.voices?.[voice]?.[index];
        if (edited) return edited;
        return notesAt((bar - 1) * 8 + index, trees, score)
          .filter((event) => event.voice === voice)
          .map(noteFromEvent);
      }),
    [bar, voice, trees, score],
  );
  const notes = cells[slot];
  const mode = slots[slot] === undefined ? 'grove' : slots[slot].length ? 'written' : 'rest';

  function changeBar(next) {
    onChange(normalizeScore({ bars: { ...score?.bars, [bar]: next } }));
  }
  function changeSlots(next) {
    changeBar({ ...barEdits, voices: { ...barEdits.voices, [voice]: next } });
  }
  function writeNotes(next) {
    changeSlots({ ...slots, [slot]: next });
  }
  function changeNote(index, patch) {
    writeNotes(notes.map((note, i) => (i === index ? { ...note, ...patch } : note)));
  }
  const previewHint = previewBlock?.(voice);
  function newNote() {
    const midi = voice === 'bass' ? chord.bass : chord.upper[0] + { strings: -12, flute: 12, harp: 0 }[voice];
    const previous = notes.at(-1);
    if (!previous) return { midi, duration: 0.75, velocity: 0.7 };
    const higher = pitches.find((pitch) => pitch > previous.midi && chord.pitchClasses.includes(pitch % 12));
    return { ...previous, midi: higher ?? midi };
  }
  function changeMode(value) {
    if (value === 'grove') {
      const next = { ...slots };
      delete next[slot];
      changeSlots(next);
    } else if (value === 'rest') writeNotes([]);
    else writeNotes(notes.length ? notes : [newNote()]);
  }

  return (
    <section className="score-editor" aria-label="Редактор партитуры">
      <div className="score-editor-pickers">
        <label>
          Такт
          <select aria-label="Такт" value={bar} onChange={(e) => setBar(Number(e.target.value))}>
            {SECTIONS.map((section) => (
              <optgroup key={section.name} label={section.name}>
                {Array.from(
                  { length: section.endBar - section.startBar + 1 },
                  (_, i) => section.startBar + i,
                ).map((n) => (
                  <option key={n} value={n}>
                    {String(n).padStart(2, '0')} · {chordForBar(n, score).name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          Аккорд такта
          <select
            aria-label="Аккорд такта"
            value={chord.name}
            onChange={(e) => changeBar({ ...barEdits, chord: e.target.value })}
          >
            {Object.keys(CHORDS).map((name) => (
              <option key={name} value={name}>
                {name} · {CHORD_LABELS[name]}
                {name === originalChord.name ? ' (исходный)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Партия
          <select aria-label="Партия" value={voice} onChange={(e) => setVoice(e.target.value)}>
            {VOICES.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {onPlayBar && (
          <button className="score-editor-listen" type="button" onClick={() => onPlayBar(bar)}>
            <Icon name="play" size={14} /> Слушать с такта {bar}
          </button>
        )}
      </div>

      <p className="score-editor-help">
        Аккорд такта задаёт гармонию исходных партий. Каждый шаг занимает половину доли. Свои ноты сохраняют
        выбранную высоту и звучат даже на пустой поляне.
      </p>
      <div className="score-editor-cells" role="group" aria-label="Восемь шагов такта">
        {cells.map((chordNotes, i) => {
          const label = chordNotes.length
            ? chordNotes.map((note) => pitchName(note.midi)).join(', ')
            : 'Пауза';
          return (
            <button
              key={i}
              type="button"
              aria-pressed={i === slot}
              onClick={() => setSlot(i)}
              aria-label={`Шаг ${i + 1}, ${label}`}
              className={slots[i] !== undefined ? 'score-cell-written' : ''}
            >
              <small>{BEAT_LABELS[i]}</small>
              <b>{chordNotes.length ? pitchName(chordNotes[0].midi) : '—'}</b>
              {chordNotes.length > 1 && <span>+{chordNotes.length - 1}</span>}
            </button>
          );
        })}
      </div>

      <div className="score-editor-note-head">
        <h3>Шаг {slot + 1}</h3>
        <label>
          Источник шага
          <select aria-label="Источник шага" value={mode} onChange={(e) => changeMode(e.target.value)}>
            <option value="grove">Исходная партия</option>
            <option value="written">Свои ноты</option>
            <option value="rest">Пауза</option>
          </select>
        </label>
      </div>
      {notes.map((note, i) => (
        <div key={i} className="score-note-row" role="group" aria-label={`Нота ${i + 1} шага ${slot + 1}`}>
          <label>
            Высота
            <select
              aria-label={`Высота ноты ${i + 1}`}
              value={note.midi}
              onChange={(e) => changeNote(i, { midi: Number(e.target.value) })}
            >
              {pitches.map((midi) => (
                <option key={midi} value={midi}>
                  {pitchName(midi)}
                </option>
              ))}
            </select>
          </label>
          <label className="score-note-range">
            Длина, долей <output>{durationFormat.format(note.duration)}</output>
            <input
              aria-label={`Длина ноты ${i + 1} в долях`}
              type="range"
              min={NOTE_LIMITS.shortest}
              max={NOTE_LIMITS.longest}
              step="0.01"
              value={note.duration}
              onChange={(e) => changeNote(i, { duration: Number(e.target.value) })}
            />
          </label>
          <label className="score-note-range">
            Сила <output>{Math.round(note.velocity * 100)}%</output>
            <input
              aria-label={`Сила ноты ${i + 1}`}
              type="range"
              min="0"
              max="100"
              step="1"
              value={Math.round(note.velocity * 100)}
              onChange={(e) => changeNote(i, { velocity: Number(e.target.value) / 100 })}
            />
          </label>
          <div className="score-note-actions">
            {onPreview && (
              <button
                type="button"
                className="score-editor-icon"
                aria-label={`Послушать ноту ${i + 1}`}
                title={previewHint || (note.velocity === 0 ? 'Сила ноты на нуле' : 'Послушать ноту')}
                disabled={Boolean(previewHint) || note.velocity === 0}
                onClick={() =>
                  onPreview(voice, note.midi, { duration: note.duration, velocity: note.velocity })
                }
              >
                <Icon name="play" size={15} />
              </button>
            )}
            <button
              type="button"
              className="score-editor-icon"
              aria-label={`Удалить ноту ${i + 1}`}
              title="Удалить ноту"
              onClick={() => writeNotes(notes.filter((_, n) => n !== i))}
            >
              <Icon name="close" size={15} />
            </button>
          </div>
        </div>
      ))}
      <div className="score-editor-actions">
        <button
          type="button"
          onClick={() => writeNotes([...notes, newNote()])}
          disabled={notes.length >= NOTE_LIMITS.polyphony}
        >
          Добавить ноту
        </button>
        <button type="button" onClick={() => changeSlots({})} disabled={!Object.keys(slots).length}>
          Восстановить партию такта
        </button>
        <button type="button" onClick={() => changeBar({})} disabled={!Object.keys(barEdits).length}>
          Восстановить весь такт
        </button>
      </div>
    </section>
  );
}
