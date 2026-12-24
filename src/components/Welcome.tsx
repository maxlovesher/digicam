import { useEffect, useRef, useState } from 'react';
import { drawThumb } from '../engine/thumbs';
import type { Template } from '../lib/types';
import { Icon } from './Icon';
import { TemplatePreview } from './TemplateList';

interface Props {
  /** The drawn sample picture, shown with real looks applied to it. */
  sample: ImageBitmap | null;
  looks: Template[];
  onPickFiles: () => void;
  onSample: () => void;
  onBooth: () => void;
  onClose: () => void;
}

export function Welcome({ sample, looks, onPickFiles, onSample, onBooth, onClose }: Props) {
  const [look, setLook] = useState(looks[0]);
  const hero = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (sample && hero.current) drawThumb(hero.current, sample, look.settings);
  }, [sample, look]);

  return (
    <div className="welcome">
      <button className="icon-btn welcome-close" onClick={onClose} aria-label="Close and set up a look first" title="Set up a look first">
        <Icon name="close" />
      </button>
      <div className="welcome-inner">
        <div className="welcome-text">
          <h1>Make it look like 2004</h1>
          <p>Give your photos and videos the flash, grain and orange date of an old digital camera. Pick a look and you're done.</p>
          <div className="welcome-actions">
            <button className="btn btn-accent btn-lg" onClick={onPickFiles}>
              Choose photos
            </button>
            <button className="btn btn-lg" onClick={onBooth}>
              Open photo booth
            </button>
          </div>
          <button className="link-btn" onClick={onSample}>
            Try it on a sample picture
          </button>
          <p className="muted small">No account and no upload. Everything stays on your device.</p>
        </div>
        <div className="welcome-art">
          <div className="welcome-hero">
            <canvas ref={hero} role="img" aria-label={`Sample picture with the ${look.name} look`} />
            <span className="welcome-look">{look.name}</span>
          </div>
          <div className="welcome-looks">
            {looks.map((t) => (
              <button key={t.id} className={`look${t === look ? ' is-active' : ''}`} onClick={() => setLook(t)}>
                <TemplatePreview bitmap={sample} settings={t.settings} />
                <span className="look-label">{t.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
