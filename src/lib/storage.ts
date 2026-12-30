import { isAndroid } from './device';
import { defaultSettings, mergeSettings } from './defaults';
import { exportLutFiles, importLutFiles } from './luts';
import { readStored } from './stored';
import type { Template } from './types';

const KEY = 'digicam.templates.v1';

export const newId = () => crypto.randomUUID();

/** Accepts our export format, a bare array, or a single {name, settings}. Missing fields fall back to defaults. */
export function parseTemplateList(data: unknown, freshIds = true): Template[] {
  const obj = data as Record<string, unknown> | null;
  const list: unknown[] = Array.isArray(data)
    ? data
    : obj && typeof obj === 'object' && Array.isArray(obj.templates)
      ? (obj.templates as unknown[])
      : obj && typeof obj === 'object' && 'settings' in obj
        ? [obj]
        : [];
  const out: Template[] = [];
  for (const item of list) {
    const t = item as Record<string, unknown> | null;
    if (!t || typeof t !== 'object' || typeof t.name !== 'string' || !t.settings || typeof t.settings !== 'object') continue;
    out.push({
      id: !freshIds && typeof t.id === 'string' ? t.id : newId(),
      name: t.name.slice(0, 80),
      settings: mergeSettings(defaultSettings(), t.settings),
      ...(typeof t.note === 'string' && t.note.trim() ? { note: t.note.slice(0, 160) } : {}),
    });
  }
  return out;
}

export function loadUserTemplates(): Template[] {
  try {
    const raw = readStored(localStorage, KEY);
    return raw ? parseTemplateList(JSON.parse(raw), false) : [];
  } catch {
    return [];
  }
}

export function saveUserTemplates(templates: Template[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(templates.map(({ id, name, settings }) => ({ id, name, settings }))));
  } catch {
    // storage full or blocked — templates still live for this session
  }
}

/** Template file; any LUTs the templates use travel inside it so the look is complete on another machine. */
export function templatesToJson(templates: Template[]): string {
  const lutIds = new Set(templates.map((t) => t.settings.lut.id).filter((id): id is string => !!id));
  return JSON.stringify(
    {
      app: 'digicam',
      version: 1,
      templates: templates.map(({ name, settings }) => ({ name, settings })),
      luts: exportLutFiles(lutIds),
    },
    null,
    2,
  );
}

/** Reads a template file (registering bundled LUTs first). */
export function templatesFromJson(text: string): Template[] {
  const data = JSON.parse(text) as { luts?: unknown };
  if (data && typeof data === 'object' && 'luts' in data) importLutFiles(data.luts);
  return parseTemplateList(data);
}

export type Mode = 'simple' | 'pro';
const MODE_KEY = 'digicam.mode.v1';

/** The editor last used. A first visit starts with Simple, which needs no explaining. */
export function loadMode(): Mode {
  try {
    const saved = readStored(localStorage, MODE_KEY);
    if (saved === 'simple' || saved === 'pro') return saved;
  } catch {
    // storage blocked: use the default
  }
  return 'simple';
}

export function saveMode(mode: Mode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // storage blocked: the choice lasts until the tab closes
  }
}

const AUTO_SAVE_KEY = 'digicam.autosave.v1';

/** Whether the camera saves every shot by itself. On for Android, where people expect their photos in the gallery. */
export function loadAutoSave(): boolean {
  try {
    const saved = localStorage.getItem(AUTO_SAVE_KEY);
    if (saved) return saved === 'on';
  } catch {
    // storage blocked: use the default
  }
  return isAndroid();
}

export function storeAutoSave(on: boolean): void {
  try {
    localStorage.setItem(AUTO_SAVE_KEY, on ? 'on' : 'off');
  } catch {
    // storage blocked: the choice lasts until the tab closes
  }
}
