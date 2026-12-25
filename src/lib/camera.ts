import type { Template } from './types';

export type ShotKind = 'photo' | 'video';

/** Something taken with the camera. Shots live in this tab until they are saved. */
export interface Shot {
  id: string;
  kind: ShotKind;
  /** The finished file, with the digicam's look on it. */
  file: File;
  /** The photo before the look, so the editor can still change it. Videos have the look burned in. */
  raw: File | null;
  /** The look it was taken with, date setting included. */
  look: Template;
  url: string;
  poster: string;
  seconds: number;
  saved: boolean;
}

/** The color of each digicam's body, by look id. */
const BODIES: Record<string, string> = {
  'builtin-digi-party': '#cfd3d9',
  'builtin-digi-ccd': '#8fa9c2',
  'builtin-digi-night': '#2a2b31',
  'builtin-digi-summer': '#dcc7a3',
  'builtin-digi-cool': '#a8d0e6',
  'builtin-digi-vga': '#e79ab8',
  'builtin-digi-tape': '#565a63',
  'builtin-digi-mono': '#f4f4f1',
};
export const bodyOf = (look: Template) => BODIES[look.id] ?? '#ffffff';

/** Whether text on this #rrggbb color should be light. */
export function isDark(color: string): boolean {
  const n = parseInt(color.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 140;
}

export const ZOOMS = [1, 2, 3] as const;
export const TIMERS = [0, 3, 10] as const;
export const nextOf = <T>(list: readonly T[], current: T): T => list[(list.indexOf(current) + 1) % list.length];

/** The centered 4:3 part of the camera's picture, or 3:4 when the phone is held upright. Zooming takes a smaller part. */
export function cropToFrame(width: number, height: number, zoom = 1) {
  const ratio = height > width ? 3 / 4 : 4 / 3;
  const w = Math.round(Math.min(width, height * ratio) / zoom);
  const h = Math.round(Math.min(height, width / ratio) / zoom);
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h };
}

/** Long edge of the live picture and of videos. Phones keep up with it, and it is more than a digicam ever filmed. */
export const LIVE_EDGE = 960;

/** Size of the live picture. Always even, because video encoders refuse odd sizes. */
export function liveSize(w: number, h: number) {
  const scale = Math.min(1, LIVE_EDGE / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { w: even(w), h: even(h) };
}

/** MP4 first: it opens everywhere, iPhones included. Firefox only records WebM. */
const RECORDING_TYPES = [
  'video/mp4;codecs=avc1.64001F,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/mp4',
  'video/webm',
];
export const recordingType = (supported: (type: string) => boolean): string | null => RECORDING_TYPES.find(supported) ?? null;

const two = (n: number) => String(n).padStart(2, '0');

/** e.g. digicam-20040821-090530.jpg */
export function shotName(ms: number, mime: string): string {
  const d = new Date(ms);
  const day = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
  const time = `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  const ext = mime.startsWith('video/mp4') ? 'mp4' : mime.startsWith('video/') ? 'webm' : 'jpg';
  return `digicam-${day}-${time}.${ext}`;
}

export function cameraProblem(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError') return 'The camera is blocked. Allow it for this site in your browser, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found. Connect one, then try again.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it, then try again.';
  return `Couldn't start the camera${e instanceof Error ? `: ${e.message}` : ''}`;
}

/** iPads say they are Macs, but no Mac has a touch screen. */
const isApplePhone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const canShare = (files: File[]) => !!navigator.canShare?.({ files });

/** On an iPhone a download lands in Files; only the share sheet can put it in Photos. */
export const savesByShare = (files: File[]) => isApplePhone() && canShare(files);
