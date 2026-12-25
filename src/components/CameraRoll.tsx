import { useEffect, useState } from 'react';
import { canShare, savesByShare, type Shot } from '../lib/camera';
import { downloadBlob, formatTime } from '../lib/files';
import { Icon } from './Icon';

interface Props {
  shots: Shot[];
  onClose: () => void;
  onSaved: (ids: string[]) => void;
  onDelete: (id: string) => void;
  onEdit: (shot: Shot) => void;
  onMessage: (text: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The pictures and clips taken so far: look at them, then save, share, edit or delete. */
export function CameraRoll({ shots, onClose, onSaved, onDelete, onEdit, onMessage }: Props) {
  const [id, setId] = useState(shots[0]?.id);
  const index = Math.max(0, shots.findIndex((s) => s.id === id));
  const shot = shots[index];

  // After the last one is deleted there is nothing left to show.
  useEffect(() => {
    if (!shot) onClose();
  }, [shot, onClose]);
  if (!shot) return null;

  const files = [shot.file];
  const all = shots.map((s) => s.file);
  const ids = shots.map((s) => s.id);

  /** True once shared; false when the person closed the share sheet. */
  const share = async (list: File[]) => {
    try {
      await navigator.share({ files: list });
      return true;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return false;
      throw e;
    }
  };

  const save = async (list: File[], which: string[]) => {
    try {
      if (savesByShare(list)) {
        if (await share(list)) onSaved(which);
        return;
      }
      for (const [i, f] of list.entries()) {
        if (i) await sleep(300); // browsers drop downloads that start all at once
        downloadBlob(f, f.name);
      }
      onSaved(which);
      onMessage(list.length === 1 ? `Saved ${list[0].name}` : `Saved ${list.length} files`);
    } catch (e) {
      onMessage(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const remove = () => {
    if (!shot.saved && !confirm(`Delete this ${shot.kind}? It hasn't been saved.`)) return;
    setId((shots[index + 1] ?? shots[index - 1])?.id);
    onDelete(shot.id);
  };

  return (
    <div className="roll" role="dialog" aria-modal="true" aria-label="Your shots">
      <header className="cam-head">
        <button className="btn btn-ghost" onClick={onClose} autoFocus>
          Back to camera
        </button>
        <span className="muted roll-count">
          {index + 1} of {shots.length}
        </span>
        {shots.length > 1 && (
          <button className="btn" onClick={() => save(all, ids)}>
            Save all
          </button>
        )}
      </header>
      <div className="roll-stage">
        {shot.kind === 'photo' ? (
          <img src={shot.url} alt={`Photo taken with ${shot.look.name}`} />
        ) : (
          <video key={shot.id} src={shot.url} poster={shot.poster} controls playsInline loop />
        )}
      </div>
      <div className="cam-panel">
        {shots.length > 1 && (
          <div className="look-strip">
            <div className="look-family">
              <div className="look-row">
                {shots.map((s, i) => (
                  <button
                    key={s.id}
                    className={`roll-thumb${s === shot ? ' is-active' : ''}`}
                    aria-pressed={s === shot}
                    aria-label={`${s.kind === 'photo' ? 'Photo' : 'Video'} ${i + 1}, ${s.look.name}`}
                    onClick={() => setId(s.id)}
                  >
                    <img src={s.poster} alt="" />
                    {s.kind === 'video' && <span>{formatTime(s.seconds)}</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <p className="muted small roll-note">
          {shot.look.name}
          {shot.saved ? ' · Saved' : ' · Not saved yet'}
        </p>
        <div className="roll-actions">
          <button className="btn btn-lg" onClick={remove}>
            Delete
          </button>
          <button className="btn btn-lg" onClick={() => onEdit(shot)}>
            Edit
          </button>
          {canShare(files) && !savesByShare(files) && (
            <button
              className="btn btn-lg"
              onClick={() =>
                share(files)
                  .then((ok) => ok && onSaved([shot.id]))
                  .catch((e) => onMessage(`Couldn't share: ${e instanceof Error ? e.message : String(e)}`))
              }
            >
              Share
            </button>
          )}
          <button className="btn btn-accent btn-lg" onClick={() => save(files, [shot.id])}>
            <Icon name="export" />
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
