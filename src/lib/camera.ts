import { inAndroidApp, isAndroid, isApplePhone } from './device';
import { downloadBlob } from './files';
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
  'builtin-old-music': '#c22a35',
  'builtin-old-disk': '#8b9099',
  'builtin-old-range': '#3b3a38',
  'builtin-old-glass': '#eceeea',
  'builtin-old-razor': '#a9afb8',
  'builtin-old-gold': '#d8bf97',
  'builtin-old-notch': '#e8d3bd',
  'builtin-old-starter': '#2d2c2b',
  'builtin-old-street': '#17181a',
  'builtin-old-button': '#31456b',
  'builtin-old-flip': '#d9a3c7',
  'builtin-old-slider': '#1f2023',
  'builtin-old-pocket': '#dfe3e6',
  'builtin-old-stick': '#5f7fb0',
  'builtin-old-minidv': '#a3a7ad',
  'builtin-old-8mm': '#4a4d55',
  'builtin-old-shoulder': '#26282c',
  'builtin-old-lightsoff': '#3f5a45',
  'builtin-crazy-vhs': '#3b3f8f',
  'builtin-crazy-glitch': '#ff3d81',
  'builtin-crazy-fried': '#ff7a1a',
  'builtin-crazy-webcam': '#bfc6cf',
  'builtin-crazy-pocket': '#b9b59c',
  'builtin-crazy-night': '#2f4433',
  'builtin-crazy-thermal': '#6b1f9e',
  'builtin-crazy-cctv': '#70767a',
  'builtin-crazy-skate': '#f2d13c',
  'builtin-crazy-ghost': '#b9a6f2',
  'builtin-crazy-acid': '#3fe0bd',
  'builtin-crazy-infra': '#f58fae',
  'builtin-crazy-burn': '#8a4a2c',
  'builtin-crazy-tv': '#5a3b28',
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

/** e.g. digicam-20040821-090530-120.jpg. The last part keeps two quick shots from sharing a name, which makes phones ask before saving. */
export function shotName(ms: number, mime: string): string {
  const d = new Date(ms);
  const day = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
  const time = `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  const ext = mime.startsWith('video/mp4') ? 'mp4' : mime.startsWith('video/') ? 'webm' : 'jpg';
  return `digicam-${day}-${time}-${String(d.getMilliseconds()).padStart(3, '0')}.${ext}`;
}

export function cameraProblem(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError') return 'The camera is blocked. Allow it for this site in your browser, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found. Connect one, then try again.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it, then try again.';
  return `Couldn't start the camera${e instanceof Error ? `: ${e.message}` : ''}`;
}

export const canShare = (files: File[]) => !!navigator.canShare?.({ files });

/** On an iPhone a download lands in Files; only the share sheet can put it in Photos. */
export const savesByShare = (files: File[]) => isApplePhone() && canShare(files);

/** True once shared; false when the person closed the share sheet. */
export async function shareFiles(files: File[]): Promise<boolean> {
  try {
    await navigator.share({ files });
    return true;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') return false;
    throw e;
  }
}

/** Android files downloads under Download, and gallery apps show that as an album of its own instead of with the camera's photos. */
export function savedMessage(files: File[]): string {
  if (isAndroid()) return `Saved${files.length > 1 ? ` ${files.length} files` : ''}. In your gallery, look in the Download album.`;
  return files.length === 1 ? `Saved ${files[0].name}` : `Saved ${files.length} files`;
}

/** Puts the files on the device. False when the person changed their mind. */
export async function saveFiles(files: File[]): Promise<boolean> {
  if (savesByShare(files) || (inAndroidApp() && canShare(files))) return shareFiles(files);
  for (const [i, f] of files.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 300)); // browsers drop downloads that start all at once
    downloadBlob(f, f.name);
  }
  return true;
}
