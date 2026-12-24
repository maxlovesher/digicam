import { useRef } from 'react';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}

/** Width of the whole scale, however wide its range is. */
const RULER = 720;

/** A ruler that slides under a fixed marker: drag it, use the arrow keys, or double-click to reset to 0. */
export function Dial({ label, value, min, max, step = 1, onChange }: Props) {
  const drag = useRef<{ x: number; from: number } | null>(null);
  const perUnit = RULER / (max - min);
  const decimals = step < 1 ? 2 : 0;
  const text = (min < 0 && value > 0 ? '+' : '') + value.toFixed(decimals);
  const set = (v: number) => {
    const next = Number((Math.round(Math.min(max, Math.max(min, v)) / step) * step).toFixed(decimals));
    if (next !== value) onChange(next);
  };
  const big = (max - min) / 20;
  const keys: Record<string, number> = {
    ArrowLeft: value - (max - min) / 200,
    ArrowDown: value - (max - min) / 200,
    ArrowRight: value + (max - min) / 200,
    ArrowUp: value + (max - min) / 200,
    PageDown: value - big,
    PageUp: value + big,
    Home: min,
    End: max,
  };

  return (
    <div
      className={`dial${value !== 0 ? ' is-changed' : ''}`}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      title="Drag to adjust · double-click to reset"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, from: value };
      }}
      onPointerMove={(e) => drag.current && set(drag.current.from - (e.clientX - drag.current.x) / perUnit)}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => set(0)}
      onKeyDown={(e) => {
        if (!(e.key in keys) || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        set(keys[e.key]);
      }}
    >
      <span className="dial-value">{text}</span>
      <span className="dial-window">
        <span className="dial-ruler" style={{ width: RULER, transform: `translateX(${-(value - min) * perUnit}px)` }}>
          <span className="dial-zero" style={{ left: -min * perUnit }} />
        </span>
      </span>
    </div>
  );
}
