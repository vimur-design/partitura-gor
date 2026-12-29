import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { CloudLight, SkyPrint } from './CloudArt.jsx';
import { cloudKey, cloudPositions, cloudY } from './cloud-score.js';
import { changeCloud, cloudTarget, dragCloud, placeCloud } from './cloud-gestures.js';
import { MAX_ADDED_CLOUDS } from './cloud-data.js';
import { pitchName } from './pitch-name.js';
import { scoreTime, TOTAL_BEATS, VOICES } from './score.js';
import { Icon } from './Artwork.jsx';

function nearest(points, box, event) {
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  let distance = event.pointerType === 'touch' ? 22 : 13;
  let found = null;
  for (const point of points) {
    const d = Math.hypot(point.x * box.width - x, (point.y * box.height - y) * 1.2);
    if (d < distance) {
      distance = d;
      found = point;
    }
  }
  return found;
}

const byId = (points, id) => id && points.find((p) => p.members.some((e) => e.id === id));
const lengthLabel = (duration) => duration.toLocaleString('ru', { maximumFractionDigits: 2 });
const voiceName = (voice) => VOICES.find((v) => v.id === voice).name;

function sourceName(point) {
  if (point.members.length > 1) return 'Унисон × ' + point.members.length;
  return (point.source === 'tree' ? 'Ветвь · ' : '') + voiceName(point.voice);
}

export default memo(function CloudRoll({
  clouds, events, bpm, voice, octave, onPlay, hideCaption, now,
  edits, onEdit, adding, setAdding, onVoice, canAdd, onMessage, soloMountains,
}) {
  const points = useMemo(() => cloudPositions(clouds), [clouds]);
  const roll = useRef(null);
  const gesture = useRef(null);
  const [selectedId, select] = useState(null);
  const [cursorId, setCursor] = useState(null);
  const [focused, setFocused] = useState(false);
  const [hover, setHover] = useState(null);
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    setDraft(null);
    if (adding) {
      select(null);
      roll.current.focus({ preventScroll: true });
    }
  }, [adding]);
  const selected = !adding && byId(points, selectedId);
  const current = selected || byId(points, cursorId) || points[0];
  const active = adding ? draft : draft?.members ? draft : selected;
  const moving = draft?.key;
  const stationary = useMemo(() => moving ? points.filter((p) => p.key !== moving) : points, [points, moving]);
  const chosen = active || (!adding && (byId(points, hover) || (focused && current)));
  const playing = new Map();
  for (const event of events) {
    const { beat, midi } = event;
    playing.set(cloudKey(beat, midi), { ...event, x: beat / TOTAL_BEATS, y: cloudY(midi) });
  }

  function describe(point) {
    return pitchName(point.midi) + ' · ' + scoreTime(point.x, bpm);
  }
  function close() {
    gesture.current = null;
    setDraft(null);
    setHover(null);
    select(null);
    setAdding(false);
    setFocused(false);
  }
  function play(point) {
    onPlay(voice, point.midi - 12 * octave, point.beat, point.duration, point.id);
  }
  function commit(point, target) {
    const next = changeCloud(edits, point, target);
    if (next !== edits) onEdit(next);
    if (!target) close();
    else {
      select(point.id);
      setCursor(point.id);
    }
  }
  function nextCloud(x, y) {
    const note = placeCloud(x, y, voice, octave);
    const midi = note.midi + octave * 12;
    return { ...note, x: note.beat / TOTAL_BEATS, y: cloudY(midi), midi };
  }
  function add(point) {
    if (!canAdd) return onMessage('Этот голос приглушён. Выберите другой голос или проверьте соло и пульт звука.');
    if (Object.keys(edits ?? {}).filter((id) => id.startsWith('a:')).length >= MAX_ADDED_CLOUDS)
      return onMessage('В небе уже ' + MAX_ADDED_CLOUDS + ' добавленных туч.');
    const key = cloudKey(point.beat, point.midi);
    if (points.some((p) => p.key === key && p.members.some((m) => m.voice === voice)))
      return onMessage('Здесь уже есть эта нота выбранного голоса. Поставьте тучу рядом.');
    const id = 'a:' + crypto.randomUUID();
    onEdit({ ...edits, [id]: { beat: point.beat, midi: point.midi - octave * 12, duration: 1, voice } });
    setAdding(false);
    select(id);
    setCursor(id);
    setDraft(null);
    play(point);
  }
  function press(event, resize = false) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    if (resize) event.preventDefault();
    const box = roll.current.getBoundingClientRect();
    const point = resize ? selected : nearest(points, box, event);
    setFocused(false);
    setHover(null);
    if (!point && !adding) return close();
    const { clientX: x, clientY: y, pointerId } = event;
    gesture.current = { x, y, box, point, pointerId, resize, adding, edits };
    roll.current.setPointerCapture(pointerId);
    roll.current.focus({ preventScroll: true });
    setDraft(adding ? nextCloud((x - box.left) / box.width, (y - box.top) / box.height) : point);
  }
  function pointerTarget(event, drag) {
    const { box, x, y, resize, point } = drag;
    if (drag.adding) return nextCloud((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    if ((resize ? Math.abs(dx) : Math.max(Math.abs(dx), Math.abs(dy))) < 3) return point;
    return dragCloud(point, dx, dy, box.width, box.height, resize);
  }
  function move(event) {
    const drag = gesture.current;
    if (drag) {
      if (drag.pointerId === event.pointerId) setDraft(pointerTarget(event, drag));
    } else if (event.pointerType !== 'touch') {
      const box = roll.current.getBoundingClientRect();
      setFocused(false);
      if (adding) setDraft(nextCloud((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height));
      else setHover(nearest(points, box, event)?.id ?? null);
    }
  }
  function release(event) {
    const drag = gesture.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    gesture.current = null;
    setDraft(null);
    if (drag.edits !== edits || drag.adding !== adding) return;
    const target = pointerTarget(event, drag);
    if (adding) return add(target);
    commit(drag.point, target);
    if (target === drag.point && !drag.resize) play(target);
  }
  function cancelDrag() {
    gesture.current = null;
    setDraft(null);
  }
  function keyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if (key === 'Escape') {
      event.preventDefault();
      return close();
    }
    if (gesture.current) return;
    if (adding) {
      const point = draft ?? nextCloud(0.5, 0.5);
      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        if (!event.repeat) add(point);
      } else if (key.startsWith('Arrow')) {
        event.preventDefault();
        const beat = point.beat + (key === 'ArrowRight' ? 0.5 : key === 'ArrowLeft' ? -0.5 : 0);
        const midi = point.midi + (key === 'ArrowUp' ? 1 : key === 'ArrowDown' ? -1 : 0);
        setDraft(nextCloud(beat / TOTAL_BEATS, cloudY(midi)));
      }
      return;
    }
    if (!current) return;
    if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      if (selected && !event.repeat) commit(selected, null);
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (!event.repeat) {
        select(current.id);
        play(current);
      }
      return;
    }
    if (key === 'Home' || key === 'End' || key.startsWith('Arrow')) {
      event.preventDefault();
      const direction = key === 'ArrowRight' || key === 'ArrowUp' ? 1 : -1;
      if (selected && key.startsWith('Arrow')) {
        const change = key === 'ArrowUp' || key === 'ArrowDown' ? { midi: selected.midi + direction }
          : event.shiftKey ? { duration: selected.duration + direction * 0.25 }
            : { beat: selected.beat + direction * 0.5 };
        commit(selected, cloudTarget(selected, change));
      } else {
        select(null);
        setFocused(true);
        setHover(null);
        const i = key === 'Home' ? 0 : key === 'End' ? points.length - 1 : points.indexOf(current) + direction;
        setCursor(points[Math.max(0, Math.min(i, points.length - 1))].id);
      }
    }
  }
  const caption = chosen ? describe(chosen) : adding ? 'Выберите место в небе'
    : now || (soloMountains ? 'Соло гор · следите за склонами'
      : points.length ? 'Тяните тучу по высоте и времени' : 'Добавьте тучу в небо');
  return (
    <>
      {!hideCaption && <div className="cloud-caption" title={caption}>{caption}</div>}
      <div
        className="cloud-roll"
        ref={roll}
        role="slider"
        tabIndex={points.length || adding ? 0 : -1}
        aria-label="Ноты туч по времени"
        aria-description="Стрелки выбирают тучу. Enter играет и выделяет. Стрелки двигают выделенную тучу, Shift со стрелками влево и вправо меняет длину. Delete удаляет, Escape снимает выделение."
        aria-valuemin={1}
        aria-valuemax={Math.max(1, points.length)}
        aria-valuenow={Math.max(1, points.indexOf(current) + 1)}
        aria-valuetext={active ? describe(active) : current ? describe(current) : 'Нет нот'}
        aria-disabled={!points.length && !adding}
        onFocus={(event) => setFocused(event.currentTarget.matches(':focus-visible'))}
        onBlur={() => setFocused(false)}
        onKeyDown={keyDown}
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
        onPointerLeave={() => { setHover(null); if (!gesture.current) setDraft(null); }}
        style={{ cursor: adding ? 'crosshair' : draft ? (gesture.current?.resize ? 'ew-resize' : 'grabbing') : hover ? 'grab' : 'default' }}
      >
        <SkyPrint points={stationary} />
        {chosen && <CloudLight point={chosen} selected />}
        {[...playing].map(([key, event]) => <CloudLight key={key} point={event} />)}
      </div>
      {active && !adding && (
        <div className="cloud-grip-area">
          <div className={'cloud-length' + (active.x > 0.8 ? ' reverse' : '')}
            style={{ left: active.x * 100 + '%', top: active.y * 100 + '%',
              width: 'calc(18px + ' + 100 * active.duration / TOTAL_BEATS + '%)' }}>
            <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
              <path fill={active.storm ? '#42545c' : '#899c9a'}
                d="M0 8 Q10 1 23 4 Q30 0 41 4 Q55 2 64 6 Q83 4 100 9 Q69 12 0 9Z" />
            </svg>
            <button type="button" tabIndex={-1} aria-label="Изменить ширину тучи"
              title="Потяните за край, чтобы изменить длительность"
              onPointerDown={(event) => press(event, true)} />
          </div>
        </div>
      )}
      {(adding || active) && (
        <div className="cloud-editor" onKeyDown={(event) => { if (event.key === 'Escape') close(); }}>
          {adding ? (
            <>
              <span>Поставьте тучу в небе</span>
              <select value={voice} aria-label="Голос новой тучи" onChange={(e) => onVoice(e.target.value)}>
                {VOICES.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </>
          ) : (
            <>
              <span className="cloud-source">{sourceName(active)}</span>
              <div className="cloud-duration">
                <button type="button" aria-label="Укоротить ноту" disabled={active.duration <= 0.05}
                  onClick={() => commit(active, cloudTarget(active, { duration: active.duration - 0.25 }))}>
                  <Icon name="minus" size={14} />
                </button>
                <span title="Длительность в долях">{lengthLabel(active.duration)} дол.</span>
                <button type="button" aria-label="Удлинить ноту" disabled={active.duration >= 16}
                  onClick={() => commit(active, cloudTarget(active, { duration: active.duration + 0.25 }))}>
                  <Icon name="plus" size={14} />
                </button>
              </div>
              <button type="button" className="cloud-delete" aria-label="Удалить тучу"
                onClick={() => commit(active, null)}><Icon name="erase" size={15} />Удалить</button>
            </>
          )}
          <button type="button" className="cloud-done" onClick={close}>{adding ? 'Отмена' : 'Готово'}</button>
        </div>
      )}
    </>
  );
});
