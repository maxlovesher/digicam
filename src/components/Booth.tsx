import { useEffect, useMemo, useRef, useState } from 'react';
import { drawPrint } from '../engine/booth';
import { Renderer } from '../engine/renderer';
import { BOOTH_LAYOUTS, cropToShot, PAPERS, type BoothLayout, type Paper } from '../lib/booth';
import { defaultSettings } from '../lib/defaults';
import { downloadBlob } from '../lib/files';
import { formatStamp } from '../lib/stamp';
import type { Template } from '../lib/types';
import { Icon } from './Icon';
import { TemplatePreview } from './TemplateList';

interface Props {
  looks: Template[];
  /** Shown in the look previews until the camera is on. */
  sample: ImageBitmap | null;
  onClose: () => void;
  /** Opens the shots in the editor, without the look burned in, so it can still be changed. */
  onEdit: (files: File[], look: Template | null) => void;
  onMessage: (text: string) => void;
}

const COUNT_FROM = 3;
const NEUTRAL = defaultSettings();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function cameraProblem(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError') return 'The camera is blocked. Allow it for this site in your browser, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found. Connect one, then try again.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it, then try again.';
  return `Couldn't start the camera${e instanceof Error ? `: ${e.message}` : ''}`;
}

/** The frame as a picture, turned back from the mirror view so writing reads the right way round. */
function capture(frame: HTMLCanvasElement, mirrored: boolean): Promise<ImageBitmap> {
  const c = document.createElement('canvas');
  c.width = frame.width;
  c.height = frame.height;
  const ctx = c.getContext('2d')!;
  if (mirrored) ctx.setTransform(-1, 0, 0, 1, c.width, 0);
  ctx.drawImage(frame, 0, 0);
  return createImageBitmap(c);
}

const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the picture'))), 'image/jpeg', 0.95),
  );

export function Booth({ looks, sample, onClose, onEdit, onMessage }: Props) {
  const [look, setLook] = useState<Template | null>(looks[0] ?? null);
  const [layout, setLayout] = useState<BoothLayout>(BOOTH_LAYOUTS[0]);
  const [paper, setPaper] = useState<Paper>(PAPERS[0]);
  const [caption, setCaption] = useState('');
  const [shots, setShots] = useState<ImageBitmap[]>([]);
  const [takenAt, setTakenAt] = useState(0);
  const [stage, setStage] = useState<'live' | 'shooting' | 'done'>('live');
  const [count, setCount] = useState(0);
  const [taken, setTaken] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [cameras, setCameras] = useState<string[]>([]);
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<ImageBitmap | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const print = useRef<HTMLCanvasElement>(null);
  /** The cropped, mirrored camera frame before any look. */
  const work = useRef<HTMLCanvasElement | null>(null);
  const mirrored = useRef(true);
  const settings = look?.settings ?? NEUTRAL;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  /** Goes up to stop a countdown that is still running. */
  const session = useRef(0);
  const filming = stage !== 'done';

  // The camera is on only while there is something to film, so its light goes off with the last shot.
  useEffect(() => {
    if (!filming) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let frame = 0;
    let renderer: Renderer | null = null;
    setReady(false);
    setError(null);

    const start = async () => {
      if (!navigator.mediaDevices) throw new Error('this page needs a secure (https) address');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 1440 }, height: { ideal: 1080 }, ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: 'user' }) },
      });
      const stop = () => stream?.getTracks().forEach((t) => t.stop());
      if (stopped) return stop(); // closed while the browser was asking
      const track = stream.getVideoTracks()[0];
      track.addEventListener('ended', () => {
        if (stopped) return;
        session.current++;
        setStage('live');
        setReady(false);
        setError('The camera was disconnected.');
      });
      // People expect to see themselves as in a mirror; a phone's back camera must not be flipped.
      const mirror = track.getSettings().facingMode !== 'environment';
      mirrored.current = mirror;
      const v = video.current!;
      v.srcObject = stream;
      await v.play();
      if (stopped) return;
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId);
      if (stopped) return;
      setCameras(list.map((d) => d.deviceId));

      renderer = new Renderer(document.createElement('canvas'));
      const c = (work.current ??= document.createElement('canvas'));
      let first = true;
      const draw = () => {
        frame = requestAnimationFrame(draw);
        if (!renderer || v.readyState < 2 || !v.videoWidth || !live.current) return;
        const crop = cropToShot(v.videoWidth, v.videoHeight);
        if (c.width !== crop.w || c.height !== crop.h) {
          c.width = crop.w;
          c.height = crop.h;
        }
        const ctx = c.getContext('2d')!;
        // Flip the picture here and not with CSS, which would flip the date stamp too.
        ctx.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? c.width : 0, 0);
        ctx.drawImage(v, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
        renderer.setImage(c);
        renderer.stampDate = Date.now();
        renderer.render(settingsRef.current);
        if (live.current.width !== c.width || live.current.height !== c.height) {
          live.current.width = c.width;
          live.current.height = c.height;
        }
        live.current.getContext('2d')!.drawImage(renderer.canvas, 0, 0);
        if (first) {
          first = false;
          setReady(true);
          // Cameras start dark and take a moment to adjust, so wait before using a frame for the previews.
          void sleep(900).then(async () => {
            if (stopped) return;
            const small = await createImageBitmap(c, { resizeWidth: 240, resizeHeight: 180 });
            if (stopped) small.close();
            else setSnapshot(small);
          });
        }
      };
      draw();
    };
    start().catch((e) => {
      stream?.getTracks().forEach((t) => t.stop());
      if (!stopped) setError(cameraProblem(e));
    });

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      renderer?.dispose();
    };
  }, [filming, cameraId, attempt]);

  // Stop the countdown when the booth closes.
  useEffect(
    () => () => {
      session.current++;
    },
    [],
  );

  // Escape leaves, and no key reaches the editor behind.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const shoot = async () => {
    const run = ++session.current;
    const got: ImageBitmap[] = [];
    const canceled = () => {
      if (run === session.current) return false;
      got.forEach((b) => b.close());
      return true;
    };
    setStage('shooting');
    setTaken(0);
    for (let i = 0; i < layout.shots; i++) {
      for (let n = COUNT_FROM; n > 0; n--) {
        setCount(n);
        await sleep(1000);
        if (canceled()) return;
      }
      setCount(0);
      got.push(await capture(work.current!, mirrored.current));
      setTaken(i + 1);
      await sleep(700); // time to see the flash before the next countdown
      if (canceled()) return;
    }
    setTakenAt(Date.now());
    setShots(got);
    setStage('done');
  };

  const cancel = () => {
    session.current++;
    setCount(0);
    setStage('live');
  };

  const retake = () => {
    shots.forEach((b) => b.close());
    setShots([]);
    setStage('live');
  };

  const words = caption.trim() || (takenAt ? formatStamp(takenAt, 'dmy') : '');
  useEffect(() => {
    if (stage === 'done' && shots.length && print.current) drawPrint(print.current, { shots, settings, layout, paper, caption: words, takenAt });
  }, [stage, shots, settings, layout, paper, words, takenAt]);

  const save = async () => {
    try {
      downloadBlob(await toJpeg(print.current!), `photo-booth-${takenAt}.jpg`);
      onMessage('Saved your print');
    } catch (e) {
      onMessage(cameraProblem(e));
    }
  };

  const edit = async () => {
    const files: File[] = [];
    for (const [i, shot] of shots.entries()) {
      const c = document.createElement('canvas');
      c.width = shot.width;
      c.height = shot.height;
      c.getContext('2d')!.drawImage(shot, 0, 0);
      files.push(new File([await toJpeg(c)], `booth-${i + 1}.jpg`, { type: 'image/jpeg', lastModified: takenAt }));
    }
    onEdit(files, look);
  };

  const previewBitmap = shots[0] ?? snapshot ?? sample;
  const strip = useMemo(
    () => (
      <div className="look-strip">
        <div className="look-family">
          <div className="look-row">
            <button className={`look${!look ? ' is-active' : ''}`} aria-pressed={!look} onClick={() => setLook(null)}>
              <TemplatePreview bitmap={previewBitmap} settings={null} />
              <span className="look-label">No look</span>
            </button>
            {looks.map((t) => (
              <button key={t.id} className={`look${look?.id === t.id ? ' is-active' : ''}`} aria-pressed={look?.id === t.id} title={t.note} onClick={() => setLook(t)}>
                <TemplatePreview bitmap={previewBitmap} settings={t.settings} />
                <span className="look-label">{t.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    ),
    [looks, look, previewBitmap],
  );

  return (
    <div className="booth" role="dialog" aria-modal="true" aria-labelledby="booth-title">
      <header className="booth-head">
        <h2 id="booth-title">Photo booth</h2>
        <span className="muted booth-note">Pictures stay on this device</span>
        <button className="icon-btn" onClick={onClose} aria-label="Close photo booth" title="Close (Esc)">
          <Icon name="close" />
        </button>
      </header>

      <div className="booth-stage">
        {filming ? (
          <>
            <video ref={video} className="video-src" playsInline muted aria-hidden />
            <div className="booth-live" style={{ visibility: ready && !error ? 'visible' : 'hidden' }}>
              <canvas ref={live} />
              {stage === 'shooting' && count > 0 && (
                <span key={`${taken}-${count}`} className="booth-count" role="status">
                  {count}
                </span>
              )}
              {stage === 'shooting' && taken > 0 && count === 0 && <span key={taken} className="booth-flash" aria-hidden />}
              {stage === 'shooting' && layout.shots > 1 && (
                <span className="frame-label left">
                  {Math.min(taken + (count > 0 ? 1 : 0), layout.shots)} of {layout.shots}
                </span>
              )}
            </div>
            {!ready && !error && <p className="booth-message muted">Starting the camera. Your browser may ask for permission.</p>}
            {error && (
              <div className="booth-message">
                <p>{error}</p>
                <button className="btn" onClick={() => setAttempt(attempt + 1)}>
                  Try again
                </button>
              </div>
            )}
          </>
        ) : (
          <canvas ref={print} className="booth-print" role="img" aria-label={`Your ${layout.label.toLowerCase()} print`} />
        )}
      </div>

      <div className="booth-panel">
        {stage !== 'shooting' && (
          <>
            {strip}
            <div className="booth-options">
              <div className="seg small" role="group" aria-label="Layout">
                {BOOTH_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    className={`seg-btn${layout.id === l.id ? ' is-active' : ''}`}
                    aria-pressed={layout.id === l.id}
                    disabled={stage === 'done' && l.shots > shots.length}
                    onClick={() => setLayout(l)}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              {stage === 'done' && (
                <>
                  <div className="papers" role="group" aria-label="Paper color">
                    {PAPERS.map((p) => (
                      <button
                        key={p.id}
                        className={`paper${paper.id === p.id ? ' is-active' : ''}`}
                        style={{ background: p.paper }}
                        aria-pressed={paper.id === p.id}
                        aria-label={`${p.label} paper`}
                        title={p.label}
                        onClick={() => setPaper(p)}
                      />
                    ))}
                  </div>
                  <input value={caption} maxLength={40} placeholder="Caption (or the date)" aria-label="Caption" onChange={(e) => setCaption(e.target.value)} />
                </>
              )}
            </div>
          </>
        )}
        <div className="booth-actions">
          {stage === 'live' && (
            <>
              <button className="btn btn-accent btn-lg" disabled={!ready || !!error} onClick={shoot}>
                {layout.shots === 1 ? 'Take the photo' : `Take ${layout.shots} photos`}
              </button>
              {cameras.length > 1 && (
                <button
                  className="btn"
                  onClick={() => {
                    const id = cameraId ?? (video.current?.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings().deviceId ?? '';
                    setCameraId(cameras[(cameras.indexOf(id) + 1) % cameras.length]);
                  }}
                >
                  Switch camera
                </button>
              )}
            </>
          )}
          {stage === 'shooting' && (
            <button className="btn btn-lg" onClick={cancel}>
              Cancel
            </button>
          )}
          {stage === 'done' && (
            <>
              <button className="btn btn-lg" onClick={retake}>
                Retake
              </button>
              <button className="btn btn-lg" onClick={edit}>
                Edit {shots.length === 1 ? 'photo' : 'photos'}
              </button>
              <button className="btn btn-accent btn-lg" onClick={save}>
                Save
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
