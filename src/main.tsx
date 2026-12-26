import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowLeft,
  Presentation,
  CircleHelp,
  Crown,
  Users,
  Trophy,
  FileUp,
  X,
  Check,
} from "lucide-react";
import Editor from "./Editor";
import EmojiPicker from "./EmojiPicker";
import { Live } from "./Live";
import {
  go,
  recent,
  cleanExpired,
  request,
  openRoom,
  load,
  store,
} from "./utils";
import "@fontsource-variable/nunito";
import "./style.css";

function Home({ code }: { code?: string }) {
  const [pin, enter] = useState(""),
    [name, setName] = useState(""),
    [emoji, setEmoji] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [title, setTitle] = useState("");
  const rooms = recent();
  useEffect(() => {
    if (code)
      request("/" + code)
        .then((d) => setTitle(d.title))
        .catch((e) => fail(e.message));
  }, [code]);
  async function join() {
    if (!code && pin.length !== 6) {
      fail("Enter all 6 digits of the room code.");
      return;
    }
    wait(true);
    fail("");
    try {
      if (!code) {
        await request("/" + pin);
        go("join/" + pin);
      } else {
        const data = await request("/" + code + "/join", { name, emoji });
        openRoom({ ...data, code, title, host: false });
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className={code ? "home joining" : "home"}>
      <div className="landing">
        <div className="intro">
          <img className="hero" src="/celebrate.svg" alt="" />
          {!code && (
            <>
              <h1>Live quizzes for everyone</h1>
              <p>
                Host a free quiz for your class, team or game night. Play on any
                phone, no account needed.
              </p>
            </>
          )}
        </div>
        <div className="entry">
          {code ? (
            <>
              <button className="plain" onClick={() => go()}>
                <ArrowLeft />
                Back
              </button>
              <h1>{title || "Join a quiz"}</h1>
              <p>
                Room code <strong>{code}</strong>
              </p>
            </>
          ) : (
            <h2>Join a quiz</h2>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              join();
            }}
            className="column"
          >
            {code ? (
              <>
                <EmojiPicker value={emoji} onChange={setEmoji} />
                <div>
                  <label htmlFor="player-name">Your name</label>
                  <div className="playerName">
                    {emoji && <span aria-hidden="true">{emoji}</span>}
                    <input
                      id="player-name"
                      aria-describedby="phone-hint"
                      autoComplete="off"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="First name or nickname"
                      maxLength={64}
                      required
                    />
                  </div>
                  <p id="phone-hint">
                    Please add your phone number after your name, like{" "}
                    <b>Asha 9876543210</b>.
                  </p>
                </div>
              </>
            ) : (
              <label>
                Enter the 6-digit room code
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  className="pin"
                  value={pin}
                  onChange={(e) => {
                    enter(e.target.value.replace(/\D/g, "").slice(0, 6));
                    fail("");
                  }}
                  placeholder="000000"
                />
              </label>
            )}
            {error && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
            <button
              className="primary wide"
              disabled={busy || (!!code && !title)}
            >
              {busy ? "Connecting…" : code ? "Join quiz" : "Continue"}{" "}
              <ArrowRight />
            </button>
          </form>
          {!code && (
            <>
              <div className="or">or</div>
              <button className="wide" onClick={() => go("create")}>
                <Presentation />
                Host a quiz
              </button>
            </>
          )}
        </div>
      </div>
      {!code && rooms.length > 0 && (
        <details className="history">
          <summary>Return to a recent room</summary>
          <div className="column">
            {rooms.map((t) => (
              <button key={t.token} onClick={() => openRoom(t)}>
                {t.title} · {t.code} · {t.host ? "Host" : "Player"}
              </button>
            ))}
          </div>
        </details>
      )}
      {!code && (
        <ul className="features">
          <li>
            <Users /> Up to 100 players
          </li>
          <li>
            <FileUp /> Import quiz questions
          </li>
          <li>
            <Trophy /> Live leaderboards
          </li>
        </ul>
      )}
    </main>
  );
}
function Plans() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="tryPro"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <Crown size={20} /> Try Pro
      </button>
      <dialog className="plans" ref={dialog} aria-labelledby="plans-title">
        <div className="row spread">
          <h2 id="plans-title">GoQuiz plans</h2>
          <button
            className="icon"
            aria-label="Close plans"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <div className="comparison">
          <section>
            <h3>Free</h3>
            <p>Available now</p>
            <ul>
              <li>
                <Check /> Up to 100 players per room
              </li>
              <li>
                <Check /> Create or import quizzes
              </li>
              <li>
                <Check /> Timers and live leaderboards
              </li>
              <li>
                <Check /> Download quiz results
              </li>
            </ul>
            <button className="primary" onClick={() => dialog.current?.close()}>
              Continue for free
            </button>
          </section>
          <section className="proPlan">
            <h3>
              <Crown /> Pro
            </h3>
            <p>Planned benefits</p>
            <ul>
              <li>
                <Check /> Everything in Free
              </li>
              <li>
                <Check /> Larger quiz rooms
              </li>
              <li>
                <Check /> Custom logos and colours
              </li>
              <li>
                <Check /> Shared team quiz library
              </li>
            </ul>
            <strong>Coming soon</strong>
          </section>
        </div>
      </dialog>
    </>
  );
}
function App() {
  const [page, show] = useState(location.hash.slice(2));
  const [large, resize] = useState(() => !!load<boolean>("goquiz:large"));
  const help = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const change = () => {
      show(location.hash.slice(2));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("large", large);
    store("goquiz:large", large);
  }, [large]);
  useEffect(() => {
    document
      .querySelector<HTMLElement>("main h1")
      ?.setAttribute("tabindex", "-1");
    if (page)
      document
        .querySelector<HTMLElement>("main h1")
        ?.focus({ preventScroll: true });
  }, [page]);
  const join = page.match(/^join\/(\d{6})$/);
  return (
    <>
      <header>
        <a href="#/" className="brand" aria-label="GoQuiz home">
          <img src="/mark.svg" alt="" />
          GoQuiz
        </a>
        <div className="row">
          <button
            className="plain"
            aria-label="Larger text"
            aria-pressed={large}
            onClick={() => resize(!large)}
          >
            <b>Aa</b>
            <span>Large text</span>
            {large && <Check />}
          </button>
          <button
            aria-label="Help"
            className="plain"
            onClick={() => help.current?.showModal()}
          >
            <CircleHelp />
            <span>Help</span>
          </button>
          <Plans />
        </div>
      </header>
      <dialog ref={help} aria-labelledby="help-title">
        <div className="row spread">
          <h2 id="help-title">How to play</h2>
          <button aria-label="Close help" onClick={() => help.current?.close()}>
            <X />
          </button>
        </div>
        <h3>Joining a quiz</h3>
        <p>
          Enter the 6 digits shown by your host or scan the QR code with your
          phone camera. Type your name and wait for the quiz to begin.
        </p>
        <p>
          Pick an answer and press Submit answer before time runs out. You can
          change your choice until you submit. The host sets the points for a
          correct answer. If there’s a speed bonus, submitting sooner earns more
          points. Wrong or missed answers earn zero.
        </p>
        <h3>Hosting a quiz</h3>
        <p>
          Choose Host a quiz. Write your own questions, import a file or add a
          practice quiz. Open the lobby, share the room code, then press Start
          quiz. Share quiz link stays at the top of the room. After each reveal,
          advance directly or choose Show leaderboard. Once the quiz ends, only
          the host can open Results or download the scores.
        </p>
        <p>
          Use the GoQuiz logo to go home. You can return to recent rooms on this
          browser for up to 48 hours.
        </p>
        <button className="primary wide" onClick={() => help.current?.close()}>
          Got it
        </button>
      </dialog>
      {page === "create" ? (
        <Editor />
      ) : /^(play|host)\/\d{6}$/.test(page) ? (
        <Live page={page} key={page} />
      ) : (
        <Home key={page} code={join?.[1]} />
      )}
    </>
  );
}
cleanExpired();
window.addEventListener("pageshow", cleanExpired);
setInterval(cleanExpired, 60000);
createRoot(document.getElementById("root")!).render(<App />);
