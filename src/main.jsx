import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LandscapeAudio } from './audio.js';
import { DEFAULT_BPM, TOTAL_BARS, TOTAL_BEATS, SECTIONS, VOICES } from './score.js';
import Landscape from './Landscape.jsx';
import { Icon, Rings, TreeSpecimen } from './Artwork.jsx';
import { readGarden, SCORE_VERSION, STORE_KEY, VOICE_META } from './garden.js';
import { prepareTree, regrowTree } from './branches.js';
import { startSession, editSession } from './grove-session.js';
import TreeInspector from './TreeInspector.jsx';
import GroveFiles from './GroveFiles.jsx';
import SoundConsole from './SoundConsole.jsx';
import { MountainEditor, firstMountainId } from './MountainEditor.jsx';
import './style.css';

const EMPTY_FRAME = { progress: 0, sectionIndex: 0, bar: 1, bass: 0 };
const MOUNTAIN_MOTION_KEY = 'vimuzyka:partitura-gor:mountain-motion';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
function readMountainMotion() {
  try {
    const saved = localStorage.getItem(MOUNTAIN_MOTION_KEY);
    if (saved !== null && /^(100|[1-9]?\d)$/.test(saved)) return Number(saved);
  } catch {
  }
  return 45;
}
const formatNumber = (n) => String(n).padStart(2, '0');
function clockTime(seconds) {
  return `${Math.floor(seconds / 60)}:${formatNumber(Math.floor(seconds % 60))}`;
}
const sectionGrid = SECTIONS.map((s) => `minmax(0, ${s.endBar - s.startBar + 1}fr)`).join(' ');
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
    ['1 – 4', 'Выбрать голос для посадки'],
    ['E', 'Включить или выключить ластик'],
    ['Стрелки · Enter', 'На лугу выбрать место и посадить дерево'],
    ['Ctrl / ⌘ Z', 'Отменить изменение рощи'],
    ['← → · Enter', 'В кроне выбрать ветвь и сыграть'],
    ['Esc', 'Отменить выбор места для пересадки'],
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
            Это пьеса для четырёх голосов, записанная в виде ландшафта. Курсор проходит долину слева направо.
            На каждой вершине курсор играет басовую ноту, а деревья подсказывают оркестру, где вступить.
            Нажмите метку горы и выберите её ноту, длительность и громкость в панели «Бас гор». Ползунок
            «Движение гор» меняет размах покачивания вершин.
          </p>
          <p>
            Выберите голос и посадите его на лугу. Положение по горизонтали задаёт момент вступления, глубина
            посадки влияет на регистр струнных, флейты и арфы. Уберите деревья на участке, чтобы услышать, как
            музыка затихает.
          </p>
          <p>
            У каждого дерева свой аккорд в ре миноре. Курсор проходит по кроне и играет её ноты по очереди.
            Кнопка «Ветви» показывает аккорд и порядок нот. Касанием можно сыграть отдельную ветвь даже на
            паузе. Пересадите дерево в другое место, чтобы подобрать ему другую гармонию.
          </p>
          <p>
            При 80 BPM пьеса длится 1 минуту 30 секунд. Во вступлении слышны редкие звуки, в развитии
            появляется пульс, кульминация собирает плотный ансамбль, а кода возвращает длинные ноты и тишину.
            Нажмите название части, чтобы перейти к ней. Чтобы изменить гармонию оркестра, откройте «Пульт
            звука», выберите «Партитура», затем такт и его аккорд.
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
function ScorePanel({
  engine,
  mountains,
  selectedMountainId,
  onSelectMountain,
  children,
  playing,
  trees,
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
  bpm,
}) {
  const [frame, setFrame] = useState(EMPTY_FRAME);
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
    } catch {
    }
  }
  const duration = (TOTAL_BEATS * 60) / bpm;
  useEffect(() => {
    engine.update({ onFrame: setFrame });
  }, [engine]);
  return (
    <section className="score" aria-label="Интерактивная партитура">
      <div className="scene">
        <Landscape
          mountains={mountains}
          selectedMountainId={selectedMountainId}
          onSelectMountain={onSelectMountain}
          trees={trees}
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
        <div className="scene-top">
          <div className="map-label">
            <Icon name="frame" size={15} />
            {tool === 'move' ? 'Укажите новое место' : tool === 'inspect' ? 'Выберите дерево' : 'Панорама'}
          </div>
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
        <div className="scene-bottom">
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
      <div className="score-navigation">
        <div className="timeline">
          <div className="sequence-label">
            <Icon name="loop" size={16} />
            <span>Форма цикла</span>
          </div>
          <div
            className="parts"
            style={{ '--section-grid': sectionGrid }}
            role="group"
            aria-label="Перейти к части композиции"
          >
            {SECTIONS.map((section, i) => {
              const current = frame.sectionIndex === i;
              const offset = section.startBar - 1;
              const fraction = (frame.progress * TOTAL_BARS - offset) / (section.endBar - offset);
              return (
                <button
                  key={section.name}
                  onClick={() => engine.seek(i)}
                  className={current ? 'active-part' : ''}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`Перейти к части ${section.name}`}
                  title={`${section.name} · ${clockTime(Math.round((offset * duration) / TOTAL_BARS))}`}
                >
                  <span className="part-title">
                    <i />
                    {section.name}
                  </span>
                  <span className="part-line">
                    <span style={{ width: `${Math.max(0, Math.min(100, fraction * 100))}%` }} />
                  </span>
                  <span className="bar-range">
                    {formatNumber(section.startBar)} — {formatNumber(section.endBar)}
                  </span>
                </button>
              );
            })}
          </div>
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
      {children}
    </section>
  );
}
function App() {
  const [{ garden, selectedId, history }, dispatch] = useReducer(editSession, null, () =>
    startSession(readGarden()),
  );
  const setGarden = (update) => dispatch({ type: 'settings', update });
  const inspector = useRef(null);
  const map = useRef(null);
  const { trees, levels, bpm, muted, sound, score, mountains } = garden;
  const [selectedMountainId, setSelectedMountainId] = useState(firstMountainId);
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
    engine.update({ trees, bpm, levels: effectiveLevels, sound, score, mountains });
  }, [engine, trees, bpm, effectiveLevels, sound, score, mountains]);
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
      setPlaying(await engine.play({ bpm, trees, levels: effectiveLevels, sound, score, mountains }));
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
  function changeMountain(patch) {
    setGarden((prev) => ({
      ...prev,
      mountains: {
        ...prev.mountains,
        [selectedMountainId]: { ...prev.mountains[selectedMountainId], ...patch },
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
  function pickVoice(id) {
    setVoice(id);
    setTool('plant');
    audition(id, 0.5);
  }
  const undo = () => dispatch({ type: 'undo' });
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
              Нажмите на вершину, чтобы сыграть бас, или посадите на лугу звучащее дерево.{' '}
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
            mountains={mountains}
            selectedMountainId={selectedMountainId}
            onSelectMountain={pickMountain}
            bpm={bpm}
            playing={playing}
            trees={trees}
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
              settings={mountains}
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
            <p>Выберите голос для посадки</p>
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
