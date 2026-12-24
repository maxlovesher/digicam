import { describe, expect, it } from 'vitest';
import { readStored } from './stored';

/** Just enough of localStorage, with a limit on the characters it holds. */
function fakeStorage(items: Record<string, string>, limit = Infinity): Storage {
  const map = new Map(Object.entries(items));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => {
      const used = [...map].reduce((n, [key, value]) => n + (key === k ? 0 : key.length + value.length), 0);
      if (used + k.length + v.length > limit) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
  } as unknown as Storage;
}

describe('saved work from before the rename', () => {
  it('moves to the new name', () => {
    const s = fakeStorage({ 'fiilter.templates.v1': '[1]' });
    expect(readStored(s, 'digicam.templates.v1')).toBe('[1]');
    expect(s.getItem('digicam.templates.v1')).toBe('[1]');
    expect(s.getItem('fiilter.templates.v1')).toBeNull();
  });

  it('never replaces something newer', () => {
    const s = fakeStorage({ 'fiilter.templates.v1': '[1]', 'digicam.templates.v1': '[]' });
    expect(readStored(s, 'digicam.templates.v1')).toBe('[]');
  });

  it('moves even when two copies would not fit', () => {
    const s = fakeStorage({ 'fiilter.luts.v1': 'x'.repeat(80) }, 100);
    expect(readStored(s, 'digicam.luts.v1')).toHaveLength(80);
    expect(s.getItem('digicam.luts.v1')).toHaveLength(80);
  });

  it('is empty when nothing was saved', () => {
    expect(readStored(fakeStorage({}), 'digicam.mode.v1')).toBeNull();
  });
});
