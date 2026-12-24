/** Height of the characters, and the room left around them for the glow, in texture pixels. */
const CAP = 96;
const PAD = 28;

/** Texture height ÷ character height, so the renderer can size the stamp by its characters. */
export const STAMP_SCALE = (CAP + PAD * 2) / CAP;

// Seven-segment digits: a = top, b/c = right, d = bottom, e/f = left, g = middle.
const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
};
const W = CAP * 0.54;
const T = CAP * 0.13; // segment thickness
const ADVANCE: Record<string, number> = { ' ': CAP * 0.42, "'": CAP * 0.26, '.': CAP * 0.26, ':': CAP * 0.3, '/': CAP * 0.5 };

function drawDigit(ctx: CanvasRenderingContext2D, x: number, y: number, on: string) {
  const mid = CAP / 2;
  const gap = CAP * 0.018;
  /** One bar with pointed ends, from (x0, y0) to (x1, y1). */
  const bar = (x0: number, y0: number, x1: number, y1: number) => {
    const h = T / 2;
    ctx.beginPath();
    if (y0 === y1) {
      ctx.moveTo(x0 + gap, y0);
      ctx.lineTo(x0 + gap + h, y0 - h);
      ctx.lineTo(x1 - gap - h, y0 - h);
      ctx.lineTo(x1 - gap, y0);
      ctx.lineTo(x1 - gap - h, y0 + h);
      ctx.lineTo(x0 + gap + h, y0 + h);
    } else {
      ctx.moveTo(x0, y0 + gap);
      ctx.lineTo(x0 + h, y0 + gap + h);
      ctx.lineTo(x0 + h, y1 - gap - h);
      ctx.lineTo(x0, y1 - gap);
      ctx.lineTo(x0 - h, y1 - gap - h);
      ctx.lineTo(x0 - h, y0 + gap + h);
    }
    ctx.fill();
  };
  const l = x + T / 2;
  const r = x + W - T / 2;
  const t = y + T / 2;
  const m = y + mid;
  const b = y + CAP - T / 2;
  const bars: Record<string, [number, number, number, number]> = {
    a: [l, t, r, t], b: [r, t, r, m], c: [r, m, r, b], d: [l, b, r, b], e: [l, m, l, b], f: [l, t, l, m], g: [l, m, r, m],
  };
  for (const s of on) bar(...bars[s]);
}

function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, ch: string) {
  const sq = (cy: number) => ctx.fillRect(x + T * 0.4, cy, T, T);
  if (ch === "'") ctx.fillRect(x + T * 0.4, y, T, CAP * 0.24);
  if (ch === '.') sq(y + CAP - T);
  if (ch === ':') {
    sq(y + CAP * 0.26);
    sq(y + CAP * 0.62);
  }
  if (ch === '/') {
    ctx.beginPath();
    ctx.moveTo(x + CAP * 0.3, y);
    ctx.lineTo(x + CAP * 0.42, y);
    ctx.lineTo(x + CAP * 0.12, y + CAP);
    ctx.lineTo(x, y + CAP);
    ctx.fill();
  }
}

/**
 * Draws the date stamp as a mask: characters in the red channel, their glow in the green one.
 * Dates use drawn seven-segment digits (no font to download); any other text uses a monospace font.
 */
export function drawStamp(text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `600 ${CAP * 1.28}px ui-monospace, Consolas, Menlo, monospace`;
  const segmented = [...text].every((c) => c in SEGMENTS || c in ADVANCE);
  ctx.font = font;
  const width = segmented ? [...text].reduce((w, c) => w + (ADVANCE[c] ?? W + CAP * 0.14), 0) : ctx.measureText(text).width;
  canvas.width = Math.ceil(width) + PAD * 2;
  canvas.height = CAP + PAD * 2;

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#f00';
  ctx.shadowColor = '#0f0';
  ctx.shadowBlur = PAD * 0.8;
  if (segmented) {
    let x = PAD;
    for (const c of text) {
      if (SEGMENTS[c]) drawDigit(ctx, x, PAD, SEGMENTS[c]);
      else drawMark(ctx, x, PAD, c);
      x += ADVANCE[c] ?? W + CAP * 0.14;
    }
  } else {
    ctx.font = font; // resizing the canvas reset it
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, PAD, PAD + CAP * 0.94);
  }
  return canvas;
}
