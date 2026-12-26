import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, word, table } from "../src/import";
import { issue, points, lifetime, valid } from "../src/shared";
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
  assert.equal(points(20000, 20), 1000);
  assert.equal(points(10000, 20), 950);
  assert.equal(points(1, 20), 900);
  assert.equal(lifetime, 172800000);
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
test("Settings validation", () => {
  const [q] = word("Question 1. Is this valid?\nA) Yes\nB) No\nAnswer: A");
  assert(valid({ title: "Quiz", questions: [q] }));
  assert(
    valid({ title: "Quiz", questions: [q], settings: { showRankings: false } }),
  );
  assert(
    valid({ title: "Quiz", questions: [q], settings: { showRankings: true } }),
  );
  assert(
    !valid({
      title: "Quiz",
      questions: [q],
      settings: { showRankings: "yes" as unknown as boolean },
    }),
  );
});
