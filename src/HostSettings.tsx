import { useRef } from "react";
import { Settings, X } from "lucide-react";

/** Live host dialog for configuring leaderboard visibility during a session. */
export function HostSettings({
  showRankings,
  disabled,
  onToggleRankings,
}: {
  showRankings: boolean;
  disabled: boolean;
  onToggleRankings: (next: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        className="settingsTrigger"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <Settings /> Settings
      </button>
      <dialog
        ref={dialog}
        className="shareDialog"
        aria-labelledby="settingsTitle"
      >
        <div className="column">
          <div className="row spread">
            <h2 id="settingsTitle">Quiz settings</h2>
            <button
              aria-label="Close settings"
              className="icon"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <label className="toggleRow">
            <input
              type="checkbox"
              checked={showRankings}
              disabled={disabled}
              onChange={(e) => onToggleRankings(e.target.checked)}
            />
            <span>
              <strong>Show final rankings &amp; podium</strong>
              <small>
                Off by default: the final leaderboard only lists the top 10
                participants without podium, ranks, or scores. Turn on to show
                the podium, rankings, and winner celebration.
              </small>
            </span>
          </label>
          <p className="hint">
            You can change this anytime, even after the quiz ends. CSV exports
            always include full scores.
          </p>
          <button
            className="primary wide"
            onClick={() => dialog.current?.close()}
          >
            Done
          </button>
        </div>
      </dialog>
    </>
  );
}
