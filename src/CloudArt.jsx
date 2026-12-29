import React, { memo, useId, useLayoutEffect, useRef } from 'react';
import { CLOUD_KEYS, pitchClass, pitchName } from './pitch-name.js';
import { TOTAL_BEATS } from './score.js';

const banks = [
  'M6 45 Q9 40 22 39 Q23 30 36 32 Q38 21 53 22 C59 4 84 5 91 24 Q106 20 110 32 Q122 30 126 40 L139 44 Q122 47 105 46 L81 49 56 47 34 48Z',
  'M4 44 Q9 40 18 40 Q26 28 39 31 Q41 22 55 24 Q64 14 75 19 C84 3 107 12 109 30 Q122 29 124 38 L141 45 111 46 94 49 74 47 56 49 34 46Z',
  'M4 46 Q10 41 19 41 Q22 34 32 34 Q35 23 48 28 Q54 12 73 17 C79 14 96 17 98 29 Q110 24 115 36 Q126 33 130 42 L139 45 118 46 98 48 73 47 49 50 30 47Z',
  'M5 44 L16 39 Q16 31 30 31 Q32 19 45 21 C51 7 73 2 82 19 Q97 15 100 29 Q116 25 122 38 Q131 37 140 45 L123 46 102 49 72 48 58 51 35 48Z',
];

export const Cloud = memo(function Cloud({ pitch, storm, onset }) {
  const clip = useId();
  const outline = banks[(pitch * 3 + Math.floor(pitch / 4)) % banks.length];
  return (
    <svg viewBox="0 0 144 60" aria-hidden="true" focusable="false">
      <defs><clipPath id={clip}><path d={outline} /></clipPath></defs>
      <g transform={pitch % 3 === 0 ? 'translate(144) scale(-1 1)' : undefined}>
        <path className="cloud-edge" d={outline} />
        <g clipPath={`url(#${clip})`}>
          <path fill="var(--cloud-light)" d={outline} />
          <path fill="var(--cloud-mid)" d="M4 44 Q25 39 31 33 Q37 30 44 35 Q52 21 69 27 Q76 14 92 22 L124 22 144 54H0Z" />
          <path fill="var(--cloud-low)" d="M0 46 L40 41 Q48 36 61 39 Q64 32 81 35 Q85 26 101 31 Q116 28 123 39 L144 46V57H0Z" />
          <path fill="none" stroke="var(--cloud-light)" strokeWidth="1.1" opacity=".72"
            d="M23 34h29m-5-4h18m-11 7h34m-57 6h23m17-3h44m-12 3h36m-55-9h18m10 3h17m-68 8h27m-6-21h31" />
          <path fill="none" stroke="var(--cloud-low)" opacity=".55"
            d="M25 32h13m13-8h8m16-4h24m-26 8h25m-86 9h31m-10 3h31m-6-7h14m16-7h14" />
        </g>
        <path fill="none" stroke="var(--cloud-low)" strokeWidth="1.15" opacity=".7"
          d="M0 45h36m72-1h36m-119 5h36m10 3h29m-7-4h25" />
      </g>
      {storm && <path className="cloud-rain" d="M48 50l-5 9m16-8-8 15m17-14-3 6m22-7-7 13m19-14-5 9" />}
      {storm
        ? <path key={onset} className="cloud-lightning" d="M75 43 62 60h10l-5 14 19-22H75l8-9Z" />
        : <path key={onset} className="cloud-rays" d="M55 52l-6 8m14-7-3 12m12-11v14m9-15 3 12m5-13 6 8" />}
    </svg>
  );
});

function paintScore(canvas, points) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  const shapes = [
    new Path2D('M4 45Q1 30 27 30Q30 15 55 20C68 1 107 6 110 27Q137 25 140 44Q113 51 79 48T4 45Z'),
    new Path2D('M3 44Q8 27 27 28C32 6 74 3 84 22Q109 12 118 32Q138 32 141 45Q116 49 75 48T3 44Z'),
  ];
  const wash = new Path2D('M0 44Q19 32 46 37Q61 23 89 34Q115 30 144 44V56H0Z');
  const size = Math.min(1.45, Math.max(0.76, w / 900));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const { x, y, duration, storm } of points) {
    ctx.fillStyle = storm ? '#394951a3' : '#687a7b78';
    ctx.fillRect(x * w, y * h, w * duration / TOTAL_BEATS, 0.9);
  }
  for (const point of points) {
    const { x, y, velocity, duration, storm, midi, beat, resized } = point;
    const shape = shapes[Math.abs(midi + Math.round(beat * 2)) % shapes.length];
    const length = w * duration / TOTAL_BEATS;
    const width = Math.min(26 * size, 11 * size + length * 0.65);
    const height = size * (9 + 4 * Math.sqrt(velocity));
    const left = Math.min(w - width, Math.max(0, x * w - width / 2));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (resized && length > width / 2) {
      ctx.save();
      ctx.translate(x * w, y * h - height / 3);
      ctx.scale(length / 144, height / 90);
      ctx.fillStyle = storm ? '#485962a0' : '#94a3a48c';
      ctx.fill(shape);
      ctx.restore();
    }
    ctx.translate(left, y * h - height / 2);
    ctx.scale(width / 144, height / 60);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#fff8d99c';
    ctx.stroke(shape);
    ctx.fillStyle = storm ? '#485962' : '#a5b0af';
    ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    ctx.fillStyle = storm ? '#2c3b43' : '#849596';
    ctx.fill(wash);
    ctx.fillStyle = storm ? '#879598' : '#c9d0c7';
    ctx.fillRect(23, 38, 45, 3);
    ctx.fillRect(74, 31, 38, 3);
    ctx.restore();
  }
}

export const SkyPrint = memo(function SkyPrint({ points }) {
  const canvas = useRef(null);
  useLayoutEffect(() => {
    const draw = () => paintScore(canvas.current, points);
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, [points]);
  return <canvas ref={canvas} aria-hidden="true" />;
});

export function CloudLight({ point, selected = false }) {
  const pitch = pitchClass(point.midi);
  const storm = CLOUD_KEYS[pitch].storm;
  return (
    <div
      className={'cloud-key cloud-light' + (storm ? ' storm' : '')}
      style={{ '--at': point.x * 100 + '%', top: point.y * 100 + '%' }}
      data-sounding={selected ? undefined : pitchName(point.midi)}
      data-selected={selected || undefined}
      aria-hidden="true"
    >
      <Cloud pitch={pitch} storm={storm} onset={point.time} />
      <i />
    </div>
  );
}
