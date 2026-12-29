import React from 'react';

const symbols = {
  shuffle: <path d="M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2.3 0 4-1.8 5.5-4M13.5 10C15 7.7 16.4 6 18 6h3m-3-3 3 3-3 3" />,
  ridge: <path d="m2 19 6-11 4 7M10 12l5-9 8 16H2m10-10 3 1 2-2" />,
  play: <path d="m8 4 12 8-12 8z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <path d="M7 5h4v14H7zm7 0h4v14h-4z" fill="currentColor" stroke="none" />
    </>
  ),
  reset: (
    <>
      <path d="M4.5 4.5v6h6M5 10a7.7 7.7 0 1 1 .6 6.8" />
    </>
  ),
  sound: (
    <>
      <path d="M3 9h4l5-4v14l-5-4H3zM15.5 8a5.5 5.5 0 0 1 0 8m2-11a9.4 9.4 0 0 1 0 14" />
    </>
  ),
  mute: (
    <>
      <path d="M3 9h4l5-4v14l-5-4H3zM16 9l5 6m0-6-5 6" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="3" />
      <path d="M6 9h.3m3.5 0h.3m3.5 0h.3m3.5 0h.3M6 12h.3m3.5 0h.3m3.5 0h.3m3.5 0h.3M8 15h8" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  plant: (
    <>
      <path d="M12 21v-9M12 15C5 15 3 11 3 7c6 0 9 3 9 8Zm0-3c0-5 3-8 9-8 0 5-4 9-9 9" />
    </>
  ),
  erase: (
    <>
      <path d="m4 12 8-8a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-8 8H9l-5-5a2 2 0 0 1 0-3ZM9 8l8 8M12 20h9" />
    </>
  ),
  branches: <path d="M11 21v-8l-6-4m6 7 7-6m-7 3 1-9m5 7 3-1m-13 .3L6 6" />,
  save: <path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5" />,
  open: <path d="M3 7V5h6l2 3h9v2M3 19l2-8h16l-2 8Z" />,
  undo: (
    <>
      <path d="m8 5-5 5 5 5m-5-5h10a6 6 0 0 1 6 6v2" />
    </>
  ),
  tree: (
    <>
      <path d="m12 2 5 7h-2l5 7H4l5-7H7l5-7ZM12 16v5" />
    </>
  ),
  wave: <path d="M1 12h3l2-5 3 10 3-14 3 18 3-13 2 4h3" />,
  frame: (
    <>
      <path d="M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5" />
      <circle cx="12" cy="12" r="2" />
    </>
  ),
  notes: (
    <>
      <path d="M3 7h18M3 12h18M3 17h18" />
      <circle cx="8" cy="7" r="2" fill="currentColor" />
      <circle cx="15" cy="12" r="2" fill="currentColor" />
      <circle cx="10" cy="17" r="2" fill="currentColor" />
    </>
  ),
  loop: (
    <>
      <path d="M4 10V9a4 4 0 0 1 4-4h11l-3-3m3 3-3 3M20 14v1a4 4 0 0 1-4 4H5l3 3m-3-3 3-3" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6m0-10v.2" />
    </>
  ),
};
export function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {symbols[name]}
    </svg>
  );
}
export function Rings() {
  return (
    <svg className="rings" width="38" height="36" viewBox="0 0 41 39" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.8" fill="none">
        <path d="M3 25C1 20 8 5 15 3s16 2 19 7 6 12 3 17-11 8-16 9S6 33 3 25Z" />
        <path d="M7 24c-1-4 5-15 10-17s12 2 15 7 3 9 1 12-9 6-13 6-11-4-13-8Z" />
        <path d="M11 23c0-3 4-12 8-12s9 2 11 7 0 8-4 9-12 2-15-4Z" />
        <path d="M16 21c0-2 2-6 5-6s6 3 5 6-3 3-5 3-5-1-5-3Z" />
      </g>
    </svg>
  );
}
export function TreeSpecimen({ voice }) {
  const ink = '#314938';
  return (
    <svg viewBox="0 0 62 65" width="51" height="55" fill="none" aria-hidden="true">
      <g stroke={ink} strokeLinejoin="round" strokeLinecap="round" strokeWidth="1.2">
        {voice === 'bass' && (
          <>
            <path
              fill="#5b7756"
              d="M30 3 20 21l5-2-10 14 6-1L9 48l11-2-6 5q16 5 35-1l-9-8 9 2-12-15 6 2-10-14 4 1Z"
            />
            <path d="M30 9v51m0-14-13-2m13-4 12-3m-12-3-9-3m9-5 6-3m-6 25 8-2m-8-27-4-1M29 60h5" />
          </>
        )}
        {voice === 'strings' && (
          <>
            <path
              fill="#91a16c"
              d="M11 39C3 37 5 29 10 25c-3-8 4-13 11-13 1-10 16-11 21-2 9-2 15 6 12 14 9 5 6 15-1 17-3 7-12 7-18 4-10 7-23 3-24-6Z"
            />
            <path d="m29 60 2-25m0 11-13-11-5-2m9 6-1-10m10 10 6-17m-5 27 14-12 5-1m-10 5 2-10M27 60h8" />
          </>
        )}
        {voice === 'flute' && (
          <>
            <path
              fill="#82a3a0"
              d="M31 2c-4 4-4 7-7 10-3 3-2 7-5 11-5 10-5 23 3 27 12 7 23-1 24-12 0-6-3-13-5-18S36 8 31 2Z"
            />
            <path d="M31 10v50m0-29 6-10m-6 17-7-9m7 16 9-10m-9 14-10-7m10-16-4-8M28 60h7" />
          </>
        )}
        {voice === 'harp' && (
          <>
            <path
              fill="#c99a62"
              d="m30 2 7 10 4-1 1 8 8 4-2 6 6 7-8 8-8 2-6 6-7-5-10-2-5-9 6-8-2-5 9-7 1-7 4 2Z"
            />
            <path d="m30 11 1 49m0-9L19 37l-4-2m16 8 12-10m-12 3-7-8m7 2 5-9m-5 28 10-7M28 60h7" />
          </>
        )}
      </g>
    </svg>
  );
}
