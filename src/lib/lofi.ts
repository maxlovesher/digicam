import type { Settings } from './types';

export type Lofi = Settings['lofi'];

export const LOFI_CONTROLS = [
  { key: 'vhs', label: 'VHS', hint: 'Wobbly tape, bleeding color, tracking lines' },
  { key: 'glitch', label: 'Glitch', hint: 'Slices jump sideways and colors split' },
  { key: 'pixel', label: 'Pixels', hint: 'Big square pixels' },
  { key: 'mush', label: 'Smudge', hint: 'A cheap phone chip: smeary, with chunky colored specks' },
  { key: 'crush', label: 'Crush', hint: 'Saved and re-uploaded a hundred times' },
  { key: 'scan', label: 'Scanlines', hint: 'An old TV screen' },
  { key: 'fisheye', label: 'Fisheye', hint: 'Bulging skate-video lens' },
  { key: 'leak', label: 'Light leak', hint: 'Orange light through a cracked film door' },
  { key: 'smear', label: 'Light streaks', hint: 'Bright lights draw a white line up and down, like old digicam sensors' },
  { key: 'trails', label: 'Trails', hint: 'Moving things leave a ghost. Videos and the live camera only' },
  { key: 'choppy', label: 'Choppy', hint: 'Drops frames. Videos and the live camera only' },
  { key: 'comb', label: 'Combing', hint: 'Moving edges split into lines, like tape camcorders. Videos and the live camera only' },
  { key: 'paletteAmount', label: 'Color map', hint: 'Swaps every color for a new set' },
] as const;

/** Five colors from dark to bright. `steps` uses only those five, with a dot pattern in between. */
export const PALETTES = [
  { id: 'pocket', label: 'Pocket', steps: true, stops: ['#0f2f12', '#285425', '#55803a', '#8fae2c', '#c6d85a'] },
  { id: 'night', label: 'Night vision', steps: false, stops: ['#010a03', '#06401a', '#1fa544', '#8ff59a', '#f0fff0'] },
  { id: 'thermal', label: 'Thermal', steps: false, stops: ['#06003a', '#6a0fa8', '#e2234f', '#ff9d1c', '#fffbd0'] },
  { id: 'acid', label: 'Acid', steps: false, stops: ['#14005c', '#b700d6', '#ff2f7d', '#ffc52e', '#4dffd2'] },
  { id: 'infra', label: 'Infrared', steps: false, stops: ['#1c0512', '#8a1240', '#ea4a80', '#ffb5c8', '#fff7f3'] },
  { id: 'cctv', label: 'CCTV', steps: false, stops: ['#07090a', '#2c3431', '#76827c', '#c2ccc5', '#f4f8f3'] },
] as const;
export type Palette = (typeof PALETTES)[number];

/** Unknown ids (e.g. from an imported file) fall back to the first palette. */
export const paletteOf = (id: string | null): Palette => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** The palette as 15 numbers, 0..1. */
export const paletteRgb = (p: Palette): number[] =>
  p.stops.flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255));

const unit = (v: number) => Math.min(1, Math.max(0, v / 100));

/** Pictures per second at a Choppy setting, from 20 down to 4. */
export const choppyFps = (choppy: number): number => Math.round(20 - 16 * unit(choppy));

/** How much of the last picture stays after `dt` seconds. Depends on time, so 30 and 60 fps videos match. */
export const trailKeep = (trails: number, dt: number): number => (trails > 0 ? Math.pow(unit(trails) * 0.93, dt * 30) : 0);
