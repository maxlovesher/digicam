import { LOFI_CONTROLS, paletteOf, PALETTES, type Lofi } from '../lib/lofi';
import type { PatchFn } from './DigicamPanel';
import { Slider } from './Slider';

/** The color sets to choose from. Picking one switches the effect on. */
export function PaletteOptions({ lofi, onPatch }: { lofi: Lofi; onPatch: PatchFn }) {
  const current = lofi.paletteAmount > 0 ? paletteOf(lofi.palette) : null;
  return (
    <div className="palettes" role="group" aria-label="Color map">
      {PALETTES.map((p) => (
        <button
          key={p.id}
          className={`palette${p === current ? ' is-active' : ''}`}
          aria-pressed={p === current}
          onClick={() => onPatch({ lofi: { palette: p.id, paletteAmount: lofi.paletteAmount || 100 } })}
        >
          <span style={{ background: `linear-gradient(90deg, ${p.stops.join(', ')})` }} />
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function LofiPanel({ lofi, onPatch }: { lofi: Lofi; onPatch: PatchFn }) {
  return (
    <>
      {LOFI_CONTROLS.map(({ key, label }) => (
        <Slider key={key} label={label} value={lofi[key]} min={0} max={100} onChange={(v) => onPatch({ lofi: { [key]: v } })} />
      ))}
      <PaletteOptions lofi={lofi} onPatch={onPatch} />
      <p className="muted small">Trails, Choppy and Combing only show in videos and the live camera.</p>
    </>
  );
}
