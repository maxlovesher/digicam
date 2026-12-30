import { describe, expect, it } from 'vitest';
import { readJpegDate, withJpegDate } from './exif';

describe('photo date', () => {
  it('writes a date that reads back, and keeps the picture', async () => {
    const taken = new Date(2026, 11, 30, 9, 5, 7).getTime();
    const picture = [0xff, 0xdb, 0, 4, 1, 2, 0xff, 0xda];
    const dated = withJpegDate(new Blob([new Uint8Array([0xff, 0xd8, ...picture])], { type: 'image/jpeg' }), taken);
    const bytes = new Uint8Array(await dated.arrayBuffer());
    expect(readJpegDate(bytes.buffer)).toBe(taken);
    expect([...bytes.slice(96)]).toEqual(picture);
    expect(dated.type).toBe('image/jpeg');
  });
});
