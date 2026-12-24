import { describe, expect, it } from 'vitest';
import { BOOTH_LAYOUTS, cropToShot, printLayout, SHOT_RATIO } from './booth';

describe('photo booth', () => {
  it('cuts the middle 4:3 out of wide and tall cameras', () => {
    expect(cropToShot(1280, 720)).toEqual({ x: 160, y: 0, w: 960, h: 720 });
    expect(cropToShot(720, 1280)).toEqual({ x: 0, y: 370, w: 720, h: 540 });
    expect(cropToShot(640, 480)).toEqual({ x: 0, y: 0, w: 640, h: 480 });
  });

  it.each(BOOTH_LAYOUTS)('keeps every $label shot on the paper, apart from the others, above the caption', (layout) => {
    const p = printLayout(layout, 800);
    expect(p.slots).toHaveLength(layout.shots);
    p.slots.forEach((a, i) => {
      expect(a.w / a.h).toBeCloseTo(SHOT_RATIO, 2);
      expect(a.x).toBeGreaterThan(0);
      expect(a.x + a.w).toBeLessThan(p.width);
      expect(a.y + a.h).toBeLessThan(p.caption.y - p.caption.size / 2);
      for (const b of p.slots.slice(i + 1)) expect(b.x >= a.x + a.w || b.y >= a.y + a.h).toBe(true);
    });
    expect(p.caption.y + p.caption.size / 2).toBeLessThan(p.height);
  });
});
