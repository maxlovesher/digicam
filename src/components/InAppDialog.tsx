import { browserLink } from '../lib/device';

/** Shown before anything is made, because photos taken inside such an app would be lost on the way to the browser. */
export function InAppDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="in-app-title">
        <header className="modal-head">
          <h2 id="in-app-title">Open DiGICam in your browser</h2>
        </header>
        <div className="modal-body">
          <p>You opened this page inside another app, and photos can’t be saved to your phone from here.</p>
          <p className="muted">If the button does nothing, open this app’s menu (usually three dots at the top) and choose to open the page in your browser.</p>
          <div className="modal-actions">
            <a className="btn btn-accent" href={browserLink()}>
              Open in browser
            </a>
            <button className="btn" onClick={onClose}>
              Stay here
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
