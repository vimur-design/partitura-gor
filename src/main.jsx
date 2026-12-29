import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LandscapeAudio } from './audio.js';
import { DEFAULT_BPM, scoreTime, TOTAL_BARS, TOTAL_BEATS, VOICES } from './score.js';
import { planCrossings } from './branch-sound.js';
import { getTreePhrase } from './tree-phrase.js';
import Landscape from './Landscape.jsx';
import CloudKeyboard from './CloudKeyboard.jsx';
import { cloudScore } from './cloud-score.js';
import CycleMap from './CycleMap.jsx';
import { generateLandscape } from './generate-landscape.js';
import { Icon, Rings, TreeSpecimen } from './Artwork.jsx';
import { readGarden, SCORE_VERSION, STORE_KEY, VOICE_META } from './garden.js';
import { prepareTree, regrowTree } from './branches.js';
import { startSession, editSession } from './grove-session.js';
import TreeInspector from './TreeInspector.jsx';
import GroveFiles from './GroveFiles.jsx';
import SoundConsole from './SoundConsole.jsx';
import { MountainEditor, firstMountainId } from './MountainEditor.jsx';
import { moveSummit, MOUNTAIN_WIDTH, updateMountain } from './mountains.js';
import { parseGrove } from './grove-file.js';
import authorGrove from '../groves/current.grove.json?raw';
import './style.css';

const EMPTY_FRAME = { progress: 0, sectionIndex: 0, bar: 1, bass: 0 };
const MOUNTAIN_MOTION_KEY = 'vimuzyka:partitura-gor:mountain-motion';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
function readMountainMotion() {
  try {
    const saved = localStorage.getItem(MOUNTAIN_MOTION_KEY);
    if (saved !== null && /^(100|[1-9]?\d)$/.test(saved)) return Number(saved);
  } catch {}
  return 50;
}
const formatNumber = (n) => String(n).padStart(2, '0');
function clockTime(seconds) {
  return `${Math.floor(seconds / 60)}:${formatNumber(Math.floor(seconds % 60))}`;
}
function treeCount(n) {
  if (n % 10 === 1 && n % 100 !== 11) return `${n} дерево`;
  if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) return `${n} дерева`;
  return `${n} деревьев`;
}
function HelpDialog({ mode, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (mode && !ref.current.open) ref.current.showModal();
  }, [mode]);
  const close = () => ref.current.close();
  const shortcuts = [
    ['Пробел', 'Играть или поставить на паузу'],
    ['1 – 4', 'Выбрать голос для дерева или тучи'],
    ['E', 'Включить или выключить ластик'],
    ['Стрелки · Enter', 'На лугу выбрать место и посадить дерево'],
    ['Ctrl / ⌘ Z', 'Отменить изменение рощи'],
    ['← → · Enter', 'В кроне выбрать ветвь и сыграть'],
    ['← →', 'На панораме сдвинуть дерево или вершину на долю. С Shift — на десятую доли'],
    ['↑ ↓', 'Поднять или опустить вершину. С Shift — точнее'],
    ['Стрелки · Enter', 'В небе выбрать тучу, сыграть её и начать правку'],
    ['← → · ↑ ↓', 'Сдвинуть выделенную тучу на половину доли или на полутон'],
    ['Shift + ← →', 'Укоротить или удлинить ноту'],
    ['Delete', 'Удалить выделенную тучу'],
    ['Esc', 'Снять выделение тучи или отменить пересадку'],
  ];
  return (
    <dialog
      ref={ref}
      className="help"
      aria-labelledby="help-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <button className="square dialog-close" onClick={close} aria-label="Закрыть окно">
        <Icon name="close" />
      </button>
      {mode === 'keys' ? (
        <>
          <p className="eyebrow">Управление</p>
          <h2 id="help-title">Горячие клавиши</h2>
          <dl className="key-list">
            {shortcuts.map(([key, value]) => (
              <div key={key}>
                <dt>
                  <kbd>{key}</kbd>
                </dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <>
          <p className="eyebrow">Об инструменте</p>
          <h2 id="help-title">Партитура гор</h2>
          <p>
            «Новый пейзаж» создаёт новую версию пьесы для четырёх голосов. Можно сменить только горы
            или только деревья, даже во время игры. Стрелка на панораме вернёт предыдущий вариант.
          </p>
          <p>
            Курсор читает тучи слева направо. Чем выше туча, тем выше звучит нота. Серые тучи соответствуют
            белым клавишам, грозовые — чёрным. Ноты аккорда стоят друг над другом. Нажмите на тучу,
            чтобы сыграть её выбранным голосом. Кнопка «12 клавиш» открывает клавиатуру для свободной игры.
          </p>
          <p>
            Перетаскивайте тучу, чтобы менять высоту и время вступления. Потяните за круглый маркер
            у края выделенной тучи, чтобы изменить длительность. «+ Туча» позволяет поставить новую
            ноту в небе. Если несколько голосов звучат в унисон, туча управляет ими вместе.
          </p>
          <p>
            В небе звучат оркестр, фоновый контрабас и ветви. Бас гор настраивается на самих вершинах
            и в разделе «Бас гор». Включите «Соло», чтобы услышать его отдельно.
          </p>
          <p>
            Следите за светлой точкой на хребте. На вершине бас звучит громче всего.
            На спуске он стихает, пока на соседнем склоне нарастает следующая нота.
            Чем шире гора, тем дольше звучит её нота.
          </p>
          <p>
            Потяните вершину влево, чтобы пик баса прозвучал раньше, или вправо, чтобы он прозвучал позже.
            При таком сдвиге нота сохраняется. Если поднять вершину, бас звучит сильнее и ярче.
            Высота подсказывает ноту из аккорда такта. Нажмите на вершину для короткой пробы.
            В панели «Бас гор» можно задать ноту вручную, менять ширину горы и громкость.
            Ползунок «Движение гор» управляет анимацией.
          </p>
          <p>
            Выберите голос и посадите дерево на лугу. Потяните крону влево, чтобы ветви заиграли раньше,
            или вправо, чтобы они заиграли позже. Линия отмечает первую ноту, точки внизу — весь перебор.
            Глубина посадки влияет на регистр струнных, флейты и арфы.
          </p>
          <p>
            У каждого дерева свой аккорд в ре миноре. Курсор проходит по кроне и играет её ноты по очереди.
            Кнопка «Ветви» показывает аккорд и порядок нот. Касанием можно сыграть отдельную ветвь даже на
            паузе. Дерево следует аккорду такта, если вы не закрепили аккорд в «Музыке дерева».
            Чтобы добавить перебор и сохранить партию оркестра, выберите там «Партия дерева» → «Только ветви».
          </p>
          <p>
            Во вступлении послушайте три ноты струнных — ре, ля, фа. В развитии этот рисунок
            переходит к контрабасу. В кульминации флейта и арфа успевают обменяться мотивом за один такт.
            В коде он звучит в обратном порядке. При 80 BPM круг длится 1 минуту 30 секунд.
          </p>
          <p>
            Нажимайте на названия частей под панорамой для перехода. Зелёные штрихи показывают
            плотность игры оркестра и ветвей, рыжая линия — громкость баса на склонах.
            Аккорды тактов можно менять в «Пульте звука» на вкладке «Партитура».
          </p>
        </>
      )}
    </dialog>
  );
}
function VoiceCard({ voice, selected, level, muted, onSelect, onLevel, onMute }) {
  const { species, color, tint } = VOICE_META[voice.id];
  const volume = Math.round(level * 100);
  return (
    <article
      className={`voice ${selected ? 'selected' : ''}`}
      style={{ '--voice-color': color, '--voice-tint': tint }}
    >
      <button
        className="voice-pick"
        aria-label={`Выбрать голос ${voice.name}`}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <span className="specimen">
          <TreeSpecimen voice={voice.id} />
        </span>
        <span className="voice-title">
          <strong>{voice.name}</strong>
          <small>{species}</small>
        </span>
        <span className="choice-dot">{selected && <Icon name="check" size={11} />}</span>
      </button>
      <div className={`level ${muted ? 'muted' : ''}`}>
        <button
          className="speaker"
          onClick={onMute}
          aria-label={`${muted ? 'Включить' : 'Приглушить'} голос ${voice.name}`}
          aria-pressed={muted}
        >
          <Icon name={muted ? 'mute' : 'sound'} size={16} />
        </button>
        <input
          aria-label={`Громкость: ${voice.name}`}
          type="range"
          min="0"
          max="100"
          value={volume}
          onChange={(e) => onLevel(+e.target.value / 100)}
          style={{ '--volume': `${volume}%` }}
        />
        <span className="level-value">{muted ? 'выкл' : `${volume}%`}</span>
      </div>
    </article>
  );
}
function TimeGuide({ progress, label, notes }) {
  return (
    <div
      className={notes ? 'time-guide tree-guide' : 'time-guide'}
      aria-hidden="true"
      style={{ '--time-x': progress * 100 + '%' }}
    >
      <span>{label}</span>
      {notes?.map((position, index) => <i key={index} style={{ left: position * 100 + '%' }} />)}
    </div>
  );
}

function ScorePanel({
  engine,
  garden,
  performanceSound,
  soloMountains,
  levels,
  generate,
  selectedMountainId,
  onSelectMountain,
  onMoveMountain,
  onPlayCloud,
  onCloudEdit,
  onCloudVoice,
  onMessage,
  children,
  playing,
  plant,
  remove,
  tool,
  setTool,
  selectedVoice,
  selectedId,
  inspectTree,
  placeTree,
  openInspector,
  undo,
  canUndo,
}) {
  const { mountains, trees, bpm } = garden;
  const [drag, setDrag] = useState(null);
  const previewMountains = React.useMemo(
    () => drag ? moveSummit(mountains, drag.id, drag, garden.score) : mountains,
    [mountains, drag, garden.score],
  );
  const [spans, setSpans] = useState();
  const [treeDrag, setTreeDrag] = useState(null);
  const [focusedTreeId, setFocusedTreeId] = useState(null);
  const previewGarden = React.useMemo(() => treeDrag ? {
    ...garden, trees: garden.trees.map((tree) => tree.id === treeDrag.tree.id ? treeDrag.tree : tree),
  } : garden, [garden, treeDrag]);
  const previewSpans = React.useMemo(() => treeDrag
    ? new Map(spans).set(treeDrag.tree.id, treeDrag.span)
    : spans, [spans, treeDrag]);
  const cue = React.useMemo(() => {
    const tree = treeDrag?.tree ?? trees.find((t) => t.id === focusedTreeId);
    if (!tree || tool === 'erase' || tool === 'move') return null;
    const notes = planCrossings(previewGarden.trees, previewSpans, garden.score, garden.cloudEdits)
      .filter((hit) => hit.tree.id === tree.id)
      .map((hit) => hit.beat / TOTAL_BEATS);
    const chord = getTreePhrase(tree, garden.score).chord.name;
    const time = notes.length ? scoreTime(notes[0], bpm)
      : tree.muted || tree.music?.level === 0 ? 'Без звука' : 'Пауза';
    return { tree, notes, label: time + ' · ' + chord };
  }, [treeDrag, trees, focusedTreeId, tool, previewGarden, previewSpans, garden.score, garden.cloudEdits, bpm]);
  const [frame, setFrame] = useState(EMPTY_FRAME);
  const [keyboard, setKeyboard] = useState(false);
  const [adding, setAdding] = useState(false);
  const lap = Math.floor(engine.beat / TOTAL_BEATS);
  const clouds = React.useMemo(() => cloudScore({
    trees: previewGarden.trees, score: garden.score,
    sound: performanceSound, levels, spans: previewSpans, lap, cloudEdits: garden.cloudEdits,
  }), [previewGarden.trees, garden.score, performanceSound, levels, previewSpans, lap, garden.cloudEdits]);
  const [motion, setMotion] = useState(readMountainMotion);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia(REDUCED_MOTION_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const sync = () => setReducedMotion(query.matches);
    query.addEventListener('change', sync);
    sync();
    return () => query.removeEventListener('change', sync);
  }, []);
  function changeMotion(event) {
    const value = event.currentTarget.valueAsNumber;
    setMotion(value);
    try {
      localStorage.setItem(MOUNTAIN_MOTION_KEY, String(value));
    } catch {}
  }
  const duration = (TOTAL_BEATS * 60) / bpm;
  useEffect(() => {
    engine.update({ onFrame: setFrame });
  }, [engine]);
  return (
    <section className="score" aria-label="Интерактивная партитура">
      <div className="landscape-tools">
        <div className="generate" role="group" aria-label="Генерация пейзажа">
          <button type="button" onClick={() => generate('all')} title="Перестроить горы и пересадить деревья">
            <Icon name="shuffle" size={17} /> Новый пейзаж
          </button>
          <button type="button" onClick={() => generate('mountains')} title="Изменить рельеф и ноты баса">
            <Icon name="ridge" size={18} /> Только горы
          </button>
          <button type="button" onClick={() => generate('trees')} title="Пересадить деревья, сохранив их голоса">
            <Icon name="tree" size={17} /> Только деревья
          </button>
        </div>
        <div className="mountain-control">
          <label htmlFor="mountain-motion">Движение гор</label>
          <input
            id="mountain-motion"
            type="range"
            min="0"
            max="100"
            value={reducedMotion ? 0 : motion}
            onChange={changeMotion}
            disabled={reducedMotion}
            aria-valuetext={reducedMotion || motion === 0 ? 'Горы неподвижны' : `${motion}%`}
            aria-describedby={reducedMotion ? 'mountain-system-note' : undefined}
          />
          <span className="mountain-value" aria-hidden="true">
            {reducedMotion ? 0 : motion}%
          </span>
          {reducedMotion && <small id="mountain-system-note">В системе включено уменьшение движения</small>}
        </div>
      </div>
      <div className="scene">
        <CloudKeyboard
          engine={engine}
          clouds={clouds}
          keyboard={keyboard}
          soloMountains={soloMountains}
          bpm={bpm}
          progress={playing || frame.progress > 0 ? frame.progress : null}
          voice={selectedVoice}
          octave={performanceSound.voices[selectedVoice].octave}
          onPlay={onPlayCloud}
          edits={garden.cloudEdits}
          onEdit={onCloudEdit}
          adding={adding}
          setAdding={setAdding}
          onVoice={onCloudVoice}
          onMessage={onMessage}
          canAdd={Boolean(levels[selectedVoice] && performanceSound.layers.master &&
            performanceSound.layers[selectedVoice === 'bass' ? 'bass' : 'orchestra'] &&
            performanceSound.routes[selectedVoice].score)}
          hideCaption={Boolean(treeDrag || drag)}
        />
        <Landscape
          onTreeSpans={setSpans}
          mountains={mountains}
          previewMountains={previewMountains}
          drag={drag}
          onPreviewMountain={setDrag}
          selectedMountainId={selectedMountainId}
          onSelectMountain={onSelectMountain}
          onMoveMountain={onMoveMountain}
          trees={trees}
          treeDrag={treeDrag?.tree}
          onPreviewTree={setTreeDrag}
          onFocusTree={setFocusedTreeId}
          frame={frame}
          playing={playing}
          mountainMotion={reducedMotion ? 0 : motion / 100}
          onPlant={plant}
          onRemove={remove}
          onInspect={inspectTree}
          onPlaceTree={placeTree}
          selectedId={selectedId}
          engine={engine}
          tool={tool}
          selectedVoice={selectedVoice}
        />
        {drag && <TimeGuide progress={drag.x / MOUNTAIN_WIDTH} label={scoreTime(drag.x / MOUNTAIN_WIDTH, bpm)} />}
        {treeDrag && cue && (
          <TimeGuide
            progress={cue.notes[0] ?? cue.tree.x}
            label={(cue.notes.length ? 'Первая нота · ' : '') + cue.label}
            notes={cue.notes}
          />
        )}
        <div className="scene-top" hidden={Boolean(drag || treeDrag)}>
          {cue || tool === 'move' ? (
            <div className="map-label" role="status">
              <Icon name={cue ? 'tree' : 'frame'} size={15} />
              {cue ? VOICE_META[cue.tree.voice].species + ' · ' + cue.label : 'Укажите новое место'}
            </div>
          ) : (
            <div className="sky-tools">
              <button type="button" className="map-label sky-mode"
                onClick={() => { setAdding(false); setKeyboard(!keyboard); }}
                title={keyboard ? 'Показать ноты вдоль панорамы' : 'Открыть клавиатуру для свободной игры'}>
                <Icon name={keyboard ? 'notes' : 'keyboard'} size={15} />
                {keyboard ? 'По времени' : '12 клавиш'}
              </button>
              {!keyboard && (
                <button type="button" className="map-label sky-mode" aria-pressed={adding}
                  aria-label="Добавить тучу" title="Добавить тучу" onClick={() => setAdding(!adding)}>
                  <Icon name="plus" size={14} /> Туча
                </button>
              )}
              {!keyboard && garden.cloudEdits && (
                <button type="button" className="map-label sky-mode sky-restore"
                  aria-label="Сбросить правки туч" title="Сбросить правки туч, сохранив рощу и партитуру"
                  onClick={() => {
                    setAdding(false);
                    onCloudEdit({});
                    onMessage('Тучи снова следуют партитуре. Отмена вернёт ваши правки.');
                  }}>
                  <Icon name="reset" size={14} />
                </button>
              )}
            </div>
          )}
          <div className="bar-label">
            <i className={playing ? 'live' : ''} /> ТАКТ{' '}
            <b>
              {formatNumber(frame.bar)} / {TOTAL_BARS}
            </b>
            <span className="score-clock" aria-label="Время в цикле">
              {clockTime(frame.progress * duration)} / {clockTime(Math.round(duration))}
            </span>
          </div>
        </div>
        <div className="scene-bottom" hidden={Boolean(treeDrag)}>
          <div className="map-tools" role="group" aria-label="Редактирование ландшафта">
            <button
              className={tool === 'plant' ? 'active' : ''}
              onClick={() => setTool('plant')}
              aria-pressed={tool === 'plant'}
            >
              <Icon name="plant" size={16} />
              Сажать
            </button>
            <button
              className={tool === 'inspect' ? 'active' : ''}
              aria-pressed={tool === 'inspect'}
              onClick={openInspector}
              aria-controls="tree-editor"
            >
              <Icon name="branches" size={16} />
              Ветви
            </button>
            <button
              className={tool === 'erase' ? 'active' : ''}
              onClick={() => setTool('erase')}
              aria-pressed={tool === 'erase'}
            >
              <Icon name="erase" size={16} />
              Убрать
            </button>
            <span />
            <button
              className="undo"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Отменить изменение ландшафта"
              title="Отменить"
            >
              <Icon name="undo" size={15} />
            </button>
          </div>
          <span className="tree-count">
            <Icon name="tree" size={14} />
            {treeCount(trees.length)}
          </span>
        </div>
      </div>
      <CycleMap
        clouds={clouds}
        mountains={previewMountains}
        sound={performanceSound}
        levels={levels}
        frame={frame}
        engine={engine}
        duration={duration}
      />
      {children}
    </section>
  );
}
function App() {
  const [{ garden, selectedId, history }, dispatch] = useReducer(editSession, null, () =>
    startSession(readGarden(parseGrove(authorGrove))),
  );
  const setGarden = (update) => dispatch({ type: 'settings', update });
  const inspector = useRef(null);
  const map = useRef(null);
  const { trees, levels, bpm, muted, sound, score, mountains, cloudEdits = null } = garden;
  const [selectedMountainId, setSelectedMountainId] = useState(firstMountainId);
  const [soloMountains, setSoloMountains] = useState(false);
  const performanceSound = React.useMemo(() => soloMountains
    ? { ...sound, layers: { ...sound.layers, bass: 0, orchestra: 0, arpeggio: 0 } }
    : sound, [soloMountains, sound]);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedVoice, setVoice] = useState('strings');
  const [tool, setTool] = useState('plant');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const selectedTree = trees.find((tree) => tree.id === selectedId) ?? null;
  const [engine] = useState(() => new LandscapeAudio());
  const effectiveLevels = React.useMemo(
    () => Object.fromEntries(Object.keys(levels).map((id) => [id, muted[id] ? 0 : levels[id]])),
    [levels, muted],
  );
  useEffect(() => {
    engine.update({ trees, bpm, levels: effectiveLevels, sound: performanceSound, score, mountains, cloudEdits });
  }, [engine, trees, bpm, effectiveLevels, performanceSound, score, mountains, cloudEdits]);
  useEffect(() => () => engine.dispose(), [engine]);
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ ...garden, scoreVersion: SCORE_VERSION }));
    } catch {
      setNotice('Браузер недоступен для автосохранения. Кнопка «Сохранить рощу» запишет файл.');
    }
  }, [garden]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 5500);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const audioError = () =>
    setNotice('Не удалось включить звук. Проверьте разрешение звука в браузере и попробуйте ещё раз.');
  async function startPlayback() {
    setBusy(true);
    try {
      setPlaying(await engine.play({ bpm, trees, levels: effectiveLevels, sound: performanceSound, score, mountains, cloudEdits }));
    } catch {
      audioError();
    } finally {
      setBusy(false);
    }
  }
  function playFromBar(bar) {
    if (busy) return;
    engine.seekBar(bar);
    if (!playing) return startPlayback();
  }
  async function togglePlay() {
    if (busy) return;
    if (playing) {
      engine.pause();
      setPlaying(false);
      return;
    }
    await startPlayback();
  }
  function auditionMountain(id) {
    engine.auditionMountain(id).catch(audioError);
  }
  function pickMountain(id) {
    setSelectedMountainId(id);
    auditionMountain(id);
  }
  function moveMountain(id, position) {
    const next = moveSummit(mountains, id, position, score);
    if (next === mountains) return;
    dispatch({ type: 'landscape', changes: { mountains: next } });
    engine.update({ mountains: next });
    setSelectedMountainId(id);
    if (position.y !== undefined) auditionMountain(id);
  }
  function changeMountain(patch) {
    setGarden((prev) => ({
      ...prev,
      mountains: {
        ...prev.mountains,
        [selectedMountainId]: updateMountain(prev.mountains[selectedMountainId], patch),
      },
    }));
  }
  function rewind() {
    engine.reset();
    setPlaying(false);
  }
  const audition = useCallback(
    (id, y, x) => {
      Promise.resolve(engine.audition(id, y, x)).catch(audioError);
    },
    [engine],
  );
  const playCloud = useCallback(async (voice, midi, beat, duration, cloudId) => {
    try {
      const preview = engine.sound.previews[voice];
      const played = await engine.auditionNote(voice, midi, {
        ...preview, beat, duration: duration ?? preview.duration, cloudId,
      });
      if (!played) setNotice('Проба приглушена. Проверьте громкость голоса и настройки пробы в пульте звука.');
    } catch {
      audioError();
    }
  }, [engine]);
  function pickVoice(id) {
    setVoice(id);
    setTool('plant');
    audition(id, 0.5);
  }
  const undo = () => {
    setNotice('');
    dispatch({ type: 'undo' });
  };
  const editClouds = useCallback((cloudEdits) => dispatch({ type: 'landscape', changes: { cloudEdits } }), []);
  function generate(scope) {
    const changes = generateLandscape(garden, scope);
    dispatch({ type: 'landscape', changes });
    if (tool === 'move') setTool('plant');
    setNotice('');
  }
  function plant(x, y) {
    if (trees.length >= 128) {
      setNotice('В долине уже 128 деревьев. Уберите одно, чтобы освободить место.');
      return;
    }
    const tree = prepareTree({ id: crypto.randomUUID(), x, y, voice: selectedVoice });
    dispatch({ type: 'plant', tree });
    audition(tree.voice, tree.y, tree.x);
  }
  function remove(id) {
    dispatch({ type: 'remove', id });
    if (tool === 'move') setTool('plant');
  }
  const selectTree = (id) => dispatch({ type: 'select', id });
  function patchTree(patch) {
    if (selectedId) dispatch({ type: 'patch', id: selectedId, patch });
  }
  function strike(tree, branch) {
    engine.strikeBranch(tree, branch).catch(audioError);
  }
  function reveal(element) {
    element?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  function openInspector() {
    setTool('inspect');
    reveal(inspector.current);
  }
  function inspectTree(tree, branch, expand) {
    selectTree(tree.id);
    strike(tree, branch);
    if (expand) reveal(inspector.current);
  }
  function beginMove() {
    setTool('move');
    requestAnimationFrame(() => {
      const world = map.current?.querySelector('.terrain-world');
      world?.focus({ preventScroll: true });
      reveal(world);
    });
  }
  function placeTree(id, x, y) {
    dispatch({ type: 'patch', id, patch: { x, y } });
    if (tool === 'move') setTool('plant');
  }
  function openGrove(next) {
    engine.reset();
    setPlaying(false);
    setTool('plant');
    setSoloMountains(false);
    dispatch({ type: 'load', garden: next });
    setNotice('Роща открыта. Отмена вернёт предыдущую версию.');
  }
  function adjustTempo(change) {
    setGarden((prev) => ({ ...prev, bpm: Math.max(48, Math.min(150, prev.bpm + change)) }));
  }
  function setLevel(id, level) {
    setGarden((prev) => ({
      ...prev,
      levels: { ...prev.levels, [id]: level },
      muted: { ...prev.muted, [id]: false },
    }));
  }
  function toggleMute(id) {
    setGarden((prev) => ({ ...prev, muted: { ...prev.muted, [id]: !prev.muted[id] } }));
  }
  useEffect(() => {
    function handleKey(e) {
      if (
        dialog ||
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.target.closest('input,select,textarea,[contenteditable="true"]')
      )
        return;
      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ' && !e.shiftKey) {
        if (history.length) {
          e.preventDefault();
          undo();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey) return;
      if (e.code === 'Space' && !e.target.closest('button,a,[role="button"]')) {
        e.preventDefault();
        togglePlay();
      }
      if (/^Digit[1-4]$/.test(e.code)) pickVoice(VOICES[Number(e.code.slice(-1)) - 1].id);
      if (e.code === 'Escape' && tool === 'move') setTool('plant');
      if (e.code === 'KeyE') setTool((t) => (t === 'erase' ? 'plant' : 'erase'));
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });
  return (
    <>
      <header className="mast">
        <div className="wrap mast-inner">
          <a className="brand" href="#instrument" aria-label="Вимузыка, к инструменту">
            <Rings />
            <span>Вимузыка</span>
          </a>
          <nav aria-label="Навигация">
            <a className="current" href="#instrument" aria-current="page">
              Инструмент
            </a>
            <button onClick={() => setDialog('about')}>О проекте</button>
          </nav>
          <button className="keys" onClick={() => setDialog('keys')} aria-label="Горячие клавиши">
            <Icon name="keyboard" size={20} />
            <span>Клавиши</span>
          </button>
        </div>
      </header>
      <main className="wrap" id="instrument">
        <div className="hero">
          <div className="intro">
            <p className="eyebrow">
              <Icon name="wave" size={23} />
              Ландшафтный синтезатор
            </p>
            <h1>
              Партитура <em>гор</em>
            </h1>
            <p className="deck">
              Двигайте горы и деревья. Курсор читает ноты в небе слева направо.{' '}
              <a className="console-shortcut" href="#sound-console">
                Пульт звука ↓
              </a>
            </p>
          </div>
          <div className="transport">
            <div className="tempo" aria-label="Темп композиции">
              <button aria-label="Уменьшить темп" disabled={bpm <= 48} onClick={() => adjustTempo(-2)}>
                <Icon name="minus" size={14} />
              </button>
              <button
                className="tempo-default"
                aria-label="Вернуть темп 80 BPM и длительность 1:30"
                title="Исходный темп · 1:30"
                onClick={() => setGarden((prev) => ({ ...prev, bpm: DEFAULT_BPM }))}
              >
                <b>{bpm}</b> <small>BPM</small>
              </button>
              <button aria-label="Увеличить темп" disabled={bpm >= 150} onClick={() => adjustTempo(2)}>
                <Icon name="plus" size={14} />
              </button>
            </div>
            <div className="play-group">
              <button className="play" disabled={busy} onClick={togglePlay}>
                <Icon name={playing ? 'pause' : 'play'} size={18} />
                {playing ? 'Пауза' : 'Играть'}
              </button>
              <button
                className="square reset"
                aria-label="Остановить и вернуться в начало"
                title="В начало"
                disabled={busy}
                onClick={rewind}
              >
                <Icon name="reset" size={18} />
              </button>
            </div>
          </div>
        </div>
        <div ref={map}>
          <ScorePanel
            engine={engine}
            garden={garden}
            performanceSound={performanceSound}
            soloMountains={soloMountains}
            levels={effectiveLevels}
            generate={generate}
            selectedMountainId={selectedMountainId}
            onSelectMountain={pickMountain}
            onMoveMountain={moveMountain}
            onPlayCloud={playCloud}
            onCloudEdit={editClouds}
            onCloudVoice={setVoice}
            onMessage={setNotice}
            playing={playing}
            plant={plant}
            remove={remove}
            tool={tool}
            setTool={setTool}
            selectedVoice={selectedVoice}
            undo={undo}
            canUndo={history.length > 0}
            selectedId={selectedId}
            inspectTree={inspectTree}
            placeTree={placeTree}
            openInspector={openInspector}
          >
            <MountainEditor
              bpm={bpm}
              settings={mountains}
              solo={soloMountains}
              onSolo={setSoloMountains}
              selectedId={selectedMountainId}
              onChange={changeMountain}
              onSelect={setSelectedMountainId}
              onAudition={auditionMountain}
              octave={sound.voices.bass.octave}
              blockReason={
                !sound.layers.master
                  ? 'Общая громкость на нуле'
                  : !sound.layers.mountains
                    ? 'Слой «Бас гор» приглушён'
                    : !effectiveLevels.bass
                      ? 'Контрабас приглушён'
                      : ''
              }
            />
          </ScorePanel>
        </div>
        <div ref={inspector} id="tree-editor">
          <TreeInspector
            tree={selectedTree}
            trees={trees}
            score={score}
            voiceOctave={selectedTree ? sound.voices[selectedTree.voice].octave : 0}
            manualSilent={
              !sound.layers.master ||
              !sound.layers.manual ||
              (selectedTree && !sound.routes[selectedTree.voice].manual) ||
              (!sound.layers.wood && !sound.layers.tone)
            }
            engine={engine}
            voiceMuted={Boolean(
              selectedTree && (muted[selectedTree.voice] || levels[selectedTree.voice] === 0),
            )}
            onSelect={selectTree}
            onChange={patchTree}
            onRegrow={() => {
              if (selectedTree) patchTree({ seed: regrowTree(selectedTree).seed });
            }}
            onMute={() => {
              if (selectedTree) patchTree({ muted: !selectedTree.muted });
            }}
            onStrike={(branch) => {
              if (selectedTree) strike(selectedTree, branch);
            }}
            onRemove={() => remove(selectedId)}
            onMove={beginMove}
          />
        </div>
        <section className="orchestra" aria-labelledby="voices-heading">
          <div className="orchestra-head">
            <div>
              <p className="eyebrow">
                <span className="small-rule" />
                Тембры
              </p>
              <h2 id="voices-heading">Голоса ландшафта</h2>
            </div>
            <p>Выберите голос для дерева или новой тучи</p>
          </div>
          <div className="voices">
            {VOICES.map((voice) => (
              <VoiceCard
                key={voice.id}
                voice={voice}
                selected={selectedVoice === voice.id}
                level={levels[voice.id]}
                muted={muted[voice.id]}
                onSelect={() => pickVoice(voice.id)}
                onLevel={(level) => setLevel(voice.id, level)}
                onMute={() => toggleMute(voice.id)}
              />
            ))}
          </div>
        </section>
        <SoundConsole
          sound={sound}
          setSound={(update) => setGarden((prev) => ({ ...prev, sound: update(prev.sound) }))}
          score={score}
          setScore={(value) => setGarden((prev) => ({ ...prev, score: value }))}
          levels={effectiveLevels}
          trees={trees}
          audition={audition}
          onPlayBar={playFromBar}
          onPreview={(voice, midi, opts) => engine.auditionNote(voice, midi, opts).catch(audioError)}
        />
      </main>
      <footer className="wrap footer">
        <span>
          Вимузыка <i>×</i> Партитура гор
        </span>
        <GroveFiles garden={garden} onLoad={openGrove} onMessage={setNotice} />
        <span>
          <Icon name="loop" size={14} />
          {TOTAL_BARS} тактов <i>·</i> 4/4 <i>·</i> Ре минор
        </span>
      </footer>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button aria-label="Скрыть сообщение" onClick={() => setNotice('')}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      <HelpDialog mode={dialog} onClose={() => setDialog(null)} />
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
