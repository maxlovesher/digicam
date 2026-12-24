import type { DeepPartial } from '../lib/defaults';
import { STAMP_FORMATS } from '../lib/stamp';
import type { Settings } from '../lib/types';
import { Slider } from './Slider';

export type PatchFn = (patch: DeepPartial<Settings>) => void;

export const DIGICAM_CONTROLS = [
  { key: 'flash', label: 'Flash', hint: 'Bright subject, dark background' },
  { key: 'glow', label: 'Glow', hint: 'Highlights spill over their edges' },
  { key: 'noise', label: 'Noise', hint: 'Colored specks in the shadows' },
  { key: 'fringe', label: 'Fringe', hint: 'Color edges near the corners' },
  { key: 'lowres', label: 'Low-res', hint: 'Fewer pixels, sharpened hard' },
  { key: 'stamp', label: 'Date', hint: 'Burns the date into the corner' },
] as const;

/** Date style, and own words to print instead. */
export function StampOptions({ digicam, onPatch }: { digicam: Settings['digicam']; onPatch: PatchFn }) {
  const format = digicam.stampFormat ?? STAMP_FORMATS[0].id;
  return (
    <div className="stamp-options">
      <div className="seg small" role="group" aria-label="Date style">
        {STAMP_FORMATS.map((f) => (
          <button
            key={f.id}
            className={`seg-btn${format === f.id ? ' is-active' : ''}`}
            aria-pressed={format === f.id}
            onClick={() => onPatch({ digicam: { stampFormat: f.id } })}
          >
            {f.label}
          </button>
        ))}
      </div>
      <input
        value={digicam.stampText ?? ''}
        maxLength={24}
        placeholder="Or your own text"
        aria-label="Stamp text"
        onChange={(e) => onPatch({ digicam: { stampText: e.target.value || null } })}
      />
    </div>
  );
}

export function DigicamPanel({ digicam, onPatch }: { digicam: Settings['digicam']; onPatch: PatchFn }) {
  return (
    <>
      {DIGICAM_CONTROLS.map(({ key, label }) => (
        <Slider key={key} label={label} value={digicam[key]} min={0} max={100} onChange={(v) => onPatch({ digicam: { [key]: v } })} />
      ))}
      {digicam.stamp > 0 && <StampOptions digicam={digicam} onPatch={onPatch} />}
      <p className="muted small">The date is when the photo was taken. If the file doesn't say, it's the file's own date.</p>
    </>
  );
}
