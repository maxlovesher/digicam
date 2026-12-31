import { useEffect, useMemo, useRef, useState } from 'react';
import { FrameMixer } from '../engine/motion';
import { canRecord, record, type Recording } from '../engine/recorder';
import { Renderer } from '../engine/renderer';
import { drawThumb } from '../engine/thumbs';
import { bodyOf, cameraProblem, cropToFrame, isDark, liveSize, nextOf, savedMessage, saveFiles, savesByShare, shotName, TIMERS, ZOOMS, type Shot, type ShotKind } from '../lib/camera';
import { inAndroidApp, isAndroid, isApplePhone } from '../lib/device';
import { withJpegDate } from '../lib/exif';
import { downloadBlob, formatTime } from '../lib/files';
import { loadAutoSave, newId, storeAutoSave } from '../lib/storage';
import type { Settings, Template } from '../lib/types';
import { CameraRoll } from './CameraRoll';
import { Icon } from './Icon';
import { TemplatePreview } from './TemplateList';

interface Props {
  /** The digicams to pick from, in the order they're shown. */
  groups: { label: string; templates: Template[] }[];
  /** Shown in the previews until the camera is on. */
  sample: ImageBitmap | null;
  /** Newest first. The app keeps them, so closing the camera loses nothing. */
  shots: Shot[];
  onShot: (shot: Shot) => void;
  onSaved: (ids: string[]) => void;
  onDelete: (id: string) => void;
  onEdit: (shot: Shot) => void;
  onClose: () => void;
  onMessage: (text: string) => void;
}

/** Shortest time between two frames, in ms: about 30 a second, also on 120 Hz screens. */
const FRAME_MS = 28;
/** How long the light is on before the picture, so the camera can adjust to it. */
const FLASH_MS = 450;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the picture'))), 'image/jpeg', quality));

function sizeTo(canvas: HTMLCanvasElement, w: number, h: number) {
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
}

/** Fills the target even if the phone was turned in the meantime: a video can't change size halfway. */
function drawCover(target: HTMLCanvasElement, src: HTMLCanvasElement) {
  const scale = Math.max(target.width / src.width, target.height / src.height);
  const w = src.width * scale;
  const h = src.height * scale;
  target.getContext('2d')!.drawImage(src, (target.width - w) / 2, (target.height - h) / 2, w, h);
}

/** The camera's own light. Only the back camera of a phone has one, and not every browser offers it. */
const hasTorch = (track: MediaStreamTrack) => !!(track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch;
const setTorch = (track: MediaStreamTrack, on: boolean) => track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => {});

export function Camera({ groups, sample, shots, onShot, onSaved, onDelete, onEdit, onClose, onMessage }: Props) {
  const [digicam, setDigicam] = useState(groups[0].templates[0]);
  const [mode, setMode] = useState<ShotKind>('photo');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<{ facing: 'user' | 'environment' } | { id: string }>({ facing: 'environment' });
  const [cameras, setCameras] = useState<string[]>([]);
  const [upright, setUpright] = useState(false);
  const [torch, setTorchThere] = useState(false);
  const [flash, setFlash] = useState(false);
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>(0);
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(1);
  const [date, setDate] = useState<boolean | null>(null); // null = whatever the digicam does
  const [wantMic, setWantMic] = useState(true);
  const [mic, setMic] = useState<MediaStreamTrack | null>(null);
  const [micAsking, setMicAsking] = useState(false);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lit, setLit] = useState(false);
  const [blink, setBlink] = useState(0);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [rollOpen, setRollOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  /** An iPhone would open its share sheet after every shot, and web views inside apps can't save at all. */
  const [canAutoSave] = useState(() => !isApplePhone() && !inAndroidApp());
  const [autoSave, setAutoSave] = useState(loadAutoSave);
  /** How to save, or where the photos went, is worth saying once, not after every shot. */
  const told = useRef(false);
  const [snapshot, setSnapshot] = useState<ImageBitmap | null>(null);

  const video = useRef<HTMLVideoElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  /** What a recording films: the picture without the mirror. */
  const film = useRef<HTMLCanvasElement>(null);
  /** The live frame before the look, with any trails in it. */
  const mixed = useRef<HTMLCanvasElement | null>(null);
  /** Draws the current frame, without the mirror, onto the film. */
  const expose = useRef<() => void>(() => {});
  const track = useRef<MediaStreamTrack | null>(null);
  const clip = useRef<{ rec: Recording; startedAt: number; look: Template; poster: string } | null>(null);
  /** Goes up to call off a countdown. */
  const session = useRef(0);

  const dateOn = date ?? digicam.settings.digicam.stamp > 0;
  const look = useMemo<Template>(() => {
    const settings: Settings = { ...digicam.settings, digicam: { ...digicam.settings.digicam, stamp: dateOn ? 100 : 0 } };
    return { ...digicam, settings };
  }, [digicam, dateOn]);

  /** The newest values, for the frame loop and for callbacks that outlive a render. */
  const now = useRef({ look, zoom, rollOpen, autoSave, onShot, onSaved, onMessage });
  now.current = { look, zoom, rollOpen, autoSave: autoSave && canAutoSave, onShot, onSaved, onMessage };

  // ---------- the live picture ----------

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let renderer: Renderer | null = null;
    let frame = 0;
    let last = 0;
    setReady(false);
    setError(null);
    setTorchThere(false);

    const start = async () => {
      if (!navigator.mediaDevices) throw new Error('this page needs a secure (https) address');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1440 },
          frameRate: { ideal: 30 },
          ...('id' in source ? { deviceId: { exact: source.id } } : { facingMode: source.facing }),
        },
      });
      const t = stream.getVideoTracks()[0];
      if (stopped) return t.stop(); // closed while the browser was asking
      track.current = t;
      t.addEventListener('ended', () => {
        if (stopped) return;
        session.current++;
        void stopRecording();
        setReady(false);
        setError('The camera was disconnected.');
      });
      const v = video.current!;
      v.srcObject = stream;
      await v.play();
      if (stopped) return;
      setTorchThere(hasTorch(t));
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId);
      if (stopped) return;
      setCameras(list.map((d) => d.deviceId));

      renderer = new Renderer();
      // People expect a mirror when they look at themselves. What gets saved is never mirrored.
      const mirror = t.getSettings().facingMode !== 'environment';
      const mixer = new FrameMixer();
      const work = mixer.canvas;
      mixed.current = work;
      expose.current = () => {
        if (!renderer || !film.current) return;
        if (renderer.mirror) {
          renderer.mirror = false;
          renderer.render(now.current.look.settings);
        }
        drawCover(film.current, renderer.canvas);
      };
      let first = true;
      const draw = (time: number) => {
        frame = requestAnimationFrame(draw);
        const { look, zoom, rollOpen } = now.current;
        if (time - last < FRAME_MS || rollOpen || !renderer || v.readyState < 2 || !v.videoWidth || !screen.current) return;
        last = time;
        const crop = cropToFrame(v.videoWidth, v.videoHeight, zoom);
        const size = liveSize(crop.w, crop.h);
        const moved = mixer.push(size.w, size.h, (performance.now() / 1000) % 200, look.settings.lofi, (ctx) =>
          ctx.drawImage(v, crop.x, crop.y, crop.w, crop.h, 0, 0, size.w, size.h),
        );
        if (!moved) return; // a choppy digicam keeps showing the last picture
        renderer.setImage(work);
        renderer.stampDate = Date.now();
        renderer.time = mixer.time;
        renderer.mirror = mirror;
        renderer.render(look.settings);
        sizeTo(screen.current, size.w, size.h);
        screen.current.getContext('2d')!.drawImage(renderer.canvas, 0, 0);
        if (clip.current) expose.current();
        setUpright(size.h > size.w);
        if (first) {
          first = false;
          setReady(true);
          // Cameras start dark and take a moment to adjust, so wait before using a frame for the previews.
          void sleep(900).then(async () => {
            if (stopped) return;
            const small = await createImageBitmap(work, { resizeWidth: 160, resizeHeight: Math.round((160 * work.height) / work.width) });
            if (stopped) small.close();
            else setSnapshot(small);
          });
        }
      };
      frame = requestAnimationFrame(draw);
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
      renderer = null;
    };
  }, [source, attempt]);

  // Ask for the microphone only once someone wants to film.
  useEffect(() => {
    if (mode !== 'video' || !wantMic || !ready) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    setMicAsking(true);
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        setMic(s.getAudioTracks()[0]);
        void video.current?.play().catch(() => {}); // iPhones can pause the picture when the sound starts
      })
      .catch(() => {
        if (stopped) return;
        setWantMic(false);
        now.current.onMessage('No microphone, so videos will be silent. Allow it in your browser and tap Sound to try again.');
      })
      .finally(() => {
        if (!stopped) setMicAsking(false);
      });
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
      setMic(null);
      setMicAsking(false);
    };
  }, [mode, wantMic, ready]);

  // ---------- taking pictures ----------

  const keep = (shot: Shot) => {
    const { autoSave, onShot, onSaved, onMessage } = now.current;
    onShot(shot);
    if (!autoSave && isAndroid() && !inAndroidApp()) {
      // People expect a camera to put its photos in the gallery, and lost them by not saving.
      if (!told.current) onMessage('Not in your gallery yet. Tap the orange button to save.');
      told.current = true;
    }
    if (!autoSave || document.hidden) return; // a page in the background can't start a download
    downloadBlob(shot.file, shot.file.name);
    onSaved([shot.id]);
    if (!told.current) onMessage(savedMessage([shot.file]));
    told.current = true;
  };

  const takePhoto = async () => {
    const v = video.current!;
    const at = Date.now();
    const crop = cropToFrame(v.videoWidth, v.videoHeight, zoom);
    const plain = document.createElement('canvas');
    if (look.settings.lofi.trails > 0 && mixed.current) {
      // Trails exist only in the live picture, so take that one even though it's smaller.
      sizeTo(plain, mixed.current.width, mixed.current.height);
      plain.getContext('2d')!.drawImage(mixed.current, 0, 0);
    } else {
      sizeTo(plain, crop.w, crop.h);
      plain.getContext('2d')!.drawImage(v, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
    }
    setBlink((n) => n + 1);
    const bitmap = await createImageBitmap(plain);
    const graded = document.createElement('canvas');
    drawThumb(graded, bitmap, look.settings, at);
    bitmap.close();
    // Not awaited: encoding is the slow part, and the next picture shouldn't have to wait for it.
    Promise.all([toJpeg(graded, 0.92), toJpeg(plain, 0.95)])
      .then(([plainDone, raw]) => {
        const done = withJpegDate(plainDone, at);
        const file = (b: Blob) => new File([b], shotName(at, b.type), { type: b.type, lastModified: at });
        const url = URL.createObjectURL(done);
        keep({ id: newId(), kind: 'photo', file: file(done), raw: file(raw), look, url, poster: url, seconds: 0, saved: false });
      })
      .catch((e) => now.current.onMessage(`Couldn't keep that photo: ${errorText(e)}`));
  };

  const startRecording = () => {
    const canvas = film.current!;
    sizeTo(canvas, screen.current!.width, screen.current!.height);
    expose.current(); // the first frame, also used as the thumbnail
    const rec = record(canvas, mic, (e) => {
      now.current.onMessage(`Recording stopped: ${errorText(e)}`);
      void stopRecording();
    });
    clip.current = { rec, startedAt: Date.now(), look, poster: canvas.toDataURL('image/jpeg', 0.7) };
    if (flash && torch && track.current) void setTorch(track.current, true);
    setSeconds(0);
    setRecording(true);
  };

  const stopRecording = async () => {
    const c = clip.current;
    if (!c) return;
    clip.current = null;
    setRecording(false);
    if (track.current?.readyState === 'live') void setTorch(track.current, false);
    const length = (Date.now() - c.startedAt) / 1000;
    const blob = await c.rec.stop();
    if (!blob.size) return now.current.onMessage('That clip was too short to keep');
    const file = new File([blob], shotName(c.startedAt, blob.type), { type: blob.type, lastModified: c.startedAt });
    keep({ id: newId(), kind: 'video', file, raw: null, look: c.look, url: URL.createObjectURL(blob), poster: c.poster, seconds: length, saved: false });
  };

  const press = async () => {
    if (recording) return stopRecording();
    if (count) {
      session.current++; // a second press calls the countdown off
      setCount(0);
      setBusy(false);
      return;
    }
    if (!ready || busy || (mode === 'video' && micAsking)) return;
    const run = ++session.current;
    const canceled = () => run !== session.current;
    setBusy(true);
    try {
      for (let n: number = timer; n > 0; n--) {
        setCount(n);
        await sleep(1000);
        if (canceled()) return;
      }
      setCount(0);
      if (mode === 'video') return startRecording();
      const light = track.current;
      if (flash) {
        if (torch && light) await setTorch(light, true);
        else setLit(true);
        await sleep(FLASH_MS);
      }
      try {
        if (!canceled()) await takePhoto();
      } finally {
        setLit(false);
        if (flash && torch && light) void setTorch(light, false);
      }
    } catch (e) {
      onMessage(`That didn't work: ${errorText(e)}`);
    } finally {
      if (!canceled()) {
        setBusy(false);
        setCount(0);
      }
    }
  };

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => clip.current && setSeconds((Date.now() - clip.current.startedAt) / 1000), 250);
    // Phones dim after half a minute without a touch, which would end the video.
    const lock = navigator.wakeLock?.request('screen').catch(() => null);
    return () => {
      clearInterval(id);
      void lock?.then((l) => l?.release());
    };
  }, [recording]);

  const stopRef = useRef(stopRecording);
  stopRef.current = stopRecording;
  useEffect(() => {
    // Browsers stop drawing in the background, so finish the clip instead of filming a frozen picture.
    const onVisibility = () => {
      if (document.hidden) {
        session.current++;
        setCount(0);
        setBusy(false);
        void stopRef.current();
      } else if (track.current?.readyState === 'ended') setAttempt((n) => n + 1);
      else void video.current?.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      session.current++;
      void stopRef.current(); // closing the camera keeps the clip
    };
  }, []);

  const facing = track.current?.getSettings().facingMode;
  const flip = () => {
    setZoom(1);
    // Phones have several back cameras, so switch sides there; computers go through the list.
    if (facing === 'user' || facing === 'environment') return setSource({ facing: facing === 'user' ? 'environment' : 'user' });
    const id = track.current?.getSettings().deviceId ?? '';
    setSource({ id: cameras[(cameras.indexOf(id) + 1) % cameras.length] });
  };

  // Escape leaves, Space takes the picture, and no key reaches the editor behind.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.key === 'Escape') {
      if (rollOpen) setRollOpen(false);
      else onClose();
    } else if (e.key === ' ' && !rollOpen && !e.repeat && !(e.target as Element).closest?.('button')) {
      e.preventDefault();
      void press();
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      keys.current(e);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // ---------- layout ----------

  const picker = useMemo(
    () => (
      <div className="look-strip">
        {groups.map((g) => (
          <div className="look-family" key={g.label} role="group" aria-label={g.label}>
            <span className="look-family-name">{g.label}</span>
            <div className="look-row">
              {g.templates.map((t) => (
                <button
                  key={t.id}
                  className={`look cam-pick${t.id === digicam.id ? ' is-active' : ''}`}
                  aria-pressed={t.id === digicam.id}
                  title={t.note}
                  onClick={(e) => {
                    setDigicam(t);
                    e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                  }}
                >
                  <span className="cam-pick-body" style={{ background: bodyOf(t) }}>
                    <TemplatePreview bitmap={snapshot ?? sample} settings={t.settings} />
                  </span>
                  <span className="look-label">{t.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    ),
    [groups, digicam, snapshot, sample],
  );

  const tool = (label: string, on: boolean, onClick: () => void, disabled = false, hint = label) => (
    <button className={`cam-tool${on ? ' is-on' : ''}`} aria-pressed={on} disabled={disabled} title={hint} onClick={onClick}>
      {label}
    </button>
  );
  const body = bodyOf(digicam);
  const latest = shots[0];
  const locked = recording || busy;

  /** Everything not saved yet, so a burst takes one tap as well. */
  const unsaved = shots.filter((s) => !s.saved);
  const saveShots = async () => {
    const files = unsaved.map((s) => s.file);
    setSaving(true);
    try {
      if (!(await saveFiles(files))) return;
      onSaved(unsaved.map((s) => s.id));
      if (!savesByShare(files)) onMessage(savedMessage(files));
    } catch (e) {
      onMessage(`Couldn't save: ${errorText(e)}`);
    } finally {
      setSaving(false);
    }
  };
  const saveLabel = !unsaved.length ? 'Saved' : unsaved.length > 1 ? `Save ${unsaved.length} shots` : `Save this ${unsaved[0].kind}`;

  return (
    <div className="cam" role="dialog" aria-modal="true" aria-label="Camera">
      <header className="cam-head" inert={rollOpen}>
        <button className="icon-btn" onClick={onClose} aria-label="Close camera" title="Close (Esc)">
          <Icon name="close" />
        </button>
        <div className="cam-tools">
          {tool('Flash', flash, () => setFlash(!flash), locked || (mode === 'video' && !torch), torch ? 'Flash' : 'Lights up the screen')}
          {tool(timer ? `Timer ${timer}s` : 'Timer', timer > 0, () => setTimer(nextOf(TIMERS, timer)), locked)}
          {tool('Date', dateOn, () => setDate(!dateOn), recording, 'Print the date on the picture')}
          {tool(`${zoom}×`, zoom > 1, () => setZoom(nextOf(ZOOMS, zoom)), false, 'Zoom')}
          {mode === 'video' && tool('Sound', wantMic, () => setWantMic(!wantMic), locked || micAsking, 'Record sound')}
        </div>
      </header>

      <div className="cam-stage" inert={rollOpen}>
        <video ref={video} className="video-src" playsInline muted aria-hidden />
        <canvas ref={film} className="video-src" aria-hidden />
        <div className={`cam-body${isDark(body) ? ' is-dark' : ''}`} style={{ background: body, '--ratio': upright ? 3 / 4 : 4 / 3 } as React.CSSProperties}>
          <div className="cam-screen">
            <canvas ref={screen} style={{ visibility: ready && !error ? 'visible' : 'hidden' }} role="img" aria-label="Live camera picture" />
            {ready && !error && <span className="cam-focus" aria-hidden />}
            {recording && (
              <span className="cam-rec" role="timer">
                {formatTime(seconds)}
              </span>
            )}
            {count > 0 && (
              <span key={count} className="booth-count" role="status">
                {count}
              </span>
            )}
            {blink > 0 && <span key={blink} className="cam-blink" aria-hidden />}
            {!ready && !error && <p className="cam-message">Starting the camera. Your browser may ask for permission.</p>}
            {error && (
              <div className="cam-message">
                <p>{error}</p>
                <button className="btn" onClick={() => setAttempt(attempt + 1)}>
                  Try again
                </button>
              </div>
            )}
          </div>
          <span className="cam-name">{digicam.name}</span>
        </div>
      </div>

      <div className="cam-panel" inert={rollOpen}>
        <div className="cam-picker" inert={recording}>
          {picker}
        </div>
        <div className="cam-mode">
          <div className="seg small" role="group" aria-label="Photo or video">
            {(['photo', 'video'] as const).map((m) => (
              <button key={m} className={`seg-btn${mode === m ? ' is-active' : ''}`} aria-pressed={mode === m} disabled={locked || (m === 'video' && !canRecord())} onClick={() => setMode(m)}>
                {m === 'photo' ? 'Photo' : 'Video'}
              </button>
            ))}
          </div>
          {canAutoSave &&
            tool(
              'Auto-save',
              autoSave,
              () => {
                setAutoSave(!autoSave);
                storeAutoSave(!autoSave);
                told.current = false; // the other way of saving has its own hint
              },
              locked,
              'Save every shot as soon as it’s taken',
            )}
        </div>
        <div className="cam-controls">
          {latest ? (
            <button className="cam-last" onClick={() => setRollOpen(true)} disabled={locked} aria-label={`See your ${shots.length} shots`} title="Your shots">
              <img src={latest.poster} alt="" />
              <span className="cam-badge">{shots.length}</span>
            </button>
          ) : (
            <span />
          )}
          <button
            className={`cam-shutter is-${mode}${recording ? ' is-recording' : ''}`}
            onClick={press}
            disabled={!ready || !!error || (busy && !count) || (mode === 'video' && micAsking)}
            aria-label={recording ? 'Stop recording' : count ? 'Cancel the timer' : mode === 'photo' ? 'Take a photo' : 'Record a video'}
          >
            <span />
          </button>
          <div className="cam-side">
            {latest && (
              <button className="cam-round cam-save" onClick={saveShots} disabled={locked || saving || !unsaved.length} aria-label={saveLabel} title={saveLabel}>
                <Icon name={unsaved.length ? 'import' : 'check'} />
                {unsaved.length > 1 && <span className="cam-badge">{unsaved.length}</span>}
              </button>
            )}
            {cameras.length > 1 && (
              <button className="cam-round" onClick={flip} disabled={locked || !ready} aria-label="Switch camera" title="Switch camera">
                <Icon name="flip" />
              </button>
            )}
          </div>
        </div>
      </div>

      {lit && <div className="cam-light" aria-hidden />}
      {rollOpen && (
        <CameraRoll shots={shots} onClose={() => setRollOpen(false)} onSaved={onSaved} onDelete={onDelete} onEdit={onEdit} onMessage={onMessage} />
      )}
    </div>
  );
}
