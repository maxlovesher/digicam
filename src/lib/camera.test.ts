import { describe, expect, it } from 'vitest';
import { bodyOf, cropToFrame, isDark, liveSize, nextOf, recordingType, shotName, TIMERS } from './camera';
import { DIGICAM_TEMPLATES } from './defaults';

describe('camera frame', () => {
  it('cuts a webcam to 4:3 and an upright phone to 3:4, both centered', () => {
    expect(cropToFrame(1920, 1080)).toEqual({ x: 240, y: 0, w: 1440, h: 1080 });
    expect(cropToFrame(1080, 1920)).toEqual({ x: 0, y: 240, w: 1080, h: 1440 });
    expect(cropToFrame(640, 480)).toEqual({ x: 0, y: 0, w: 640, h: 480 });
  });

  it('zooms into the middle', () => {
    expect(cropToFrame(1440, 1080, 2)).toEqual({ x: 360, y: 270, w: 720, h: 540 });
  });

  it('never enlarges, and is always even', () => {
    expect(liveSize(1440, 1080)).toEqual({ w: 960, h: 720 });
    expect(liveSize(1080, 1440)).toEqual({ w: 720, h: 960 });
    const odd = liveSize(427, 321);
    expect([odd.w % 2, odd.h % 2]).toEqual([0, 0]);
    expect(odd.w).toBeLessThanOrEqual(428);
  });
});

describe('recording', () => {
  it('prefers MP4 that every phone can play, then WebM', () => {
    expect(recordingType(() => true)).toContain('avc1');
    expect(recordingType((t) => t.startsWith('video/webm'))).toContain('vp9');
    // Chrome without H.264 would put VP9 in an MP4, which iPhones can't open
    expect(recordingType((t) => t === 'video/mp4' || t.includes('vp8'))).toContain('webm');
    expect(recordingType(() => false)).toBeNull();
  });

  it('names files by date and type', () => {
    const ms = new Date(2004, 7, 21, 9, 5, 30, 7).getTime();
    expect(shotName(ms, 'image/jpeg')).toBe('digicam-20040821-090530-007.jpg');
    expect(shotName(ms, 'video/mp4;codecs=avc1')).toBe('digicam-20040821-090530-007.mp4');
    expect(shotName(ms, 'video/webm')).toBe('digicam-20040821-090530-007.webm');
  });
});

describe('digicams', () => {
  it('gives every built-in digicam its own body color', () => {
    const colors = DIGICAM_TEMPLATES.map(bodyOf);
    expect(new Set(colors).size).toBe(DIGICAM_TEMPLATES.length);
    expect(isDark(bodyOf(DIGICAM_TEMPLATES[2]))).toBe(true);
    expect(isDark('#ffffff')).toBe(false);
  });

  it('cycles through options', () => {
    expect(nextOf(TIMERS, 0)).toBe(3);
    expect(nextOf(TIMERS, 10)).toBe(0);
  });
});
