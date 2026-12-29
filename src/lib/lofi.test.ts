import { describe, expect, it } from 'vitest';
import { bodyOf } from './camera';
import { CRAZY_TEMPLATES } from './crazy';
import { BUILTIN_TEMPLATES, defaultSettings, DIGICAM_TEMPLATES, mergeSettings, scaleSettings } from './defaults';
import { OLD_CAM_TEMPLATES } from './oldcams';
import { choppyFps, paletteOf, paletteRgb, PALETTES, trailKeep } from './lofi';

describe('lo-fi settings', () => {
  it('scale with strength', () => {
    const { settings } = CRAZY_TEMPLATES[0];
    expect(scaleSettings(settings, 1)).toEqual(settings);
    expect(scaleSettings(settings, 0).lofi).toEqual(defaultSettings().lofi);
    expect(scaleSettings(settings, 2).lofi.vhs).toBe(100);
  });

  it('are filled in for looks saved before they existed', () => {
    const { lofi: _, ...old } = defaultSettings();
    expect(mergeSettings(defaultSettings(), old)).toEqual(defaultSettings());
  });
});

describe('motion', () => {
  it('drops more frames the choppier it gets', () => {
    expect(choppyFps(0)).toBe(20);
    expect(choppyFps(100)).toBe(4);
  });

  it('leaves the same trail at 30 and 60 frames per second', () => {
    expect(trailKeep(0, 1 / 30)).toBe(0);
    expect(trailKeep(80, 1 / 60) ** 2).toBeCloseTo(trailKeep(80, 1 / 30));
  });
});

describe('palettes', () => {
  it('turn into 15 numbers from 0 to 1', () => {
    for (const p of PALETTES) {
      const rgb = paletteRgb(p);
      expect(rgb).toHaveLength(15);
      expect(rgb.every((v) => v >= 0 && v <= 1)).toBe(true);
    }
    expect(paletteOf('nonsense')).toBe(PALETTES[0]);
  });

  it('exist for every look that names one', () => {
    for (const { settings } of [...CRAZY_TEMPLATES, ...OLD_CAM_TEMPLATES]) {
      if (settings.lofi.palette) expect(PALETTES.map((p) => p.id)).toContain(settings.lofi.palette);
    }
  });
});

it('every ready-made look has its own id, and every digicam its own color', () => {
  const ids = [...DIGICAM_TEMPLATES, ...OLD_CAM_TEMPLATES, ...CRAZY_TEMPLATES, ...BUILTIN_TEMPLATES].map((t) => t.id);
  expect(new Set(ids).size).toBe(ids.length);
  const cams = [...DIGICAM_TEMPLATES, ...OLD_CAM_TEMPLATES, ...CRAZY_TEMPLATES];
  expect(new Set(cams.map(bodyOf)).size).toBe(cams.length);
});
