import { describe, expect, it } from 'vitest';
import { isTyping, usesArrows, usesCharacters } from './keys';

const on = (tagName: string, extra: object = {}) => ({ target: { tagName, ...extra } }) as unknown as KeyboardEvent;
const slider = on('INPUT', { type: 'range' });
const dropdown = on('SELECT');
const textFields = [on('INPUT', { type: 'text' }), on('TEXTAREA'), on('DIV', { isContentEditable: true })];

describe('keyboard focus checks', () => {
  it('lets shortcuts through on a slider, except the arrows it uses', () => {
    expect(isTyping(slider)).toBe(false);
    expect(usesArrows(slider)).toBe(true);
    expect(usesCharacters(slider)).toBe(false);
  });

  it('lets Ctrl shortcuts through on a dropdown, but not its own keys', () => {
    expect(isTyping(dropdown)).toBe(false);
    expect(usesArrows(dropdown)).toBe(true);
    expect(usesCharacters(dropdown)).toBe(true);
  });

  it('leaves the arrows to the Simple mode dial', () => {
    const dial = on('DIV', { role: 'slider' });
    expect(usesArrows(dial)).toBe(true);
    expect(isTyping(dial)).toBe(false);
  });

  it('leaves every key to text fields', () => {
    for (const e of textFields) {
      expect(isTyping(e)).toBe(true);
      expect(usesCharacters(e)).toBe(true);
    }
  });

  it('blocks nothing when no control is focused', () => {
    for (const e of [on('BODY'), on('BUTTON'), { target: null } as KeyboardEvent]) {
      expect(isTyping(e)).toBe(false);
      expect(usesArrows(e)).toBe(false);
      expect(usesCharacters(e)).toBe(false);
    }
  });
});
