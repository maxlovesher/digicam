import { printLayout, type BoothLayout, type Paper } from '../lib/booth';
import type { Settings } from '../lib/types';
import { drawThumb } from './thumbs';

export interface Print {
  shots: ImageBitmap[];
  settings: Settings;
  layout: BoothLayout;
  paper: Paper;
  caption: string;
  takenAt: number;
}

/** Draws the finished print: every shot with the look on it, on colored paper, with a caption below. */
export function drawPrint(target: HTMLCanvasElement, { shots, settings, layout, paper, caption, takenAt }: Print): void {
  const { width, height, slots, caption: at } = printLayout(layout, Math.min(shots[0].width, 1200));
  target.width = width;
  target.height = height;
  const ctx = target.getContext('2d')!;
  ctx.fillStyle = paper.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';

  const graded = document.createElement('canvas');
  slots.forEach((slot, i) => {
    if (!shots[i]) return;
    drawThumb(graded, shots[i], settings, takenAt);
    ctx.drawImage(graded, slot.x, slot.y, slot.w, slot.h);
  });

  ctx.fillStyle = paper.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${at.size}px Inter, "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(caption, at.x, at.y, at.maxWidth);
}
