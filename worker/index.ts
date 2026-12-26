import { DurableObject } from "cloudflare:workers";
import {
  valid,
  lifetime,
  points,
  playerDetails,
  type Quiz,
  type Phase,
  type View,
  type Standing,
} from "../src/shared";
type Env = { ROOMS: DurableObjectNamespace<QuizRoom> };
type Player = {
  name: string;
  phone?: string;
  score: number;
  from: number;
  choices: number[];
  gains: number[];
  previous: number;
};
type Game = {
  host: string;
  phase: Phase;
  version: number;
  expires: number;
  locked: boolean;
  leaderboardHidden?: boolean;
  showRankings?: boolean;
  covered?: number;
  index: number;
  end: number;
  players: Record<string, Player>;
};
const result = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status = 400) => result({ error }, status);
const expired = () =>
  fail(
    "This quiz has ended or the code is incorrect. Ask the host for a new code.",
    404,
  );
const list = (g: Game) => Object.values(g.players);
const room = (env: Env, code: string) =>
  env.ROOMS.get(env.ROOMS.idFromName(code));
const newGame = (
  host: string,
  expires: number,
  showRankings = false,
): Game => ({
  host,
  expires,
  phase: "lobby",
  index: -1,
  version: 0,
  locked: false,
  showRankings,
  end: 0,
  players: {},
});
export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin");
    if (origin && origin !== url.origin)
      return fail("Use the quiz website to join.", 403);
    const match = url.pathname.match(
      /^\/api\/rooms(?:\/(\d{6})(?:\/(join|live))?)?$/,
    );
    if (!match) return fail("Page not found.", 404);
    const [, code, action] = match;
    if (req.method === "POST") {
      const size = Number(req.headers.get("content-length") ?? Infinity);
      if (
        size > (code ? 512 : 350000) ||
        !req.headers.get("content-type")?.startsWith("application/json")
      )
        return fail("Check your file size and format.");
      const data = await req.json<any>().catch(() => null);
      if (!code) {
        if (!valid(data))
          return fail(
            "Check the quiz title, questions and answers before starting.",
          );
        for (let i = 0; i < 5; i++) {
          const id = String(
            100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
          );
          const created = await room(env, id).create(data);
          if (created) return result({ code: id, ...created });
        }
        return fail("Please try creating the room again.", 503);
      }
      if (action === "join")
        return room(env, code).join(data?.name, data?.emoji);
    }
    if (code && req.method === "GET" && (!action || action === "live"))
      return room(env, code).fetch(req);
    return fail("Check the room code.", 404);
  },
} satisfies ExportedHandler<Env>;

export class QuizRoom extends DurableObject<Env> {
  game?: Game;
  quiz?: Quiz;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.game = ctx.storage.kv.get<Game>("game");
    this.quiz = ctx.storage.kv.get<Quiz>("quiz");
  }
  save() {
    this.ctx.storage.kv.put("game", this.game!);
  }
  active() {
    return this.game && Date.now() < this.game.expires ? this.game : undefined;
  }
  async create(quiz: Quiz) {
    if (this.game) return null;
    const host = crypto.randomUUID(),
      expires = Date.now() + lifetime;
    this.game = newGame(host, expires, !!quiz.settings?.showRankings);
    this.quiz = quiz;
    this.ctx.storage.kv.put("quiz", quiz);
    this.save();
    await this.ctx.storage.setAlarm(expires);
    return { token: host, expires };
  }
  join(raw: unknown, emoji?: unknown) {
    const g = this.active();
    if (!g) return expired();
    if (g.phase === "final") return fail("This quiz is finished.");
    if (g.locked) return fail("The room is locked. Ask the host to unlock it.");
    if (list(g).length >= 100)
      return fail("This room is full. It holds 100 players.");
    const details = playerDetails(raw, emoji);
    if ("error" in details) return fail(details.error!);
    const { name, phone } = details;
    if (list(g).some((p) => p.name.toLowerCase() === name.toLowerCase()))
      return fail("That name is taken. Try adding an initial.");
    const token = crypto.randomUUID();
    g.players[token] = {
      name,
      phone,
      from: g.index + 1,
      score: 0,
      choices: [],
      gains: [],
      previous: 0,
    };
    this.save();
    this.sendTo(g.host);
    return result({ token, expires: g.expires });
  }
  async fetch(req: Request) {
    const g = this.active();
    if (!g) return expired();
    if (!new URL(req.url).pathname.endsWith("/live"))
      return result({ title: this.quiz!.title, expires: g.expires });
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return fail("Use a live connection.", 426);
    const [protocol, id] =
      req.headers.get("Sec-WebSocket-Protocol")?.split(/,\s*/) ?? [];
    const pair = new WebSocketPair();
    const socket = pair[1];
    if (
      protocol !== "goquiz" ||
      !id ||
      (id !== g.host && !Object.hasOwn(g.players, id))
    ) {
      socket.accept();
      socket.close(4003, "Please rejoin the room.");
    } else {
      for (const old of this.ctx.getWebSockets(id))
        old.close(4002, "Opened on another tab.");
      this.ctx.acceptWebSocket(socket, [id]);
      socket.serializeAttachment(id);
      this.send(socket, id);
    }
    return new Response(null, {
      status: 101,
      webSocket: pair[0],
      headers: { "Sec-WebSocket-Protocol": "goquiz" },
    });
  }
  // A correct answer can round to zero when the host sets a zero minimum.
  correctAnswers(p: Player, count: number) {
    return Array.from(
      { length: count },
      (_, i) => p.choices[i] === this.quiz!.questions[i].key,
    );
  }
  standings(details = false): Standing[] {
    const g = this.game!,
      count = g.covered ?? this.quiz!.questions.length;
    const players = list(g).sort((a, b) => b.score - a.score);
    return players.map((p) => {
      const rank = 1 + players.findIndex((x) => x.score === p.score);
      const slice = p.gains.slice(0, count);
      return {
        name: p.name,
        phone: details ? p.phone : undefined,
        score: p.score,
        rank,
        correct: this.correctAnswers(p, count).filter(Boolean).length,
        change: p.previous ? p.previous - rank : 0,
        results: details
          ? Array.from({ length: count }, (_, i) => slice[i] ?? 0)
          : undefined,
      };
    });
  }
  view(id: string): View {
    const g = this.game!,
      quiz = this.quiz!,
      q = quiz.questions[g.index],
      host = id === g.host,
      p = g.players[id];
    const all = list(g),
      people = all.filter((x) => x.from <= g.index),
      show = g.phase === "reveal";
    const covered =
      g.phase === "final" && g.covered != null
        ? g.covered
        : quiz.questions.length;
    const v: View = {
      title: quiz.title,
      host,
      total: covered,
      index: g.index,
      version: g.version,
      expires: g.expires,
      phase: g.phase,
      locked: g.locked,
      showRankings: !!g.showRankings,
      count: all.length,
      now: Date.now(),
      end: g.end,
      answered: people.filter((x) => x.choices[g.index] != null).length,
    };
    if (host) v.roster = all.map((x) => x.name);
    if (p)
      Object.assign(v, {
        name: p.name,
        score: p.score - (g.phase === "question" ? (p.gains[g.index] ?? 0) : 0),
        waiting: g.index >= 0 && p.from > g.index,
        choice: p.choices[g.index],
      });
    if (q && (show || g.phase === "question"))
      v.question = { text: q.text, options: q.options, seconds: q.seconds };
    if (show) {
      v.key = q.key;
      v.note = q.note;
      v.points = p?.gains[g.index] ?? 0;
      v.counts = q.options.map(
        (_, i) => people.filter((x) => x.choices[g.index] === i).length,
      );
    }
    if (g.phase === "final") {
      if (covered < quiz.questions.length) v.quizTotal = quiz.questions.length;
      v.leaderboardHidden = !!g.leaderboardHidden;
      if (p) {
        const slice = p.gains.slice(0, covered);
        v.correctAnswers = this.correctAnswers(p, covered);
        v.correct = v.correctAnswers.filter(Boolean).length;
        v.results = Array.from({ length: covered }, (_, i) =>
          i < p.from ? -1 : (slice[i] ?? 0),
        );
      }
      // The host keeps full results for CSV export, while players only get top 10 names unless rankings are enabled.
      if (host) v.board = this.standings(true);
      else if (!g.leaderboardHidden)
        v.board = g.showRankings
          ? this.standings(false)
          : this.standings(false)
              .slice(0, 10)
              .map((s) => ({
                name: s.name,
                score: 0,
                rank: 0,
                correct: 0,
                change: 0,
              }));
    } else if (g.phase === "board") v.board = this.standings();
    return v;
  }
  send(ws: WebSocket, id: string) {
    if (ws.readyState === 1) ws.send(JSON.stringify(this.view(id)));
  }
  sendTo(id: string) {
    for (const ws of this.ctx.getWebSockets(id)) this.send(ws, id);
  }
  broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const id = ws.deserializeAttachment();
      if (id === this.game!.host || this.game!.players[id]) this.send(ws, id);
    }
  }
  async transition(phase: Phase) {
    const g = this.game!;
    if (phase === "question") {
      for (const p of list(g))
        p.previous =
          g.index < 0 || p.from > g.index
            ? 0
            : 1 + list(g).filter((x) => x.score > p.score).length;
      g.index++;
      g.end = Date.now() + this.quiz!.questions[g.index].seconds * 1000;
    } else g.end = 0;
    g.phase = phase;
    g.version++;
    this.save();
    this.broadcast();
    await this.ctx.storage.setAlarm(Math.min(g.end || g.expires, g.expires));
  }
  async alarm() {
    const g = this.game;
    if (!g || Date.now() >= g.expires) {
      for (const ws of this.ctx.getWebSockets())
        ws.close(4001, "Room expired.");
      this.game = undefined;
      this.quiz = undefined;
      await this.ctx.storage.deleteAll();
    } else if (g.phase === "question" && Date.now() >= g.end)
      await this.transition("reveal");
    else
      await this.ctx.storage.setAlarm(Math.min(g.end || g.expires, g.expires));
  }
  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const g = this.active();
    if (!g) {
      ws.close(4001, "Room expired.");
      return;
    }
    if (typeof data !== "string" || data.length > 512) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    const id: string = ws.deserializeAttachment(),
      p = g.players[id];
    if (id !== g.host && !p) return;
    const receivedAt = Date.now();
    if (g.phase === "question" && receivedAt >= g.end) {
      await this.transition("reveal");
      return;
    }
    if (m?.version !== g.version) {
      this.send(ws, id);
      return;
    }
    if (p) {
      const n = g.index,
        q = this.quiz!.questions[n];
      if (
        m.type === "answer" &&
        g.phase === "question" &&
        p.from <= n &&
        Number.isInteger(m.choice) &&
        m.choice >= 0 &&
        m.choice < q.options.length &&
        p.choices[n] == null
      ) {
        p.choices[n] = m.choice;
        p.gains[n] =
          q.key === m.choice
            ? points(g.end - receivedAt, q.seconds, this.quiz!.settings)
            : 0;
        p.score += p.gains[n];
        this.save();
        this.sendTo(g.host);
      }
      this.send(ws, id);
      return;
    }
    if (m.type === "lock") {
      g.locked = !!m.locked;
      this.save();
      this.send(ws, id);
      return;
    }
    if (m.type === "settings") {
      if (typeof m.showRankings === "boolean") {
        g.showRankings = m.showRankings;
        this.save();
        this.broadcast();
      }
      return;
    }
    if (m.type === "remove" && g.phase === "lobby") {
      const target = Object.keys(g.players).find(
        (k) => g.players[k].name === m.name,
      );
      if (target) {
        delete g.players[target];
        this.save();
        for (const socket of this.ctx.getWebSockets(target))
          socket.close(4003, "The host removed you.");
        this.send(ws, id);
      }
      return;
    }
    if (m.type === "again" && g.phase === "final") {
      for (const x of list(g))
        Object.assign(x, {
          score: 0,
          choices: [],
          gains: [],
          previous: 0,
          from: 0,
        });
      g.index = -1;
      g.covered = undefined;
      g.leaderboardHidden = false;
      await this.transition("lobby");
      return;
    }
    if (m.type === "end") {
      if (g.phase === "reveal" || g.phase === "board") {
        g.covered = g.index + 1;
        g.leaderboardHidden = true;
        await this.transition("final");
      } else if (g.phase === "question" && g.index > 0) {
        for (const x of list(g)) {
          const gain = x.gains[g.index] ?? 0;
          if (gain) x.score = Math.max(0, x.score - gain);
          x.choices = x.choices.slice(0, g.index);
          x.gains = x.gains.slice(0, g.index);
        }
        g.covered = g.index;
        g.index--;
        g.leaderboardHidden = true;
        await this.transition("final");
      }
      return;
    }
    const last = g.index + 1 >= this.quiz!.questions.length;
    if (
      m.type === "showBoard" &&
      (g.phase === "reveal" || (g.phase === "final" && g.leaderboardHidden))
    ) {
      const isFinal = g.phase === "final" || last;
      g.leaderboardHidden = false;
      await this.transition(isFinal ? "final" : "board");
      return;
    }
    if (m.type === "next") {
      if (g.phase === "lobby" && !list(g).length) return;
      if (g.phase === "lobby" || g.phase === "board") {
        if (!last) await this.transition("question");
      } else if (g.phase === "question") await this.transition("reveal");
      else if (g.phase === "reveal") {
        g.covered = last ? this.quiz!.questions.length : undefined;
        g.leaderboardHidden = last;
        await this.transition(last ? "final" : "question");
      }
    }
  }
}
