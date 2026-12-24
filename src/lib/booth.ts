export const BOOTH_LAYOUTS = [
  { id: 'strip', label: 'Strip', shots: 4, columns: 1 },
  { id: 'grid', label: 'Grid', shots: 4, columns: 2 },
  { id: 'single', label: 'Single', shots: 1, columns: 1 },
] as const;
export type BoothLayout = (typeof BOOTH_LAYOUTS)[number];

export const PAPERS = [
  { id: 'white', label: 'White', paper: '#f7f5f0', ink: '#1a1a1a' },
  { id: 'black', label: 'Black', paper: '#141414', ink: '#f2f0ea' },
  { id: 'pink', label: 'Pink', paper: '#f3c3d1', ink: '#4a1f2d' },
  { id: 'blue', label: 'Blue', paper: '#b9d2e8', ink: '#1d3348' },
] as const;
export type Paper = (typeof PAPERS)[number];

/** Every shot is cut to 4:3, whatever shape the camera's picture is. */
export const SHOT_RATIO = 4 / 3;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The largest centered 4:3 part of a picture. */
export function cropToShot(width: number, height: number): Rect {
  const w = Math.min(width, Math.floor(height * SHOT_RATIO));
  const h = Math.min(height, Math.floor(width / SHOT_RATIO));
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h };
}

/** Where the shots and the caption go on the paper, in pixels. */
export function printLayout(layout: BoothLayout, shotWidth: number) {
  const w = Math.round(shotWidth);
  const h = Math.round(w / SHOT_RATIO);
  const edge = Math.round(w * 0.06);
  const gap = Math.round(w * 0.035);
  const footer = Math.round(w * 0.2);
  const rows = layout.shots / layout.columns;
  const slots: Rect[] = Array.from({ length: layout.shots }, (_, i) => ({
    x: edge + (i % layout.columns) * (w + gap),
    y: edge + Math.floor(i / layout.columns) * (h + gap),
    w,
    h,
  }));
  const width = edge * 2 + w * layout.columns + gap * (layout.columns - 1);
  const bottom = edge + h * rows + gap * (rows - 1);
  return { width, height: bottom + footer, slots, caption: { x: width / 2, y: bottom + footer / 2, size: Math.round(w * 0.075), maxWidth: width - edge * 2 } };
}
