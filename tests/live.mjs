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
async function connect(token) {
  const ws = new WebSocket(base.replace("http", "ws") + path + "/live", [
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
    if (n + 1 === rounds) {
      host.send("next");
      const completed = await host.until(
        (v) => v.phase === "final" && v.leaderboardHidden,
      );
      assert.equal(completed.board.length, count);
      assert.equal(
        completed.board.find((p) => p.name === "🌻 Asha").phone,
        "9876543210",
      );
      await Promise.all(
        players.map((p) =>
          p.until((v) => v.phase === "final" && v.leaderboardHidden),
        ),
      );
      assert(players.every((p) => !p.v.board));
      assert.equal(players[0].v.correct, rounds);
      assert.equal(players[0].v.results.length, rounds);
      assert(
        players[0].v.results.every(
          (pts) => pts >= settings.minPoints && pts <= settings.maxPoints,
        ),
      );
      assert(players[0].v.correctAnswers.every(Boolean));
      players[0].send("showBoard");
      players[0].ws.close();
      players[0] = await connect(players[0].token);
      assert(!players[0].v.board);
      assert.equal(players[0].v.leaderboardHidden, true);
    }
    host.send("showBoard");
    const state = await host.until(
      (v) =>
        !v.leaderboardHidden &&
        v.phase === (n + 1 === rounds ? "final" : "board"),
    );
    assert.equal(state.board.length, count);
    const publicView = await players[0].until((v) => v.board && v.index === n);
    assert(!JSON.stringify(publicView).includes("9876543210"));
    assert(
      state.board[0].score >= settings.minPoints * (n + 1) &&
        state.board[0].score <= settings.maxPoints * (n + 1),
    );
    assert.equal(state.board.at(-1).score, 0);
    console.log("Round", n + 1, "passed", Date.now() - start, "ms");
  }
  await Promise.all(
    players.map((p) =>
      p.until((v) => v.phase === "final" && !v.leaderboardHidden),
    ),
  );
  assert.equal(host.v.showRankings, false);
  assert(
    players.every(
      (p) =>
        !p.v.showRankings &&
        p.v.board.length === Math.min(10, count) &&
        p.v.board.every(
          (row) => row.rank === 0 && row.score === 0 && !row.results,
        ),
    ),
  );
  assert(host.v.board.every((row) => row.results.length === rounds));
  host.send("settings", { showRankings: true });
  await host.until((v) => v.showRankings);
  await Promise.all(
    players.map((p) =>
      p.until((v) => v.showRankings && v.board.length === count),
    ),
  );
  assert(
    players.every((p) => !p.v.board.some((row) => row.results || row.phone)),
  );
  assert(players[0].v.board[0].rank === 1 && players[0].v.board[0].score > 0);
  host.send("settings", { showRankings: false });
  await Promise.all(
    players.map((p) =>
      p.until((v) => !v.showRankings && v.board.length === Math.min(10, count)),
    ),
  );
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
      await host.until((v) => v.phase === "final" && v.leaderboardHidden);
      await players[1].until((v) => v.phase === "final" && v.leaderboardHidden);
      assert.equal(players[1].v.total, 1);
      assert.equal(players[1].v.quizTotal, rounds);
      assert.equal(players[1].v.score, 0);
      assert.equal(players[1].v.results.length, 1);
      assert.equal(host.v.total, 1);
      assert(host.v.board.every((row) => row.results.length === 1));
      host.send("showBoard");
      await host.until((v) => v.phase === "final" && !v.leaderboardHidden);
      host.send("again");
      await host.until(
        (v) => v.phase === "lobby" && v.total === rounds && v.index === -1,
      );
    }
  }
  console.log(
    "Final, settings, mid-session end, rematch, lock and removal passed",
  );
} finally {
  for (const ws of sockets) ws.terminate();
}
