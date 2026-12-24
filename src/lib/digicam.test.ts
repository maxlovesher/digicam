import { describe, expect, it } from 'vitest';
import { DIGICAM_TEMPLATES, defaultSettings, mergeSettings, scaleSettings } from './defaults';
import { readJpegDate, takenDate } from './exif';
import { formatStamp, stampText } from './stamp';

const when = new Date(2003, 7, 21, 9, 5, 30).getTime();

/** The smallest JPEG start that carries a DateTimeOriginal tag. */
function jpegWithDate(date: string, little: boolean): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(100));
  v.setUint16(0, 0xffd8);
  v.setUint16(2, 0xffe1);
  v.setUint16(4, 94);
  v.setUint32(6, 0x45786966); // "Exif"
  const t = 12;
  v.setUint16(t, little ? 0x4949 : 0x4d4d);
  v.setUint16(t + 2, 42, little);
  v.setUint32(t + 4, 8, little);
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    v.setUint16(t + at, 1, little); // one entry in this directory
    v.setUint16(t + at + 2, tag, little);
    v.setUint16(t + at + 4, type, little);
    v.setUint32(t + at + 6, count, little);
    v.setUint32(t + at + 10, value, little);
  };
  entry(8, 0x8769, 4, 1, 26);
  entry(26, 0x9003, 2, 20, 44);
  [...date].forEach((c, i) => v.setUint8(t + 44 + i, c.charCodeAt(0)));
  return v.buffer as ArrayBuffer;
}

describe('date stamp', () => {
  it('formats each style', () => {
    expect(formatStamp(when, null)).toBe("'03 08 21");
    expect(formatStamp(when, 'dmy')).toBe('21/08/2003');
    expect(formatStamp(when, 'time')).toBe('2003.08.21 09:05');
    expect(formatStamp(when, 'nonsense')).toBe("'03 08 21");
  });

  it('prints own text instead, unless it is blank', () => {
    const d = defaultSettings().digicam;
    expect(stampText({ ...d, stampText: ' HI MOM ' }, when)).toBe('HI MOM');
    expect(stampText({ ...d, stampText: '  ' }, when)).toBe("'03 08 21");
  });
});

describe('photo date', () => {
  it('reads both byte orders', () => {
    expect(readJpegDate(jpegWithDate('2003:08:21 09:05:30', true))).toBe(when);
    expect(readJpegDate(jpegWithDate('2003:08:21 09:05:30', false))).toBe(when);
  });

  it('gives null for unset dates, other files and damaged ones', () => {
    expect(readJpegDate(jpegWithDate('0000:00:00 00:00:00', true))).toBeNull();
    expect(readJpegDate(new TextEncoder().encode('not a jpeg').buffer as ArrayBuffer)).toBeNull();
    expect(readJpegDate(new ArrayBuffer(0))).toBeNull();
    expect(readJpegDate(jpegWithDate('2003:08:21 09:05:30', true).slice(0, 60))).toBeNull();
  });

  it("falls back to the file's own date", async () => {
    expect(await takenDate(new File(['x'], 'a.png', { lastModified: when }))).toBe(when);
  });
});

describe('digicam settings', () => {
  const party = DIGICAM_TEMPLATES[0].settings;

  it('scales with template strength', () => {
    expect(scaleSettings(party, 1)).toEqual(party);
    expect(scaleSettings(party, 0).digicam).toEqual(defaultSettings().digicam);
    expect(scaleSettings(party, 2).digicam.flash).toBe(100);
  });

  it('fills in for templates saved before digicam existed', () => {
    const { digicam: _, ...old } = defaultSettings();
    expect(mergeSettings(defaultSettings(), old)).toEqual(defaultSettings());
  });
});
