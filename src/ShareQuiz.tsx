import { useRef, useState } from "react";
import { Copy, Share2, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

export function ShareQuiz({
  url,
  title,
  locked,
  finished,
}: {
  url: string;
  title: string;
  locked: boolean;
  finished: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  function selectLink() {
    field.current?.focus();
    field.current?.select();
    setMessage("Link selected. Use your device’s Copy command.");
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Quiz link copied.");
    } catch {
      selectLink();
    }
  }

  async function share() {
    try {
      await navigator.share({ title, text: "Join my quiz on GoQuiz", url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        selectLink();
    }
  }

  return (
    <>
      <button
        className="shareTrigger"
        aria-haspopup="dialog"
        onClick={() => {
          setMessage("");
          dialog.current?.showModal();
        }}
      >
        <Share2 /> Share quiz link
      </button>
      <dialog ref={dialog} className="shareDialog" aria-labelledby="shareTitle">
        <div className="column">
          <div className="row spread">
            <h2 id="shareTitle">Share quiz link</h2>
            <button
              aria-label="Close sharing"
              className="icon"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          {finished ? (
            <div className="notice">
              This quiz has ended. The same link works again when you start a
              rematch.
            </div>
          ) : (
            locked && (
              <div className="notice">
                Unlock the room to let new players join.
              </div>
            )
          )}
          <QRCodeSVG
            size={176}
            marginSize={3}
            value={url}
            title="Scan to join this quiz"
          />
          <label>
            Player link
            <input
              ref={field}
              value={url}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button className="primary wide" onClick={copyLink}>
            <Copy />
            Copy link
          </button>
          {typeof navigator.share === "function" && (
            <button onClick={share}>
              <Share2 />
              Share via apps
            </button>
          )}
          <span className="center" role="status">
            {message}
          </span>
        </div>
      </dialog>
    </>
  );
}
