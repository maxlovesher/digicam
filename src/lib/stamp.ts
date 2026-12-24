import type { Settings } from './types';

export const STAMP_FORMATS = [
  { id: 'film', label: "'03 08 21" },
  { id: 'dmy', label: '21/08/2003' },
  { id: 'time', label: 'With time' },
] as const;

const two = (n: number) => String(n).padStart(2, '0');

/** Unknown formats (e.g. from an imported file) fall back to the film style. */
export function formatStamp(ms: number, format: string | null): string {
  const d = new Date(ms);
  const y = String(d.getFullYear());
  const m = two(d.getMonth() + 1);
  const day = two(d.getDate());
  if (format === 'dmy') return `${day}/${m}/${y}`;
  if (format === 'time') return `${y}.${m}.${day} ${two(d.getHours())}:${two(d.getMinutes())}`;
  return `'${y.slice(-2)} ${m} ${day}`;
}

/** What gets burned in: the user's own words if they typed any, otherwise the item's date. */
export function stampText(digicam: Settings['digicam'], takenAt: number | null): string {
  return digicam.stampText?.trim().slice(0, 24) || formatStamp(takenAt ?? Date.now(), digicam.stampFormat);
}
