import { useState } from 'react';
import type { DeepPartial } from '../lib/defaults';
import { LOFI_CONTROLS } from '../lib/lofi';
import type { Look, Settings, Template } from '../lib/types';
import { Dial } from './Dial';
import { DIGICAM_CONTROLS, StampOptions, type PatchFn } from './DigicamPanel';
import { PaletteOptions } from './LofiPanel';
import { Icon, type IconName } from './Icon';
import { Slider } from './Slider';
import { TemplatePreview, type ApplyScope } from './TemplateList';

interface Control {
  id: string;
  label: string;
  hint?: string;
  min: number;
  max: number;
  step?: number;
  get: (s: Settings) => number;
  patch: (v: number) => DeepPartial<Settings>;
}

type Basic = 'contrast' | 'highlights' | 'shadows' | 'whites' | 'blacks' | 'temp' | 'tint' | 'vibrance' | 'saturation' | 'texture' | 'clarity' | 'dehaze';
const basic = (key: Basic, label = key.charAt(0).toUpperCase() + key.slice(1)): Control => ({
  id: key,
  label,
  min: -100,
  max: 100,
  get: (s) => s[key],
  patch: (v) => ({ [key]: v }),
});

const TOOLS: { id: string; label: string; icon: IconName; controls: Control[] }[] = [
  { id: 'looks', label: 'Looks', icon: 'looks', controls: [] },
  {
    id: 'digicam',
    label: 'Digicam',
    icon: 'flash',
    controls: DIGICAM_CONTROLS.map(({ key, label, hint }) => ({
      id: key,
      label,
      hint,
      min: 0,
      max: 100,
      get: (s) => s.digicam[key],
      patch: (v) => ({ digicam: { [key]: v } }),
    })),
  },
  {
    id: 'lofi',
    label: 'Lo-fi',
    icon: 'glitch',
    controls: LOFI_CONTROLS.map(({ key, label, hint }) => ({
      id: key,
      label,
      hint,
      min: 0,
      max: 100,
      get: (s) => s.lofi[key],
      patch: (v) => ({ lofi: { [key]: v } }),
    })),
  },
  {
    id: 'light',
    label: 'Light',
    icon: 'sun',
    controls: [
      { id: 'exposure', label: 'Exposure', min: -5, max: 5, step: 0.01, get: (s) => s.exposure, patch: (v) => ({ exposure: v }) },
      ...(['contrast', 'highlights', 'shadows', 'whites', 'blacks'] as const).map((k) => basic(k)),
    ],
  },
  { id: 'color', label: 'Color', icon: 'color', controls: [basic('temp', 'Warmth'), basic('tint'), basic('vibrance'), basic('saturation')] },
  {
    id: 'effects',
    label: 'Effects',
    icon: 'effects',
    controls: [
      ...(['texture', 'clarity', 'dehaze'] as const).map((k) => basic(k)),
      { id: 'vignette', label: 'Vignette', min: -100, max: 100, get: (s) => s.vignette.amount, patch: (v) => ({ vignette: { amount: v } }) },
      { id: 'grain', label: 'Grain', min: 0, max: 100, get: (s) => s.grain.amount, patch: (v) => ({ grain: { amount: v } }) },
    ],
  },
];

interface Props {
  look: Look;
  /** Families of looks, in the order they're shown. */
  groups: { label: string; templates: Template[] }[];
  previewBitmap: ImageBitmap | null;
  /** The current look comes from a template that still exists, so its strength can change. */
  hasStrength: boolean;
  scope: ApplyScope;
  photoCount: number;
  onScope: (s: ApplyScope) => void;
  onApply: (t: Template) => void;
  onHover: (t: Template | null) => void;
  onReset: () => void;
  onStrength: (amount: number) => void;
  onSaveNew: (name: string) => void;
  onPatch: PatchFn;
}

/** Simple mode: one row of tools, and only the chosen tool's controls above it. */
export function SimplePanel(props: Props) {
  const { look, groups, previewBitmap, hasStrength, scope, photoCount, onPatch } = props;
  const [toolId, setToolId] = useState('looks');
  const [picked, setPicked] = useState<Record<string, string>>({});
  const tool = TOOLS.find((t) => t.id === toolId)!;
  const control = tool.controls.find((c) => c.id === picked[toolId]) ?? tool.controls[0];
  const isChanged = (c: Control) => c.get(look.settings) !== 0;

  const save = () => {
    const name = window.prompt('Name this look')?.trim().slice(0, 80);
    if (name) props.onSaveNew(name);
  };

  return (
    <div className="simple">
      <div className="simple-body">
        {toolId === 'looks' ? (
          <>
            <div
              className="look-strip"
              onWheel={(e) => {
                // A plain mouse wheel only scrolls up and down, and this strip goes sideways.
                if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY;
              }}
            >
              <div className="look-family">
                <span className="look-family-name">Start</span>
                <div className="look-row">
                  <button className={`look${!look.templateId && !look.edited ? ' is-active' : ''}`} onClick={props.onReset}>
                    <TemplatePreview bitmap={previewBitmap} settings={null} />
                    <span className="look-label">Original</span>
                  </button>
                </div>
              </div>
              {groups
                .filter((g) => g.templates.length)
                .map((g) => (
                  <div className="look-family" key={g.label}>
                    <span className="look-family-name">{g.label}</span>
                    <div className="look-row">
                      {g.templates.map((t) => (
                        <button
                          key={t.id}
                          className={`look${look.templateId === t.id ? ' is-active' : ''}`}
                          title={t.note}
                          onClick={() => props.onApply(t)}
                          onPointerEnter={(e) => e.pointerType === 'mouse' && props.onHover(t)}
                          onPointerLeave={() => props.onHover(null)}
                        >
                          <TemplatePreview bitmap={previewBitmap} settings={t.settings} />
                          <span className="look-label">{t.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
            <div className="simple-foot">
              {photoCount > 1 && (
                <div className="seg small" role="group" aria-label="Looks apply to">
                  <button className={`seg-btn${scope === 'all' ? ' is-active' : ''}`} onClick={() => props.onScope('all')}>
                    All {photoCount}
                  </button>
                  <button className={`seg-btn${scope === 'one' ? ' is-active' : ''}`} onClick={() => props.onScope('one')}>
                    This one
                  </button>
                </div>
              )}
              <div className="grow">
                {hasStrength ? (
                  <Slider label="Strength" value={look.amount} min={0} max={200} defaultValue={100} onChange={props.onStrength} />
                ) : (
                  <span className="muted">Pick a look</span>
                )}
              </div>
              <button className="btn btn-small btn-ghost" onClick={save}>
                Save look
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="chip-row" role="tablist" aria-label={tool.label}>
              {tool.controls.map((c) => (
                <button
                  key={c.id}
                  role="tab"
                  aria-selected={c === control}
                  title={c.hint}
                  className={`pick${c === control ? ' is-active' : ''}`}
                  onClick={() => setPicked((p) => ({ ...p, [toolId]: c.id }))}
                >
                  {c.label}
                  {isChanged(c) && <span className="dot" />}
                </button>
              ))}
            </div>
            <Dial
              key={control.id}
              label={control.label}
              value={control.get(look.settings)}
              min={control.min}
              max={control.max}
              step={control.step}
              onChange={(v) => onPatch(control.patch(v))}
            />
            {control.id === 'stamp' ? (
              <StampOptions digicam={look.settings.digicam} onPatch={onPatch} />
            ) : control.id === 'paletteAmount' ? (
              <PaletteOptions lofi={look.settings.lofi} onPatch={onPatch} />
            ) : (
              control.hint && <p className="simple-hint muted">{control.hint}</p>
            )}
          </>
        )}
      </div>
      <nav className="simple-tools" aria-label="Tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={`tool${t.id === toolId ? ' is-active' : ''}`} aria-pressed={t.id === toolId} onClick={() => setToolId(t.id)}>
            <Icon name={t.icon} />
            {t.label}
            {t.controls.some(isChanged) && <span className="dot" />}
          </button>
        ))}
      </nav>
    </div>
  );
}
