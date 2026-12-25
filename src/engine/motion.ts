import { choppyFps, trailKeep, type Lofi } from '../lib/lofi';

/** Longer gaps than this (seconds) are jumps, not motion, so nothing should smear across them. */
const MAX_GAP = 0.5;

/**
 * The effects that need more than one frame: ghost trails and dropped frames. Every video source goes
 * through one of these before the renderer, so the camera, the preview and the export look the same.
 */
export class FrameMixer {
  readonly canvas = document.createElement('canvas');
  /** Time of the picture on the canvas, in seconds. */
  time = 0;
  private filled = false;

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
    ctx.globalAlpha = 1;
    this.time = t;
    this.filled = true;
    return true;
  }
}
