import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Artwork.jsx';
import { SHAPES, TREE_RANGES } from './branches.js';
import { getTreePhrase } from './tree-phrase.js';
import { VOICE_META } from './garden.js';
import { CHORDS, chordAtProgress, NOTE_LIMITS, VOICES } from './score.js';
import { CanopyInk, closestLimbIndex, getCanopyInk, limbPath } from './TreeGeometry.jsx';
import './tree-inspector.css';

const CROWN_CONTROLS = [
  { key: 'height', label: 'Высота' },
  { key: 'width', label: 'Ширина' },
  { key: 'density', label: 'Густота' },
];
const RANGE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
const NOTE_NAMES = ['До', 'До♯', 'Ре', 'Ми♭', 'Ми', 'Фа', 'Фа♯', 'Соль', 'Соль♯', 'Ля', 'Си♭', 'Си'];
const plurals = new Intl.PluralRules('ru');
const limbWords = { one: 'ветвь', few: 'ветви', many: 'ветвей', other: 'ветви' };
const frequencyText = (branch, octave) => `${Math.round(branch.frequency * 2 ** octave)} Гц`;
function noteName(value) {
  const midi = Math.round(value);
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

function nearestLimb(event, branches) {
  const transform = event.currentTarget.getScreenCTM();
  if (!transform || !transform.a) return -1;
  const pointer = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
  return closestLimbIndex(
    branches,
    pointer.x,
    pointer.y,
    (event.pointerType === 'touch' ? 20 : 11) / transform.a,
  );
}

function CrownStage({
  tree,
  phrase,
  engine,
  onStrike,
  voiceMuted,
  manualSilent,
  voiceOctave,
  selected,
  setSelected,
}) {
  const silent = tree.muted || tree.music?.level === 0 || voiceMuted;
  const { branches, root, chord, steps } = phrase;
  const transpose = voiceOctave * 12;
  const [hovered, setHovered] = useState(-1);
  const [pulse, setPulse] = useState(null);
  const paths = useMemo(() => branches.map((branch) => limbPath(branch.points)), [branches]);
  const leaves = useMemo(() => getCanopyInk(branches, tree.voice), [branches, tree.voice]);
  const timer = useRef(null);
  const pointerStart = useRef(null);
  const current = Math.max(0, Math.min(selected, branches.length - 1));
  const branch = branches[current];
  useEffect(() => {
    const unsubscribe = engine?.subscribeStrikes(({ treeId, branchId, midi, stepIndex }) => {
      if (treeId !== tree.id) return;
      clearTimeout(timer.current);
      setPulse((previous) => ({
        id: branchId,
        midi,
        stepIndex,
        generation: (previous?.generation ?? 0) + 1,
      }));
      timer.current = setTimeout(() => setPulse(null), 720);
    });
    return () => {
      clearTimeout(timer.current);
      unsubscribe?.();
    };
  }, [tree.id, engine]);
  function hit(index) {
    if (index < 0 || !branches[index]) return;
    setSelected(index);
    if (!silent && !manualSilent && !branches[index].rest && branches[index].dynamics?.level !== 0) {
      onStrike(branches[index]);
    }
  }
  function keyPress(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) hit(current);
    } else if (RANGE_KEYS.includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Home') setSelected(0);
      else if (event.key === 'End') setSelected(branches.length - 1);
      else {
        const dir = ['ArrowLeft', 'ArrowDown', 'PageDown'].includes(event.key) ? -1 : 1;
        setSelected((current + dir + branches.length) % branches.length);
      }
    }
  }
  const currentPulse = pulse && branches.findIndex((item) => item.id === pulse.id);
  return (
    <div className="crown-card">
      <div className="crown-view">
        <div className="crown-caption">
          <span>
            <Icon name={silent || manualSilent ? 'mute' : 'wave'} size={16} />
            {tree.muted || tree.music?.level === 0
              ? 'Дерево приглушено'
              : voiceMuted
                ? 'Голос приглушён'
                : manualSilent
                  ? 'Ручная игра приглушена'
                  : 'Коснитесь ветви'}
          </span>
          <span>
            {branches.length} {limbWords[plurals.select(branches.length)]}
          </span>
        </div>
        <svg
          className="crown-instrument"
          viewBox="0 0 100 100"
          role="slider"
          tabIndex={0}
          aria-label="Выбор звучащей ветви"
          aria-description="Стрелки выбирают ветвь, Enter или пробел играет её."
          aria-valuemin={1}
          aria-valuemax={branches.length}
          aria-valuenow={current + 1}
          aria-valuetext={`Ветвь ${current + 1}, ${branch.rest ? 'пауза' : noteName(branch.midi + transpose)}`}
          onKeyDown={keyPress}
          onPointerDown={(event) => {
            if (event.isPrimary && event.button === 0) pointerStart.current = [event.clientX, event.clientY];
          }}
          onPointerCancel={() => {
            pointerStart.current = null;
          }}
          onPointerUp={(event) => {
            if (
              event.isPrimary &&
              pointerStart.current &&
              Math.hypot(event.clientX - pointerStart.current[0], event.clientY - pointerStart.current[1]) <
                10
            ) {
              hit(nearestLimb(event, branches));
            }
            pointerStart.current = null;
          }}
          onPointerMove={(event) => {
            if (event.pointerType === 'mouse') setHovered(nearestLimb(event, branches));
          }}
          onPointerLeave={() => setHovered(-1)}
        >
          <ellipse cx="50" cy="97" rx="16" ry="1.3" fill="#80917a" opacity=".27" />
          {root[1] < 95 && (
            <path d={`M50 97 Q49 83 ${root[0]} ${root[1]}`} fill="none" stroke="#645b43" strokeWidth="1.8" />
          )}
          <CanopyInk art={leaves} color="var(--crown-color)" pale />
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {branches.map((limb, index) => (
              <path
                key={limb.id}
                data-branch-id={limb.id}
                d={paths[index]}
                className={`crown-limb ${index === current ? 'crown-chosen' : ''} ${index === hovered ? 'crown-hovered' : ''}`}
                strokeWidth={Math.max(0.54, limb.thickness * 0.88)}
                pathLength="1"
                style={{ '--grow-delay': `${Math.round((index * 260) / branches.length)}ms` }}
              />
            ))}
            {currentPulse != null && currentPulse >= 0 && (
              <path
                key={`${pulse.id}-${pulse.generation}`}
                className="crown-pulse"
                d={paths[currentPulse]}
                strokeWidth="1.9"
              />
            )}
          </g>
          <circle
            cx={branch.points.at(-1)[0]}
            cy={branch.points.at(-1)[1]}
            r="1.4"
            fill="#af542e"
            stroke="#faf7de"
            strokeWidth=".42"
          />
        </svg>
      </div>
      <div className="crown-phrase" aria-label={`Арпеджио дерева, аккорд ${chord.name}`}>
        <span className="crown-chord">{chord.name}</span>
        <ol aria-label="Ноты слева направо">
          {steps.map((step, i) => {
            const sounding = !silent && pulse?.stepIndex === i && pulse?.midi === step.midi;
            return (
              <li
                key={i}
                className={sounding ? 'phrase-sounding' : undefined}
                aria-current={sounding ? 'step' : undefined}
              >
                {step.rest ? 'Пауза' : noteName(step.midi + transpose)}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="crown-readout">
        <span>
          Ветвь {current + 1} <i>·</i>{' '}
          {branch.rest ? (
            'Пауза'
          ) : (
            <>
              {noteName(branch.midi + transpose)} <i>·</i> {frequencyText(branch, voiceOctave)}
            </>
          )}
        </span>
        <button
          className="crown-hit"
          type="button"
          onClick={() => hit(current)}
          disabled={silent || manualSilent || branch.rest || branch.dynamics?.level === 0}
        >
          <Icon name="play" size={13} /> Сыграть ветвь
        </button>
      </div>
    </div>
  );
}

function NoteChoice({ label, value, pitches, defaultMidi, onChange, voiceOctave }) {
  const transpose = 12 * voiceOctave;
  return (
    <label>
      <span>{label}</span>
      <select
        aria-label={label}
        value={value ?? 'auto'}
        onChange={(event) => {
          const token = event.target.value;
          onChange(token === 'auto' ? undefined : token === 'rest' ? 'rest' : Number(token));
        }}
      >
        <option value="auto">Авто · {noteName(defaultMidi + transpose)}</option>
        <option value="rest">Пауза</option>
        {pitches.map((pitch, degree) => (
          <option key={degree} value={degree}>
            {noteName(pitch + transpose)}
          </option>
        ))}
      </select>
    </label>
  );
}

function NoteDynamics({ label, settings, onChange, placeholder = 'Авто' }) {
  const [draft, setDraft] = useState(null);
  const percent = Math.round((settings?.level ?? 1) * 100);
  return (
    <>
      <label>
        <span>Длина, долей</span>
        <input
          type="number"
          className="tree-note-duration"
          aria-label={`Длительность ${label} в долях`}
          title="Очистите поле, чтобы вернуть исходную длительность"
          min={NOTE_LIMITS.shortest}
          max={NOTE_LIMITS.longest}
          step="any"
          placeholder={placeholder}
          value={draft ?? settings?.duration ?? ''}
          onChange={({ currentTarget }) => {
            const { value, valueAsNumber, validity } = currentTarget;
            setDraft(value);
            if (validity.valid) onChange('duration', value === '' ? undefined : valueAsNumber);
          }}
          onBlur={() => setDraft(null)}
        />
      </label>
      <label>
        <span>Сила</span>
        <span className="tree-level">
          <input
            type="range"
            aria-label={`Сила ${label}`}
            aria-valuetext={percent + '%'}
            min="0"
            max="100"
            step="1"
            value={percent}
            onChange={(event) => onChange('level', Number(event.target.value) / 100)}
          />
          <span aria-hidden="true">{percent}%</span>
        </span>
      </label>
    </>
  );
}

function TreeMusic({
  tree,
  phrase,
  score,
  selected,
  setSelected,
  onChange,
  onStrike,
  voiceMuted,
  manualSilent,
  voiceOctave,
}) {
  const music = tree.music ?? {};
  const branch = phrase.branches[selected];
  function setMusic(key, value) {
    const next = { ...music };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange({ music: next });
  }
  function setNote(key, index, value) {
    const notes = { ...music[key] };
    if (value === undefined) delete notes[index];
    else notes[index] = value;
    setMusic(key, Object.keys(notes).length ? notes : undefined);
  }
  function setDynamics(key, index, field, value) {
    const settings = { ...music[key]?.[index] };
    if (value === undefined) delete settings[field];
    else settings[field] = value;
    setNote(key, index, Object.keys(settings).length ? settings : undefined);
  }
  const volume = Math.round(100 * (music.level ?? 1));
  const decay = Math.round(100 * (music.decay ?? 1));
  return (
    <details className="tree-music">
      <summary>Музыка дерева</summary>
      <div className="tree-music-form">
        <div className="tree-music-fields">
          <label>
            <span>Голос дерева</span>
            <select
              aria-label="Голос дерева"
              value={tree.voice}
              onChange={(event) => onChange({ voice: event.target.value })}
            >
              {VOICES.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name} · {VOICE_META[id].species}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Аккорд дерева</span>
            <select
              aria-label="Аккорд дерева"
              value={music.chord ?? 'auto'}
              onChange={(event) =>
                setMusic('chord', event.target.value === 'auto' ? undefined : event.target.value)
              }
            >
              <option value="auto">Из такта · {chordAtProgress(tree.x, score).name}</option>
              {Object.keys(CHORDS).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Октава дерева</span>
            <select
              aria-label="Октава дерева"
              value={music.octave ?? 0}
              onChange={(event) => setMusic('octave', Number(event.target.value))}
            >
              {[-2, -1, 0, 1, 2].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'Исходная' : n > 0 ? '+' + n : n}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Партия дерева</span>
            <select
              aria-label="Партия дерева"
              value={music.branchesOnly ? 'branches' : 'ensemble'}
              onChange={(event) => setMusic('branchesOnly', event.target.value === 'branches' || undefined)}
            >
              <option value="ensemble">Ветви и оркестр</option>
              <option value="branches">Только ветви</option>
            </select>
          </label>
          <label>
            <span>Громкость дерева</span>
            <span className="tree-level">
              <input
                aria-label="Громкость дерева"
                aria-valuetext={volume + '%'}
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={(event) => setMusic('level', Number(event.target.value) / 100)}
              />
              <span aria-hidden="true">{volume}%</span>
            </span>
          </label>
          <label>
            <span>Длина резонанса</span>
            <span className="tree-level">
              <input
                aria-label="Длина резонанса"
                aria-valuetext={decay + '%'}
                type="range"
                min="25"
                max="200"
                step="5"
                value={decay}
                onChange={(event) => setMusic('decay', Number(event.target.value) / 100)}
              />
              <span aria-hidden="true">{decay}%</span>
            </span>
          </label>
        </div>
        <fieldset>
          <legend>Шаги курсора слева направо</legend>
          <div className="tree-step-choices">
            {phrase.steps.map((step, i) => (
              <div key={i} className="tree-step-note">
                <NoteChoice
                  label={`Шаг ${i + 1}`}
                  value={music.steps?.[i]}
                  pitches={phrase.pitches}
                  defaultMidi={step.defaultMidi}
                  voiceOctave={voiceOctave}
                  onChange={(value) => setNote('steps', i, value)}
                />
                <NoteDynamics
                  label={`шага ${i + 1}`}
                  settings={step.branch.dynamics}
                  onChange={(field, value) => setDynamics('stepDynamics', i, field, value)}
                />
              </div>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Игра вручную</legend>
          <div className="tree-manual-choices">
            <label>
              <span>Ветвь для настройки</span>
              <select
                aria-label="Ветвь для настройки"
                value={selected}
                onChange={(event) => setSelected(Number(event.target.value))}
              >
                {phrase.branches.map((limb, i) => (
                  <option key={limb.id} value={i}>
                    Ветвь {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <NoteChoice
              label="Нота ручной ветви"
              value={music.limbs?.[selected]}
              pitches={phrase.pitches}
              defaultMidi={branch.defaultMidi}
              voiceOctave={voiceOctave}
              onChange={(value) => setNote('limbs', selected, value)}
            />
            <NoteDynamics
              key={branch.id}
              label="ручной ветви"
              placeholder="Авто · 0,5"
              settings={branch.dynamics}
              onChange={(field, value) => setDynamics('limbDynamics', selected, field, value)}
            />
            <button
              className="crown-btn"
              type="button"
              onClick={() => onStrike(branch)}
              disabled={
                branch.rest ||
                branch.dynamics?.level === 0 ||
                tree.muted ||
                voiceMuted ||
                manualSilent ||
                volume === 0
              }
            >
              <Icon name="play" size={13} />
              Прослушать ветвь
            </button>
          </div>
        </fieldset>
      </div>
    </details>
  );
}

function TreeControls({
  tree,
  score,
  engine,
  voiceMuted,
  manualSilent,
  voiceOctave = 0,
  onChange,
  onRegrow,
  onMute,
  onStrike,
  onRemove,
  onMove,
}) {
  const [draft, setDraft] = useState(null);
  const gesture = useRef(null);
  const [selected, setSelected] = useState(0);
  const displayed = useMemo(() => (draft ? { ...tree, ...draft } : tree), [tree, draft]);
  const preview = useDeferredValue(displayed);
  const phrase = getTreePhrase(draft ? preview : tree, score);
  const current = Math.min(selected, phrase.branches.length - 1);
  function finish(event, key) {
    if (gesture.current !== key) return;
    gesture.current = null;
    const finalValue = Number(event.currentTarget.value) / 100;
    setDraft(null);
    if (tree[key] !== finalValue) onChange({ [key]: finalValue });
  }
  return (
    <div className="crown-editor" style={{ '--crown-color': VOICE_META[tree.voice].color }}>
      <CrownStage
        key={`${tree.id}:${tree.seed}:${tree.shape}`}
        tree={draft ? preview : tree}
        phrase={phrase}
        selected={current}
        setSelected={setSelected}
        voiceOctave={voiceOctave}
        voiceMuted={voiceMuted}
        manualSilent={manualSilent}
        engine={engine}
        onStrike={onStrike}
      />
      <div className="crown-settings">
        <div className="crown-settings-title">
          <h3>Крона</h3>
          <button className="crown-btn" type="button" onClick={onRegrow}>
            <Icon name="reset" size={15} />
            Вырастить заново
          </button>
        </div>
        <label className="crown-shape">
          <span>Форма</span>
          <select
            aria-label="Форма кроны"
            value={tree.shape}
            onChange={(event) => onChange({ shape: event.target.value })}
          >
            {Object.entries(SHAPES).map(([id, shape]) => (
              <option key={id} value={id}>
                {shape.label}
              </option>
            ))}
          </select>
        </label>
        <div className="crown-ranges">
          {CROWN_CONTROLS.map(({ key, label }) => {
            const value = Math.round(displayed[key] * 100);
            return (
              <label className="crown-range" key={key}>
                <span>{label}</span>
                <input
                  type="range"
                  min={Math.round(TREE_RANGES[key].min * 100)}
                  max="100"
                  step="1"
                  aria-label={`${label} кроны`}
                  value={value}
                  onPointerDown={(event) => {
                    gesture.current = key;
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerUp={(event) => finish(event, key)}
                  onLostPointerCapture={(event) => finish(event, key)}
                  onPointerCancel={() => {
                    gesture.current = null;
                    setDraft(null);
                  }}
                  onKeyDown={(event) => {
                    if (RANGE_KEYS.includes(event.key)) gesture.current = key;
                  }}
                  onKeyUp={(event) => finish(event, key)}
                  onBlur={(event) => finish(event, key)}
                  onChange={(event) => {
                    const patch = { [key]: Number(event.target.value) / 100 };
                    if (gesture.current === key) setDraft(patch);
                    else onChange(patch);
                  }}
                />
                <output>{value}%</output>
              </label>
            );
          })}
        </div>
        <div className="crown-actions">
          <button type="button" className="crown-btn" onClick={onMute} aria-pressed={tree.muted}>
            <Icon name={tree.muted ? 'mute' : 'sound'} size={15} />
            {tree.muted ? 'Включить дерево' : 'Приглушить дерево'}
          </button>
          <button type="button" className="crown-btn" onClick={onMove}>
            Пересадить
          </button>
          <button type="button" className="crown-btn crown-remove" onClick={onRemove}>
            Удалить
          </button>
        </div>
      </div>
      <TreeMusic
        tree={tree}
        score={score}
        phrase={phrase}
        selected={current}
        setSelected={setSelected}
        onChange={onChange}
        onStrike={onStrike}
        voiceMuted={voiceMuted}
        manualSilent={manualSilent}
        voiceOctave={voiceOctave}
      />
    </div>
  );
}

export default function TreeInspector({ tree, trees, onSelect, ...controls }) {
  return (
    <section className="tree-inspector" aria-labelledby="crown-heading" id="tree-inspector">
      <div className="crown-heading">
        <h2 id="crown-heading">Звучащие ветви</h2>
        {trees.length > 0 && (
          <label className="crown-picker">
            <span>Дерево в долине</span>
            <select
              aria-label="Дерево в долине"
              value={tree?.id ?? ''}
              onChange={(event) => onSelect(event.target.value)}
            >
              {!tree && <option value="">Выберите дерево</option>}
              {trees.map((t, index) => (
                <option value={t.id} key={t.id}>
                  {index + 1}. {VOICE_META[t.voice].species} · {VOICES.find((v) => v.id === t.voice)?.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {tree ? (
        <TreeControls key={tree.id} tree={tree} {...controls} />
      ) : (
        <p className="crown-empty">
          {trees.length
            ? 'Выберите дерево на панораме или в списке, чтобы сыграть на его ветвях.'
            : 'Посадите на лугу дерево, чтобы вырастить звучащие ветви.'}
        </p>
      )}
    </section>
  );
}
