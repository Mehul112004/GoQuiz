import { useState, useEffect, useRef } from "react";
import { ShareQuiz } from "./ShareQuiz";
import { QRCodeSVG } from "qrcode.react";
import {
  Trophy,
  Lock,
  LockOpen,
  Copy,
  Check,
  Play,
  Clock3,
  Download,
  RotateCcw,
  ArrowRight,
  Users,
  X,
  CheckCircle2,
  ListOrdered,
  Flag,
} from "lucide-react";
import { getTicket, api, download, go, type Ticket } from "./utils";
import { letters, type View } from "./shared";
function Timer({ end, offset }: { end: number; offset: number }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 200);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((end - now - offset) / 1000));
  return (
    <strong role="timer" className="clock">
      <Clock3 /> {left} s
    </strong>
  );
}
const trophies = ["Gold", "Silver", "Bronze"];
function Standings({ v }: { v: View }) {
  const rows = v.board!;
  const results = v.phase === "final";
  const mine = rows.find((row) => row.name === v.name);
  return (
    <>
      {mine && (
        <div className="notice" role="status">
          You’re #{mine.rank} of {rows.length} · {mine.score.toLocaleString()}{" "}
          points · {mine.correct} correct
        </div>
      )}
      <div
        className="card scores"
        tabIndex={0}
        role="region"
        aria-label={results ? "Quiz results" : "Leaderboard"}
      >
        <table className={results ? "resultsTable" : "rankTable"}>
          <caption className="sr">
            {results ? "Final results" : "Player rankings"}
          </caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Player</th>
              {results && (
                <>
                  <th scope="col">Correct / total</th>
                  <th scope="col">Time taken</th>
                </>
              )}
              <th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const trophy = !results && trophies[p.rank - 1];
              return (
                <tr key={p.name} className={p === mine ? "mine" : ""}>
                  <td>
                    <span className="rankNumber">
                      {p.rank}
                      {trophy && (
                        <Trophy
                          size={26}
                          role="img"
                          aria-label={trophy + " trophy"}
                          className={"cup" + p.rank}
                        />
                      )}
                    </span>
                  </td>
                  <td>
                    <strong>
                      {p.name}
                      {p === mine ? " (you)" : ""}
                    </strong>
                    {!results && p.change !== 0 && (
                      <small>
                        {" "}
                        {p.change > 0 ? "↑" : "↓"}
                        {Math.abs(p.change)}
                      </small>
                    )}
                  </td>
                  {results && (
                    <>
                      <td>
                        <span className="mobileLabel">Correct</span>
                        {p.correct} / {v.scoredQuestions?.length ?? v.total}
                      </td>
                      <td>
                        <span className="mobileLabel">Time taken</span>
                        {p.elapsedMs == null
                          ? "—"
                          : (p.elapsedMs / 1000).toFixed(2) + " s"}
                      </td>
                    </>
                  )}
                  <td>
                    <span className="mobileLabel">Points</span>
                    {p.score.toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function HostResults({ v }: { v: View }) {
  const [open, setOpen] = useState(false);
  const scored =
    v.scoredQuestions ?? Array.from({ length: v.total }, (_, i) => i + 1);
  return (
    <>
      <button
        className="primary wide"
        aria-expanded={open}
        aria-controls="host-results"
        onClick={() => setOpen(!open)}
      >
        <ListOrdered />
        {open ? "Hide results" : "Results"}
      </button>
      <section
        id="host-results"
        hidden={!open}
        className="column"
        aria-label="Host results"
      >
        <p className="hint">
          Time taken is the total time spent on submitted answers. Skipped
          questions add no time.{" "}
          {scored.length < v.total &&
            "Trial questions are excluded from results."}
        </p>
        {open && <Standings v={v} />}
      </section>
      <button
        onClick={() =>
          download(v.title + " results", [
            [
              "Rank",
              "Name",
              "Phone",
              "Score",
              "Correct",
              "Total questions",
              "Time taken (seconds)",
              ...scored.map((n) => "Question " + n),
            ],
            ...v.board!.map((p) => [
              p.rank,
              p.name,
              p.phone ?? "",
              p.score,
              p.correct,
              scored.length,
              p.elapsedMs == null ? "" : p.elapsedMs / 1000,
              ...scored.map((_, i) => p.results?.[i] ?? 0),
            ]),
          ])
        }
      >
        <Download /> Download results
      </button>
    </>
  );
}
export function Live({ page }: { page: string }) {
  const [ticket] = useState(() => getTicket(page));
  if (!ticket)
    return (
      <main className="page">
        <h1>Room unavailable</h1>
        <p>This session expired or belongs to another browser.</p>
        <button onClick={() => go()}>Go home</button>
      </main>
    );
  return <Room ticket={ticket} />;
}
function Room({ ticket: t }: { ticket: Ticket }) {
  const [v, set] = useState<View>(),
    [offline, disconnected] = useState(true),
    [error, fail] = useState(""),
    [copied, copy] = useState("");
  const [draft, setDraft] = useState<{
    version: number;
    choice: number;
    sending: boolean;
  }>();
  const socket = useRef<WebSocket | null>(null),
    offset = useRef(0);
  const invite = location.origin + "/#/join/" + t.code;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let done = false,
      timer = 0,
      attempts = 0;
    function connect() {
      if (done) return;
      const ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          api +
          "/" +
          t.code +
          "/live",
        ["goquiz", t.token],
      );
      socket.current = ws;
      ws.onmessage = (e) => {
        if (done || socket.current !== ws) return;
        const next: View = JSON.parse(e.data);
        offset.current = next.now - Date.now();
        setDraft((old) => {
          if (!old || old.version !== next.version || next.choice != null)
            return undefined;
          return old.sending ? { ...old, sending: false } : old;
        });
        set(next);
        disconnected(false);
        attempts = 0;
      };
      ws.onclose = (e) => {
        if (done || socket.current !== ws) return;
        disconnected(true);
        if ((e.code >= 4000 && e.code <= 4003) || Date.now() >= t.expires) {
          if (e.code !== 4002)
            try {
              localStorage.removeItem("goquiz:ticket:" + t.token);
            } catch {}
          fail(e.reason || "This room has expired.");
          return;
        }
        timer = window.setTimeout(connect, Math.min(5000, 700 * ++attempts));
      };
    }
    connect();
    const expiry = window.setTimeout(
      () => {
        done = true;
        socket.current?.close();
        fail("The 48-hour room has expired.");
      },
      Math.max(0, t.expires - Date.now()),
    );
    return () => {
      done = true;
      clearTimeout(timer);
      clearTimeout(expiry);
      socket.current?.close();
    };
  }, [t]);
  useEffect(() => {
    if (v) {
      if (!document.querySelector("dialog[open]"))
        heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [v?.phase]);
  function send(type: string, extra: object = {}) {
    if (socket.current?.readyState !== WebSocket.OPEN) return false;
    socket.current.send(
      JSON.stringify({ type, version: v?.version, ...extra }),
    );
    return true;
  }
  if (error)
    return (
      <main className="page">
        <h1>Room closed</h1>
        <p role="alert">{error}</p>
        <button onClick={() => go()}>Go home</button>
      </main>
    );
  if (!v)
    return (
      <main className="page">
        <h1 role="status">Connecting to the quiz…</h1>
        <p>Check your connection if this takes a while.</p>
        <button onClick={() => go()}>Go home</button>
      </main>
    );
  const { host, phase, question: q } = v;
  const lobby = phase === "lobby",
    reveal = phase === "reveal",
    final = phase === "final";
  const last = v.index === v.total - 1;
  const selected =
    v.choice ?? (draft?.version === v.version ? draft.choice : undefined);
  const answering = !host && phase === "question" && !v.waiting;
  if (final && !host)
    return (
      <main className="page">
        <section className="card center quizOver">
          <h1 tabIndex={-1} ref={heading}>
            The quiz is over.
          </h1>
          <p>Please return to the session.</p>
        </section>
      </main>
    );
  const canShowBoard = host && reveal;
  const canEnd =
    host &&
    ((phase === "question" && v.index > 0) ||
      ((reveal || phase === "board") && !last));
  const title = lobby
    ? v.title
    : phase === "question" || reveal
      ? q!.text
      : final
        ? "Quiz complete"
        : "Leaderboard";
  const next = lobby
    ? "Start quiz"
    : phase === "question"
      ? "Close & reveal"
      : (reveal || phase === "board") && last
        ? "Finish quiz"
        : final
          ? "Play again"
          : "Next question";
  const controls = host && (
    <div className="hostActions">
      <button
        className={final ? "wide" : "primary wide"}
        disabled={offline || (lobby && !v.count)}
        onClick={() => {
          if (
            !final ||
            confirm(
              "Reset scores and return everyone to the lobby? Download your results first.",
            )
          )
            send(final ? "again" : "next");
        }}
      >
        {lobby && <Play />}
        {next}
        {final ? <RotateCcw /> : <ArrowRight />}
      </button>
      {canShowBoard && (
        <button
          className="wide"
          disabled={offline}
          onClick={() => send("showBoard")}
        >
          <Trophy /> Show leaderboard
        </button>
      )}
      {canEnd && (
        <button
          className="wide"
          disabled={offline}
          onClick={() => {
            const covered = phase === "question" ? v.index : v.index + 1;
            const message =
              phase === "question"
                ? "End the quiz now? Question " +
                  (v.index + 1) +
                  " has not been revealed yet and will not be counted. Final results will evaluate " +
                  covered +
                  " " +
                  (covered === 1 ? "question" : "questions") +
                  "."
                : "End the quiz after " +
                  covered +
                  " of " +
                  v.total +
                  " questions? Remaining questions will not be counted.";
            if (confirm(message)) send("end");
          }}
        >
          <Flag /> End quiz
        </button>
      )}
    </div>
  );
  return (
    <main className="page live column">
      {offline && (
        <div role="alert" className="error">
          Connection lost. Reconnecting…
        </div>
      )}
      <div className={host ? "row spread hostBar" : "row spread"}>
        <strong>
          {host ? "Host" : v.name}{" "}
          {lobby
            ? "· Lobby"
            : !final
              ? "· Question " + (v.index + 1) + " of " + v.total
              : ""}
        </strong>
        {phase === "question" ? (
          <Timer end={v.end} offset={offset.current} />
        ) : (
          <span>
            Code <b>{t.code}</b>
          </span>
        )}
        {host && (
          <div className="row hostTools">
            <ShareQuiz
              url={invite}
              title={v.title}
              locked={v.locked}
              finished={final}
            />
          </div>
        )}
      </div>
      <h1 tabIndex={-1} ref={heading}>
        {title}
      </h1>
      {final && v.quizTotal && (
        <p className="hint">
          Ended early · evaluated on {v.total} of {v.quizTotal} questions.
        </p>
      )}
      {lobby && host && (
        <>
          <div className="card invite">
            <QRCodeSVG
              value={invite}
              size={180}
              marginSize={2}
              title="Scan to join the quiz"
            />
            <div>
              <strong>Join at {location.host}</strong>
              <div className="bigcode">
                {t.code.slice(0, 3)} {t.code.slice(3)}
              </div>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(invite);
                    copy("Link copied");
                  } catch {
                    copy(invite);
                  }
                }}
              >
                <Copy />
                Copy invite link
              </button>{" "}
              <span role="status">{copied}</span>
            </div>
          </div>
          <div className="row spread">
            <h2>
              <Users /> {v.count} of 100 joined
            </h2>
            <button onClick={() => send("lock", { locked: !v.locked })}>
              {v.locked ? <LockOpen /> : <Lock />}
              {v.locked ? "Unlock room" : "Lock room"}
            </button>
          </div>
          {controls}
          {!v.count ? (
            <p role="status">Waiting for the first player to join.</p>
          ) : (
            <div className="row">
              {v.roster!.map((name) => (
                <button
                  className="chip"
                  aria-label={"Remove " + name}
                  key={name}
                  onClick={() => {
                    if (confirm("Remove " + name + " from this room?"))
                      send("remove", { name });
                  }}
                >
                  {name}
                  <X size={18} />
                </button>
              ))}
            </div>
          )}
          <p className="hint">
            Room expires {new Date(v.expires).toLocaleString()}.
          </p>
        </>
      )}
      {lobby && !host && (
        <div className="card center">
          <CheckCircle2 size={54} />
          <h2>You’re in, {v.name}!</h2>
          <p role="status">
            Wait here. The quiz will start when the host is ready.
          </p>
        </div>
      )}
      {q && (
        <>
          {q.trial ? (
            <div className="notice" role="status">
              {reveal && !host && !v.waiting
                ? v.choice == null
                  ? "No answer recorded. "
                  : "Correct! "
                : "Trial question · "}
              All answers are correct. No points awarded.
            </div>
          ) : (
            reveal && (
              <div className="notice" role="status">
                {host
                  ? "Correct answer"
                  : v.waiting
                    ? "You joined this round"
                    : v.choice == null
                      ? "No answer recorded"
                      : v.choice === v.key
                        ? "Correct! +" + v.points + " points"
                        : "Incorrect. The correct answer is"}{" "}
                · {letters[v.key!]} · {q.options[v.key!]}
              </div>
            )
          )}
          {v.waiting && !reveal ? (
            <div className="notice">
              You joined during this question. You can play from the next one.
            </div>
          ) : (
            <div className="answers">
              {q.options.map((opt, i) => {
                const picked = (answering ? selected : v.choice) === i,
                  correct = reveal && (q.trial || v.key === i),
                  wrong = reveal && picked && !correct;
                const content = (
                  <>
                    <span className="letter">{letters[i]}</span>
                    <span>
                      {opt}
                      {picked && v.choice != null && <small>Your answer</small>}
                    </span>
                    {(correct || (picked && !reveal)) && <Check />}
                    {wrong && <X />}
                    {reveal && (
                      <b className="votes">
                        {v.counts![i]} {v.counts![i] === 1 ? "vote" : "votes"}
                      </b>
                    )}
                  </>
                );
                const style =
                  "answer" +
                  (picked ? " picked" : "") +
                  (correct ? " correct" : "") +
                  (wrong ? " wrong" : "");
                return host || reveal ? (
                  <div className={style} key={i}>
                    {content}
                  </div>
                ) : (
                  <button
                    key={i}
                    className={style}
                    aria-pressed={picked}
                    disabled={offline || v.choice != null || draft?.sending}
                    onClick={() =>
                      setDraft({
                        version: v.version,
                        choice: i,
                        sending: false,
                      })
                    }
                  >
                    {content}
                  </button>
                );
              })}
            </div>
          )}
          {answering && v.choice == null && (
            <div className="submitArea">
              <button
                className="primary wide"
                disabled={offline || !draft || draft.sending}
                onClick={() => {
                  if (
                    draft &&
                    !draft.sending &&
                    send("answer", { choice: draft.choice })
                  )
                    setDraft({ ...draft, sending: true });
                }}
              >
                <CheckCircle2 />{" "}
                {draft?.sending ? "Submitting…" : "Submit answer"}
              </button>
            </div>
          )}
          {reveal && v.note && <p>{v.note}</p>}
          {host ? (
            <>
              <div className="row spread">
                <strong>
                  {v.answered} {v.answered === 1 ? "answer" : "answers"}{" "}
                  received
                </strong>
                <button onClick={() => send("lock", { locked: !v.locked })}>
                  {v.locked ? "Unlock room" : "Lock room"}
                </button>
              </div>
              {controls}
            </>
          ) : (
            <p className="center" role="status">
              {reveal
                ? "Total score · " + v.score + " points"
                : v.waiting
                  ? ""
                  : v.choice != null
                    ? "Answer submitted. Waiting for the result."
                    : draft?.sending
                      ? "Waiting for confirmation…"
                      : selected == null
                        ? "Choose an answer, then press Submit answer."
                        : letters[selected] +
                          " selected. You can change your choice before submitting."}
            </p>
          )}
        </>
      )}
      {phase === "board" && (
        <>
          <Standings v={v} />
          {controls}
          {!host && (
            <p>
              {last
                ? "Waiting for the host to finish the quiz…"
                : "Waiting for the next question…"}
            </p>
          )}
        </>
      )}
      {host && final && (
        <>
          <HostResults v={v} />
          {controls}
          <button onClick={() => go()}>Return home</button>
        </>
      )}
    </main>
  );
}
