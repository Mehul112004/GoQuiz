export type Question = {
  text: string;
  options: string[];
  key: number;
  seconds: number;
  note: string;
};
export type QuizSettings = {
  showRankings: boolean;
  minPoints: number;
  maxPoints: number;
};
export type Quiz = {
  title: string;
  questions: Question[];
  settings?: Partial<QuizSettings>;
};
export type Phase = "lobby" | "question" | "reveal" | "board" | "final";
export type Standing = {
  name: string;
  phone?: string;
  score: number;
  rank: number;
  correct: number;
  change: number;
  results?: number[];
};
export type View = {
  phase: Phase;
  title: string;
  total: number;
  index: number;
  version: number;
  expires: number;
  locked: boolean;
  host: boolean;
  count: number;
  roster?: string[];
  name?: string;
  score?: number;
  waiting?: boolean;
  question?: Omit<Question, "key" | "note">;
  key?: number;
  note?: string;
  counts?: number[];
  end: number;
  now: number;
  answered: number;
  choice?: number;
  points?: number;
  board?: Standing[];
  leaderboardHidden?: boolean;
  showRankings?: boolean;
  quizTotal?: number;
  correct?: number;
  results?: number[];
  correctAnswers?: boolean[];
};
export const lifetime = 48 * 60 * 60 * 1000;
export const letters = "ABCD";
export const maxQuestions = 60;

// Keep phone numbers out of public display names and leaderboard payloads.
export function playerDetails(raw: unknown, emoji: unknown = "") {
  const input =
    typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().normalize() : "";
  const suffix = input.match(/\+?\s*\(?\p{Nd}[\p{Nd} ().-]*$/u)?.[0] ?? "";
  const digits = suffix.replace(/[^\p{Nd}]/gu, "");
  const phone =
    digits.length >= 7 ? (suffix.includes("+") ? "+" : "") + digits : undefined;
  const name = phone
    ? input.slice(0, -suffix.length).replace(/[\s,.:–—-]+$/, "")
    : input;
  if (digits.length > 15 || (name.match(/\p{Nd}/gu)?.length ?? 0) >= 5)
    return {
      error: "Put one phone number after your name, or leave the number out.",
    };
  if (
    !name ||
    name.length > 32 ||
    /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(name)
  )
    return { error: "Enter a name of up to 32 characters." };
  if (
    typeof emoji !== "string" ||
    (emoji && !/^\p{Extended_Pictographic}$/u.test(emoji))
  )
    return { error: "Choose an emoji from the list or leave it out." };
  return { name: emoji ? emoji + " " + name : name, phone };
}
export const blank = (seconds = 20): Question => ({
  text: "",
  options: ["", "", "", ""],
  key: -1,
  seconds,
  note: "",
});
export function issue(q: Question) {
  if (!q || typeof q.text !== "string" || !q.text.trim() || q.text.length > 400)
    return "Enter a question of up to 400 characters.";
  if (
    !Array.isArray(q.options) ||
    q.options.length < 2 ||
    q.options.length > 4 ||
    q.options.some((o) => typeof o !== "string" || !o.trim() || o.length > 160)
  )
    return "Fill in each answer or remove empty answers. Use up to 160 characters each.";
  if (
    new Set(q.options.map((o) => o.trim().toLowerCase())).size !==
    q.options.length
  )
    return "Make each answer different.";
  if (!Number.isInteger(q.key) || q.key < 0 || q.key >= q.options.length)
    return "Choose one correct answer.";
  if (!Number.isInteger(q.seconds) || q.seconds < 5 || q.seconds > 300)
    return "Set the timer between 5 and 300 seconds.";
  if (typeof q.note !== "string" || q.note.length > 500)
    return "Keep the explanation under 500 characters.";
  return "";
}
export const defaultPoints = { minPoints: 900, maxPoints: 1000 };
export function scoringIssue(settings?: Quiz["settings"]) {
  const { minPoints, maxPoints } = { ...defaultPoints, ...settings };
  if (!Number.isSafeInteger(minPoints) || minPoints < 0)
    return "Enter a whole number of zero or more for minimum points.";
  if (!Number.isSafeInteger(maxPoints) || maxPoints < 1)
    return "Enter a whole number of at least 1 for maximum points.";
  if (!Number.isSafeInteger(maxPoints * maxQuestions))
    return "Choose a smaller maximum so the quiz total can be counted accurately.";
  if (minPoints > maxPoints)
    return "Minimum points cannot be higher than maximum points.";
  return "";
}
export function valid(q: Quiz) {
  const s = q?.settings;
  return (
    typeof q?.title === "string" &&
    q.title.trim() &&
    q.title.length <= 100 &&
    (s === undefined ||
      (typeof s === "object" &&
        s !== null &&
        !Array.isArray(s) &&
        !scoringIssue(s) &&
        (s.showRankings === undefined ||
          typeof s.showRankings === "boolean"))) &&
    Array.isArray(q.questions) &&
    q.questions.length >= 1 &&
    q.questions.length <= maxQuestions &&
    q.questions.every((x) => !issue(x))
  );
}
export function points(
  msLeft: number,
  seconds: number,
  settings?: Quiz["settings"],
) {
  const { minPoints, maxPoints } = { ...defaultPoints, ...settings };
  const remaining = Math.min(1, Math.max(0, msLeft / (seconds * 1000)));
  return minPoints + Math.round((maxPoints - minPoints) * remaining);
}
