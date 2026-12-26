import assert from "node:assert/strict";
import WebSocket from "ws";
const count = Number(process.argv[2] || 60);
const rounds = Number(process.argv[3] || 20);
const base = process.env.GOQUIZ_API || "http://127.0.0.1:8787/api/rooms";
const post = async (path, data, ok = true) => {
  const r = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const j = await r.json();
  assert.equal(r.ok, ok, j.error);
  return j;
};
const settings = { minPoints: 100, maxPoints: 500 };
const { code, token, expires } = await post("", {
  title: "Local check",
  settings,
  questions: Array.from({ length: rounds }, (_, i) => ({
    text: "Question " + (i + 1),
    options: ["Right", "Wrong"],
    key: 0,
    seconds: i ? 20 : 5,
    note: "Explanation",
  })),
});
assert(Math.abs(expires - Date.now() - 48 * 3600000) < 10000);
const path = "/" + code;
const sockets = [];
async function connect(token, roomPath = path) {
  const ws = new WebSocket(base.replace("http", "ws") + roomPath + "/live", [
    "goquiz",
    token,
  ]);
  sockets.push(ws);
  let v;
  ws.on("message", (data) => {
    v = JSON.parse(data);
  });
  async function until(fn) {
    const start = Date.now();
    while (!v || !fn(v)) {
      if (Date.now() - start > 15000)
        throw Error("Timeout " + fn + " " + JSON.stringify(v)?.slice(0, 400));
      await new Promise((r) => setTimeout(r, 10));
    }
    return v;
  }
  await until(() => true);
  return {
    ws,
    until,
    token,
    get v() {
      return v;
    },
    send(type, more = {}) {
      ws.send(JSON.stringify({ type, version: v.version, ...more }));
    },
  };
}
try {
  const host = await connect(token);
  assert.equal(host.v.phase, "lobby");
  const players = [];
  for (let i = 0; i < count; i += 10)
    players.push(
      ...(await Promise.all(
        Array.from({ length: Math.min(10, count - i) }, async (_, k) =>
          connect(
            (
              await post(
                path + "/join",
                i + k === 0
                  ? { name: "Asha 9876543210", emoji: "🌻" }
                  : { name: "Guest " + (i + k) },
              )
            ).token,
          ),
        ),
      )),
    );
  await host.until((v) => v.count === count);
  assert(host.v.roster.includes("🌻 Asha"));
  assert(!JSON.stringify(host.v).includes("9876543210"));
  assert.equal(players[0].v.name, "🌻 Asha");
  await post(path + "/join", { name: "Asha", emoji: "🌻" }, false);
  if (count === 100) await post(path + "/join", { name: "Extra" }, false);
  console.log("Lobby passed with", count, "players");
  players[0].send("next");
  for (let n = 0; n < rounds; n++) {
    if (host.v.phase !== "question") host.send("next");
    await host.until((v) => v.phase === "question" && v.index === n);
    assert.equal(host.v.answered, 0);
    await Promise.all(
      players.map((p) =>
        p.until((v) => v.phase === "question" && v.index === n),
      ),
    );
    const start = Date.now();
    const before = players[0].v.score;
    for (const [i, p] of players.entries()) {
      assert(!("key" in p.v) && !("note" in p.v));
      p.send("answer", { choice: i % 2 });
      p.send("answer", { choice: 1 - (i % 2) });
    }
    await host.until((v) => v.answered === count);
    await Promise.all(
      players.map((p, i) => p.until((v) => v.choice === i % 2)),
    );
    assert.equal(players[0].v.score, before);
    if (n === 0) {
      players[0].ws.close();
      players[0] = await connect(players[0].token);
      assert.equal(players[0].v.choice, 0);
    } else host.send("next");
    const reveal = await host.until((v) => v.phase === "reveal");
    assert.equal(reveal.counts[0], Math.ceil(count / 2));
    assert.equal(reveal.counts[1], Math.floor(count / 2));
    assert(!reveal.board);
    if (n + 1 < rounds && n % 2 === 0) {
      host.send("next");
      const next = await host.until(
        (v) => v.phase === "question" && v.index === n + 1,
      );
      assert.equal(next.version, reveal.version + 1);
      assert(!next.board);
      console.log("Round", n + 1, "passed without standings");
      continue;
    }
    host.send("showBoard");
    const state = await host.until((v) => v.phase === "board" && v.index === n);
    assert.equal(state.board.length, count);
    const publicView = await players[0].until(
      (v) => v.phase === "board" && v.index === n,
    );
    assert(!JSON.stringify(publicView).includes("9876543210"));
    assert(
      publicView.board.every(
        (row) => row.phone == null && row.elapsedMs == null && !row.results,
      ),
    );
    assert.equal(publicView.board[0].rank, 1);
    assert.equal(publicView.board[0].correct, n + 1);
    assert(
      state.board[0].score >= settings.minPoints * (n + 1) &&
        state.board[0].score <= settings.maxPoints * (n + 1),
    );
    if (count > 1) assert.equal(state.board.at(-1).score, 0);
    console.log("Round", n + 1, "passed", Date.now() - start, "ms");
  }
  host.send("next");
  const completed = await host.until((v) => v.phase === "final");
  assert.equal(completed.board.length, count);
  const first = completed.board.find((p) => p.name === "🌻 Asha");
  assert.equal(first.phone, "9876543210");
  assert.equal(first.correct, rounds);
  assert(
    first.results.every(
      (pts) => pts >= settings.minPoints && pts <= settings.maxPoints,
    ),
  );
  assert(
    completed.board.every(
      (p) =>
        p.results.length === rounds &&
        p.elapsedMs >= 0 &&
        p.elapsedMs <= rounds * 20000,
    ),
  );
  function privateFinish(v) {
    assert.equal(v.phase, "final");
    for (const key of [
      "board",
      "score",
      "results",
      "roster",
      "correct",
      "choice",
      "correctAnswers",
    ])
      assert(!(key in v), key + " should be private");
  }
  await Promise.all(
    players.map(async (p) =>
      privateFinish(await p.until((v) => v.phase === "final")),
    ),
  );
  // Old visibility controls and reconnects must never reveal the results.
  host.send("showBoard");
  host.send("settings", { showRankings: true });
  players[0].ws.close();
  players[0] = await connect(players[0].token);
  privateFinish(players[0].v);
  host.send("again");
  await host.until((v) => v.phase === "lobby" && v.index === -1);
  await players[0].until((v) => v.phase === "lobby" && v.score === 0);
  host.send("lock", { locked: true });
  await host.until((v) => v.locked);
  await post(path + "/join", { name: "Locked" }, false);
  host.send("remove", { name: "🌻 Asha" });
  await host.until((v) => v.count === count - 1);
  if (count > 1) {
    host.send("next");
    await host.until((v) => v.phase === "question" && v.index === 0);
    await players[1].until((v) => v.phase === "question" && v.index === 0);
    players[1].send("answer", { choice: 1 });
    await players[1].until((v) => v.choice === 1);
    host.send("next");
    await host.until((v) => v.phase === "reveal" && v.index === 0);
    if (rounds >= 2) {
      host.send("next");
      await host.until((v) => v.phase === "question" && v.index === 1);
      await players[1].until((v) => v.phase === "question" && v.index === 1);
      players[1].send("answer", { choice: 0 });
      await players[1].until((v) => v.choice === 0);
      host.send("end");
      await host.until((v) => v.phase === "final");
      privateFinish(await players[1].until((v) => v.phase === "final"));
      assert.equal(host.v.total, 1);
      assert.equal(host.v.quizTotal, rounds);
      assert(
        host.v.board.every(
          (row) =>
            row.results.length === 1 && row.score === 0 && row.correct === 0,
        ),
      );
      assert(
        host.v.board
          .filter((row) => row.name !== "Guest 1")
          .every((row) => row.elapsedMs === 0),
      );
      assert(
        host.v.board.find((row) => row.name === "Guest 1").elapsedMs < 5000,
      );
      host.send("again");
      await host.until(
        (v) => v.phase === "lobby" && v.total === rounds && v.index === -1,
      );
    }
  }
  console.log(
    "Private results, mid-session end, rematch, lock and removal passed",
  );
  const question = {
    text: "Pick one",
    options: ["A", "B"],
    seconds: 20,
    note: "",
  };
  const trialRoom = await post("", {
    title: "Warm-up",
    settings: { minPoints: 10, maxPoints: 10 },
    questions: [
      { ...question, key: "all" },
      { ...question, key: 1 },
    ],
  });
  const trialPath = "/" + trialRoom.code;
  const leader = await connect(trialRoom.token, trialPath);
  const guests = await Promise.all(
    ["One", "Two"].map(async (name) =>
      connect((await post(trialPath + "/join", { name })).token, trialPath),
    ),
  );
  await leader.until((v) => v.count === 2);
  leader.send("next");
  for (const [choice, guest] of guests.entries()) {
    const view = await guest.until((v) => v.phase === "question");
    assert(view.question.trial);
    guest.send("answer", { choice });
  }
  await leader.until((v) => v.answered === 2);
  leader.send("next");
  for (const guest of guests) {
    const view = await guest.until((v) => v.phase === "reveal");
    assert(view.question.trial);
    assert.deepEqual(view.counts, [1, 1]);
    assert.equal(view.points, 0);
    assert.equal(view.score, 0);
  }
  await leader.until((v) => v.phase === "reveal");
  leader.send("next");
  await guests[0].until((v) => v.index === 1);
  guests[0].send("answer", { choice: 1 });
  await leader.until((v) => v.index === 1 && v.answered === 1);
  leader.send("next");
  await leader.until((v) => v.phase === "reveal" && v.index === 1);
  leader.send("next");
  const final = await leader.until((v) => v.phase === "final");
  assert.deepEqual(final.scoredQuestions, [2]);
  assert.deepEqual(
    final.board.map((p) => [p.score, p.correct, p.results]),
    [
      [10, 1, [10]],
      [0, 0, [0]],
    ],
  );
  assert.equal(final.board[1].elapsedMs, 0);
  console.log("Trial excluded from scoring, accuracy and time");
} finally {
  for (const ws of sockets) ws.terminate();
}
