/** 16×16 line icons. Each value is one SVG path, drawn with a stroke. */
const PATHS = {
  looks: 'M5 3.5h8.5V12H5zM5 5.5H2.5v7.8H11V12',
  shutter: 'M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  flash: 'M9.2 1.8L3.8 9H8l-1.2 5.2L12.2 7H8z',
  flip: 'M13 6.5A5.2 5.2 0 0 0 3.6 5M3 9.5A5.2 5.2 0 0 0 12.4 11M3.4 2.2V5h2.8M12.6 13.8V11H9.8',
  sun: 'M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6M8 1.4v1.4M8 13.2v1.4M1.4 8h1.4M13.2 8h1.4M3.3 3.3l1 1M11.7 11.7l1 1M12.7 3.3l-1 1M4.3 11.7l-1 1',
  color: 'M8 1.8C5.6 4.8 4 7 4 9.4a4 4 0 0 0 8 0C12 7 10.4 4.8 8 1.8M8 11.4a2 2 0 0 0 2-2',
  glitch: 'M4 3.2h9M2 6.4h8M12 6.4h2M2 9.6h2.5M6.5 9.6H14M4 12.8h7',
  effects: 'M6.5 2.2l1.2 3.4 3.4 1.2-3.4 1.2-1.2 3.4-1.2-3.4L1.9 6.8l3.4-1.2zM12.3 10l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z',
  booth: 'M4.5 1.8h7v12.4h-7zM6.3 3.6h3.4v2.2H6.3zM6.3 7.2h3.4v2.2H6.3zM6.3 10.8h3.4',
  undo: 'M5.5 3L2.5 6l3 3M2.5 6h7a3.8 3.8 0 0 1 0 7.5H6',
  redo: 'M10.5 3l3 3-3 3M13.5 6h-7a3.8 3.8 0 0 0 0 7.5H10',
  export: 'M8 10V2M5 4.8L8 1.8l3 3M2.5 9.5v4h11v-4',
  add: 'M8 3v10M3 8h10',
  check: 'M3 8.5l3.2 3.2L13 4.8',
  import: 'M8 2v8M5 7.2l3 3 3-3M2.5 9.5v4h11v-4',
  close: 'M4 4l8 8M12 4l-8 8',
  more: 'M3.2 8h.1M8 8h.1M12.7 8h.1',
  chevron: 'M6 4l4 4-4 4',
  play: 'M5 3l8 5-8 5z',
  pause: 'M5.5 3v10M10.5 3v10',
  sound: 'M2.5 6v4H5l3 2.6V3.4L5 6zM10.4 6a3 3 0 0 1 0 4M12.2 4.2a5.4 5.4 0 0 1 0 7.6',
  mute: 'M2.5 6v4H5l3 2.6V3.4L5 6zM10.8 6.3l3.4 3.4M14.2 6.3l-3.4 3.4',
  split: 'M2 3h12v10H2zM8 1.5v13',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 16 16" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
