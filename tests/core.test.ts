import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "@e965/xlsx";
import { parse, word, table } from "../src/import";
import { issue, points, lifetime, valid, playerDetails } from "../src/shared";
test("A join can include an emoji and a private phone number", () => {
  assert.deepEqual(playerDetails("  Asha   Rao  +91 98765-43210", "🌻"), {
    name: "🌻 Asha Rao",
    phone: "+919876543210",
  });
  assert.deepEqual(playerDetails("मीना 9876543210"), {
    name: "मीना",
    phone: "9876543210",
  });
  assert.equal(playerDetails("Guest 12").name, "Guest 12");
  assert.equal(playerDetails("Maya", "😊").name, "😊 Maya");
  assert.equal(
    playerDetails("A".repeat(32) + " 9876543210", "🏆").name,
    "🏆 " + "A".repeat(32),
  );
  for (const invalid of [
    "",
    "9876543210",
    "9876543210 Asha",
    "Asha 1234567890123456",
    "Asha 9876543210 🌻",
  ]) {
    assert(playerDetails(invalid, "😊").error);
  }
  assert(playerDetails("Asha", "9876543210").error);
});
for (const ext of ["doc", "docx", "csv", "xlsx"])
  test("Import " + ext, async () => {
    const bytes = readFileSync(
      ext === "csv" ? "public/example.csv" : "tests/fixtures/quiz." + ext,
    );
    const questions = await parse("file." + ext, new Uint8Array(bytes));
    assert.equal(questions.length, 3);
    assert.deepEqual(
      questions.map((q) => q.key),
      [1, 2, 0],
    );
    assert.equal(questions[1].options[2], "366");
    assert(questions.every((q) => q.seconds === 30));
    assert(valid({ title: "Practice quiz", questions }));
  });
test("Reject missing keys, duplicates, missing questions and invalid timers", () => {
  const [q] = word("Question 1. Is this a question?\nA) Yes\nB) No");
  assert(issue(q));
  q.key = 0;
  assert.equal(issue(q), "");
  assert(issue({ ...q, options: ["Yes", "yes"] }));
  assert(issue({ ...q, seconds: 0 }));
  assert(!valid({ title: "Quiz", questions: [] }));
  assert.throws(() => table([["Wrong"]]));
});
test("Scores and room expiry", () => {
  assert.equal(points(20000, 20), 100);
  assert.equal(points(10000, 20), 50);
  assert.equal(points(1, 20), 0);
  assert.equal(lifetime, 172800000);
});
test("Speed bonus uses the quiz range and the fraction of time remaining", () => {
  const settings = { minPoints: 100, maxPoints: 500 };
  assert.equal(points(31000, 30, settings), 500);
  assert.equal(points(22500, 30, settings), 400);
  assert.equal(points(15000, 30, settings), 300);
  assert.equal(points(15000, 60, settings), 200);
  assert.equal(points(1, 30, settings), 100);
  assert.equal(points(1, 30, { minPoints: 0, maxPoints: 1 }), 0);
  for (const ms of [1, 5000, 10000]) {
    assert.equal(points(ms, 10, { minPoints: 25, maxPoints: 25 }), 25);
  }
});
test("Quiz validation checks point ranges before opening a room", () => {
  const questions = word("Question 1. Ready?\nA) Yes\nB) No\nAnswer: A");
  const quiz = { title: "Scores", questions };
  assert(valid({ ...quiz, settings: { minPoints: 0, maxPoints: 50 } }));
  assert(valid({ ...quiz, settings: { minPoints: 10, maxPoints: 10 } }));
  for (const [minPoints, maxPoints] of [
    [-1, 10],
    [20, 10],
    [1.2, 10],
    [0, 0],
    [10, 15.5],
    [0, Number.MAX_SAFE_INTEGER],
  ]) {
    assert(!valid({ ...quiz, settings: { minPoints, maxPoints } }));
  }
});
test("Unicode CSV and two-option numeric answers", async () => {
  const [q] = await parse(
    "quiz.csv",
    new TextEncoder().encode("Question,A,B,Correct\nCafé कितने?,2,3,2"),
  );
  assert.equal(q.text, "Café कितने?");
  assert.deepEqual(q.options, ["2", "3"]);
  assert.equal(q.key, 0);
});
const slidesHeader = [
  "",
  "Question - Max 300 characters",
  ...Array.from(
    { length: 8 },
    (_, i) => `Answer ${i + 1} - Max 150 characters`,
  ),
  "Time limit (sec) - 5, 10, 20, 30, 60, 90, 120, or 240 secs",
  "Correct answer(s) - Choose at least one, answers separated by a comma",
  "Faster answers get more points - Choose at least one",
];
test("AhaSlides Excel skips instructions and unused slots and preserves answer numbers", async () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    [],
    [],
    ...Array.from({ length: 4 }, () => ["", "", "Instructions"]),
    [],
    ["", ...slidesHeader],
    ["", 1, "One plus two?", 2, 3, "", "", "", "", "", "", 30, 2, "Yes"],
    ...Array.from({ length: 98 }, (_, i) => ["", i + 2]),
    [
      "",
      100,
      "Pick blue",
      "Red",
      "Green",
      "Pink",
      "",
      "",
      "",
      "",
      "Blue",
      60,
      8,
      "Yes",
    ],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Quiz");
  const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" });
  const questions = await parse("slides.xlsx", new Uint8Array(bytes));
  assert.deepEqual(questions, [
    {
      text: "One plus two?",
      options: ["2", "3"],
      key: 1,
      seconds: 30,
      note: "",
    },
    {
      text: "Pick blue",
      options: ["Red", "Green", "Pink", "Blue"],
      key: 3,
      seconds: 60,
      note: "",
    },
  ]);
});
test("AhaSlides enforces quiz limits without dropping choices or guessing keys", () => {
  const row = ["1", "Which?", "Yes", "No", "", "", "", "", "", "", "30", "1"];
  assert.throws(
    () => table([slidesHeader, ...Array(61).fill(row)]),
    /60 questions/,
  );
  assert.throws(
    () => table([slidesHeader, row.with(11, "1,2")]),
    /multiple correct/,
  );
  assert.throws(
    () => table([slidesHeader, [...row.slice(0, 4), "A", "B", "C"]]),
    /four answers/,
  );
  const [q] = table([slidesHeader, row.with(11, "3")]);
  assert.equal(q.key, -1);
  assert(issue(q));
});
test("Legacy quiz settings remain readable", () => {
  const questions = word("Ready?\nA) Yes\nB) No\nAnswer: A");
  const oldQuiz = {
    title: "Quiz",
    questions,
    settings: { showRankings: true, minPoints: 100 },
  };
  assert(valid(oldQuiz));
  assert(
    !valid({ ...oldQuiz, settings: [] as unknown as typeof oldQuiz.settings }),
  );
});
test("A trial accepts every answer but still requires valid options", () => {
  const [trial] = table([
    ["Question", "A", "B", "Correct"],
    ["Pick one", "Apple", "Pear", "*"],
  ]);
  assert.equal(trial.key, "all");
  assert.equal(issue(trial), "");
  assert(issue({ ...trial, options: ["Apple", ""] }));
  assert(issue({ ...trial, key: -1 }));
  assert(issue({ ...trial, key: 2 }));
});
