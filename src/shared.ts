export type Question = {
  text: string;
  options: string[];
  key: number;
  seconds: number;
  note: string;
};
export type QuizSettings = {
  showRankings: boolean;
};
export type Quiz = {
  title: string;
  questions: Question[];
  settings?: Partial<QuizSettings>;
};
export type Phase = "lobby" | "question" | "reveal" | "board" | "final";
export type Standing = {
  name: string;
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
};
export const lifetime = 48 * 60 * 60 * 1000;
export const letters = "ABCD";
export const maxQuestions = 60;
export const blank = (): Question => ({
  text: "",
  options: ["", "", "", ""],
  key: -1,
  seconds: 20,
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
        (s.showRankings === undefined ||
          typeof s.showRankings === "boolean"))) &&
    Array.isArray(q.questions) &&
    q.questions.length >= 1 &&
    q.questions.length <= maxQuestions &&
    q.questions.every((x) => !issue(x))
  );
}
export function points(msLeft: number, seconds: number) {
  return (
    900 + Math.round(100 * Math.min(1, Math.max(0, msLeft / (seconds * 1000))))
  );
}
