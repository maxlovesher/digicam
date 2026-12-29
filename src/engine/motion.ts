import { choppyFps, trailKeep, type Lofi } from '../lib/lofi';

/** Longer gaps than this (seconds) are jumps, not motion, so nothing should smear across them. */
const MAX_GAP = 0.5;
/** Lines along the long edge of a camcorder picture. Every other one was filmed a moment later. */
const TAPE_LINES = 480;

/**
 * The effects that need more than one frame: ghost trails, dropped frames and combing. Every video source goes
 * through one of these before the renderer, so the camera, the preview and the export look the same.
 */
export class FrameMixer {
  readonly canvas = document.createElement('canvas');
  /** Time of the picture on the canvas, in seconds. */
  time = 0;
  private filled = false;
  /** The previous frame as it came in, for combing. */
  private fields: HTMLCanvasElement | null = null;
  private fieldsTime = -1;

  /**
   * Draws the frame of time `t` with `draw`. Returns false when a choppy look holds on to the previous
   * picture. `jump` starts over, e.g. after seeking.
   */
  push(w: number, h: number, t: number, lofi: Lofi, draw: (ctx: CanvasRenderingContext2D) => void, jump = false): boolean {
    const { canvas } = this;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      this.filled = false;
    }
    const dt = t - this.time;
    const fresh = jump || !this.filled || dt < 0 || dt > MAX_GAP;
    if (!fresh && lofi.choppy > 0) {
      const fps = choppyFps(lofi.choppy);
      if (Math.floor(t * fps) === Math.floor(this.time * fps)) return false;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.globalAlpha = fresh ? 1 : 1 - trailKeep(lofi.trails, dt);
    draw(ctx);
    if (lofi.comb > 0) this.comb(ctx, t, fresh, lofi.comb / 100, draw);
    ctx.globalAlpha = 1;
    this.time = t;
    this.filled = true;
    return true;
  }

  /** Shows the previous frame on every other line, then keeps this one for next time. */
  private comb(ctx: CanvasRenderingContext2D, t: number, fresh: boolean, amount: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const { width, height } = this.canvas;
    const fields = (this.fields ??= document.createElement('canvas'));
    const f = fields.getContext('2d')!;
    if (fields.width !== width || fields.height !== height) {
      fields.width = width;
      fields.height = height;
    } else if (!fresh && this.fieldsTime === this.time) {
      const line = Math.max(1, Math.round(Math.max(width, height) / TAPE_LINES));
      f.globalCompositeOperation = 'destination-out';
      f.fillStyle = f.createPattern(stripes(line), 'repeat')!;
      f.fillRect(0, 0, width, height);
      f.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = amount;
      ctx.drawImage(fields, 0, 0);
    }
    f.clearRect(0, 0, width, height);
    draw(f);
    this.fieldsTime = t;
  }
}

/** One line filled, one line empty. */
function stripes(line: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = line * 2;
  c.getContext('2d')!.fillRect(0, 0, 1, line);
  return c;
}
