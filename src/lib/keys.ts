/** Sliders and dropdowns stay focused after a change but hold no text, so app shortcuts still have to work on them. */
const isSlider = (el: HTMLElement) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'range';
const isDial = (el: HTMLElement) => el.role === 'slider';
const isDropdown = (el: HTMLElement) => el.tagName === 'SELECT';

/** Text fields keep every key: Ctrl+Z there must undo the typing, not the look. */
export const isTyping = (e: KeyboardEvent): boolean => {
  const el = e.target as HTMLElement | null;
  return !!el && ((el.tagName === 'INPUT' && !isSlider(el)) || el.tagName === 'TEXTAREA' || !!el.isContentEditable);
};

/** The focused control uses the plain arrow keys itself, to change its value. */
export const usesArrows = (e: KeyboardEvent): boolean => {
  const el = e.target as HTMLElement | null;
  return !!el && (isSlider(el) || isDial(el) || isDropdown(el));
};

/** Space opens a focused dropdown, and letters jump to an option. */
export const usesCharacters = (e: KeyboardEvent): boolean => {
  const el = e.target as HTMLElement | null;
  return isTyping(e) || (!!el && isDropdown(el));
};
