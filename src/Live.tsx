import { useState, useEffect, useRef } from "react";
import { ShareQuiz } from "./ShareQuiz";
import { HostSettings } from "./HostSettings";
import { Confetti } from "./Confetti";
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
  Medal,
  Award,
  Flag,
} from "lucide-react";
import { getTicket, api, download, go, type Ticket } from "./utils";
import { letters, type Standing, type View } from "./shared";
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
function FinishSummary({ v }: { v: View }) {
  const results = v.results ?? [];
  const hits = v.correctAnswers ?? results.map((points) => points > 0);
  const played = results.length
    ? results.filter((r) => r >= 0).length
    : v.total;
  const correct = v.correct ?? 0;
  const pct = played > 0 ? Math.round((correct / played) * 100) : 0;
  let bestStreak = 0;
  let streak = 0;
  for (const [i, r] of results.entries()) {
    if (hits[i]) {
      streak++;
      if (streak > bestStreak) bestStreak = streak;
    } else if (r === 0) {
      streak = 0;
    }
  }
  const headline =
    played > 0 && correct === played
      ? "Perfect score, " + v.name + "!"
      : pct >= 70
        ? "Great job, " + v.name + "!"
        : correct > 0
          ? "Well played, " + v.name + "!"
          : "Thanks for playing, " + v.name + "!";
  return (
    <section className="card finishCard" aria-label="Your quiz summary">
      <div className="finishHero">
        <div className="finishIcon" aria-hidden="true">
          <Award size={36} />
        </div>
        <h2>{headline}</h2>
        <p className="hint">
          {v.title}
          {v.quizTotal
            ? " · Ended after " + v.total + " of " + v.quizTotal + " questions"
            : ""}
        </p>
      </div>
      <div className="finishScoreBox" role="status">
        <strong className="finishScore">
          {(v.score ?? 0).toLocaleString()}
        </strong>
        <span>
          points · {correct} of {played} correct
        </span>
      </div>
      <div
        className="accuracyMeter"
        role="img"
        aria-label={"Accuracy " + pct + " percent"}
      >
        <div className="accuracyTrack">
          <div className="accuracyFill" style={{ width: pct + "%" }} />
        </div>
        <div className="row spread">
          <small>{pct}% accuracy</small>
          {played < v.total && (
            <small>
              Played {played} of {v.total} questions
            </small>
          )}
        </div>
      </div>
      <div className="finishStats">
        <div className="finishStat">
          <small>Correct</small>
          <strong>
            {correct} / {played}
          </strong>
        </div>
        <div className="finishStat">
          <small>Accuracy</small>
          <strong>{pct}%</strong>
        </div>
        {results.length > 0 && (
          <div className="finishStat">
            <small>Best streak</small>
            <strong>{bestStreak}</strong>
          </div>
        )}
      </div>
      {results.length > 0 && (
        <div className="finishBreakdown">
          <small className="breakdownLabel">Question breakdown</small>
          <div className="breakdownPills">
            {results.map((pts, i) => (
              <span
                key={i}
                className={
                  "qPill " + (hits[i] ? "hit" : pts === 0 ? "miss" : "late")
                }
              >
                <b>Q{i + 1}</b> {hits[i] ? "+" + pts : pts === 0 ? "0" : "—"}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="notice">
        Waiting on the host. Stay here if they show the leaderboard or start a
        rematch.
      </div>
    </section>
  );
}
function Podium({
  rows,
  mine,
  total,
}: {
  rows: Standing[];
  mine?: Standing;
  total: number;
}) {
  const top = rows.slice(0, 3);
  const tiedThird = rows.length > 3 && rows[3].rank === rows[2].rank;
  return (
    <section aria-label="Winners podium">
      <div className="podium">
        {top.map((p, idx) => {
          const tier = Math.min(3, p.rank);
          const isMine = p === mine;
          return (
            <div
              key={p.name}
              className={
                "podiumSlot slot" +
                (idx + 1) +
                " r" +
                tier +
                (isMine ? " isMine" : "")
              }
            >
              <div className="podiumTop">
                <div className="podiumBadge" aria-hidden="true">
                  {p.rank === 1 ? (
                    <Trophy size={26} />
                  ) : (
                    <Medal size={p.rank === 2 ? 22 : 20} />
                  )}
                </div>
                <strong className="podiumName">
                  {p.name}
                  {isMine && <span className="youTag">You</span>}
                </strong>
                <span className="podiumScore">
                  {p.score.toLocaleString()} pts
                </span>
              </div>
              <div className="podiumStep">
                <span className="podiumRank">#{p.rank}</span>
                <small className="podiumAcc">
                  {p.correct}/{total}
                </small>
              </div>
            </div>
          );
        })}
      </div>
      {tiedThird && (
        <p className="hint center">
          Multiple players tied for 3rd — see full standings below.
        </p>
      )}
    </section>
  );
}
function TopTen({
  rows,
  name,
  host,
}: {
  rows: Standing[];
  name?: string;
  host: boolean;
}) {
  const top = rows.slice(0, 10);
  return (
    <section className="card topTenCard" aria-label="Top 10 participants">
      <div className="topTenHead">
        <div className="topTenIcon" aria-hidden="true">
          <Users size={28} />
        </div>
        <h2>Top 10 participants</h2>
      </div>
      <div className="topTenGrid" role="list">
        {top.map((p) => {
          const isMine = !host && p.name === name;
          return (
            <div
              key={p.name}
              role="listitem"
              className={"topTenItem" + (isMine ? " isMine" : "")}
            >
              <span>{p.name}</span>
              {isMine && <span className="youTag">You</span>}
            </div>
          );
        })}
      </div>
      {host && (
        <p className="hint center">
          Rankings and scores are hidden. Turn on &ldquo;Show final rankings
          &amp; podium&rdquo; in Settings to display them, or download results
          below.
        </p>
      )}
    </section>
  );
}
function Board({ v }: { v: View }) {
  const rows = v.board!,
    mine = rows.find((x) => x.name === v.name),
    final = v.phase === "final";
  const [all, show] = useState(false);
  if (final && !v.showRankings)
    return <TopTen rows={rows} name={v.name} host={v.host} />;
  const shown = all ? rows : rows.slice(0, 5);
  const winner = !v.host && final && mine && mine.rank <= 3;
  const showPodium =
    final &&
    rows.length > 0 &&
    !(rows.length > 3 && rows[3].rank === rows[0].rank);
  return (
    <>
      {winner && <Confetti rank={mine.rank} />}
      {winner ? (
        <div className={"winnerBanner r" + mine.rank} role="status">
          <div className="winnerBadge" aria-hidden="true">
            {mine.rank === 1 ? <Trophy size={30} /> : <Medal size={30} />}
          </div>
          <div>
            <strong>
              {mine.rank === 1
                ? "1st Place — You won!"
                : mine.rank === 2
                  ? "2nd Place — Podium finish!"
                  : "3rd Place — Podium finish!"}
            </strong>
            <span>
              {mine.score.toLocaleString()} points · {mine.correct} of {v.total}{" "}
              correct · #{mine.rank} of {rows.length}
            </span>
          </div>
        </div>
      ) : (
        mine && (
          <div className="notice" role="status">
            {final ? "You finished" : "You’re"} #{mine.rank} of {rows.length} ·{" "}
            {mine.score.toLocaleString()} points · {mine.correct} correct
          </div>
        )
      )}
      {showPodium && <Podium rows={rows} mine={mine} total={v.total} />}
      <div className="card scores">
        <table>
          <caption className="sr">Player rankings</caption>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Player</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.name} className={p === mine ? "mine" : ""}>
                <td>{p.rank}</td>
                <td>
                  {p.name}
                  {p === mine ? " (you)" : ""}{" "}
                  {p.change !== 0 && (
                    <small>
                      {p.change > 0 ? "↑" : "↓"}
                      {Math.abs(p.change)}
                    </small>
                  )}
                </td>
                <td>{p.score.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 5 && (
        <button onClick={() => show(!all)}>
          {all ? "Show top five" : "Show everyone"}
        </button>
      )}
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
  const canShowBoard = host && (reveal || (final && v.leaderboardHidden));
  const canEnd =
    host &&
    ((phase === "question" && v.index > 0) ||
      ((reveal || phase === "board") && !last));
  const title = lobby
    ? v.title
    : phase === "question" || reveal
      ? q!.text
      : final
        ? v.leaderboardHidden
          ? "Quiz complete"
          : "Final results"
        : "Leaderboard";
  const next = lobby
    ? "Start quiz"
    : phase === "question"
      ? "Close & reveal"
      : reveal && last
        ? "Finish quiz"
        : final
          ? "Play again"
          : "Next question";
  const controls = host && (
    <div className="hostActions">
      <button
        className="primary wide"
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
            <HostSettings
              showRankings={!!v.showRankings}
              disabled={offline}
              onToggleRankings={(showRankings) =>
                send("settings", { showRankings })
              }
            />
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
      {final &&
        v.quizTotal &&
        (host || v.showRankings || v.leaderboardHidden) && (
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
          {reveal && (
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
          )}
          {v.waiting && !reveal ? (
            <div className="notice">
              You joined during this question. You can play from the next one.
            </div>
          ) : (
            <div className="answers">
              {q.options.map((opt, i) => {
                const picked = (answering ? selected : v.choice) === i,
                  correct = reveal && v.key === i;
                const content = (
                  <>
                    <span className="letter">{letters[i]}</span>
                    <span>
                      {opt}
                      {picked && v.choice != null && <small>Your answer</small>}
                    </span>
                    {(correct || (picked && !reveal)) && <Check />}
                    {reveal && (
                      <b className="votes">
                        {v.counts![i]} {v.counts![i] === 1 ? "vote" : "votes"}
                      </b>
                    )}
                  </>
                );
                const style =
                  "answer a" +
                  i +
                  (picked ? " picked" : "") +
                  (correct ? " correct" : "");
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
      {(phase === "board" || final) && (
        <>
          {v.leaderboardHidden ? (
            host ? (
              <div className="notice" role="status">
                {v.quizTotal
                  ? "The quiz ended after " +
                    v.total +
                    " of " +
                    v.quizTotal +
                    " questions. Scores are private until you show the leaderboard."
                  : "The quiz is finished. Scores are private until you show the leaderboard."}
              </div>
            ) : (
              <FinishSummary v={v} />
            )
          ) : (
            <Board v={v} key={v.version} />
          )}
          {host && final && (
            <button
              onClick={() =>
                download(v.title + " results", [
                  [
                    "Rank",
                    "Name",
                    "Phone",
                    "Score",
                    "Correct",
                    ...Array.from(
                      { length: v.total },
                      (_, i) => "Question " + (i + 1),
                    ),
                  ],
                  ...v.board!.map((p) => [
                    p.rank,
                    p.name,
                    p.phone ?? "",
                    p.score,
                    p.correct,
                    ...Array.from(
                      { length: v.total },
                      (_, i) => p.results?.[i] ?? 0,
                    ),
                  ]),
                ])
              }
            >
              <Download />
              Download results
            </button>
          )}

          {controls}
          {!host && !final && <p>Waiting for the next question…</p>}
          {final && <button onClick={() => go()}>Return home</button>}
        </>
      )}
    </main>
  );
}
