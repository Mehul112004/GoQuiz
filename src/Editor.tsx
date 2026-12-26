import { useState, useEffect, useRef } from "react";
import {
  Upload,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Download,
  Play,
  ArrowRight,
  Copy,
  X,
  CheckCircle2,
  ChevronDown,
} from "lucide-react";
import {
  blank,
  defaultPoints,
  issue,
  letters,
  maxQuestions,
  points,
  scoringIssue,
  type Question,
  type Quiz,
} from "./shared";
import { load, store, request, openRoom, download } from "./utils";
const fresh = (): Quiz => ({
  title: "",
  questions: [blank()],
  settings: { ...defaultPoints },
});
const key = "goquiz:draft";
function timed(questions: Question[], seconds: number) {
  return questions.map((q) => ({ ...q, seconds }));
}
function loadDraft() {
  const quiz = load<Quiz>(key) || fresh();
  // Older drafts could have a different timer on every question.
  const seconds = quiz.questions[0].seconds;
  return { ...quiz, questions: timed(quiz.questions, seconds) };
}
function readFile(file: File): Promise<Question[]> {
  if (file.size > 5 * 1024 * 1024) throw Error("Choose a file under 5 MB.");
  const thread = new Worker(new URL("./import.worker.ts", import.meta.url), {
    type: "module",
  });
  let timer: number;
  return new Promise<Question[]>((resolve, reject) => {
    timer = window.setTimeout(
      () =>
        reject(Error("This file took too long to read. Try a smaller file.")),
      15000,
    );
    thread.onmessage = (e) =>
      e.data.error ? reject(Error(e.data.error)) : resolve(e.data.items);
    thread.onerror = () =>
      reject(Error("Could not open the file. Try the CSV template."));
    thread.postMessage(file);
  }).finally(() => {
    clearTimeout(timer);
    thread.terminate();
  });
}
export default function Editor() {
  const [initial] = useState(loadDraft);
  const [quiz, set] = useState(initial);
  const [editing, edit] = useState(0),
    [error, fail] = useState(""),
    [msg, say] = useState("");
  const [busy, work] = useState(false),
    [saved, save] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const { questions: qs, title } = quiz;
  const seconds = qs[0].seconds;
  const { minPoints, maxPoints } = { ...defaultPoints, ...quiz.settings };
  const invalidTimer =
    !Number.isInteger(seconds) || seconds < 5 || seconds > 300;
  const settingsError = invalidTimer
    ? "Set a whole number of seconds from 5 to 300."
    : scoringIssue(quiz.settings);
  function changePoints(field: "minPoints" | "maxPoints", value: string) {
    set({
      ...quiz,
      settings: {
        ...quiz.settings,
        [field]: value === "" ? -1 : Number(value),
      },
    });
  }
  const bad = qs.filter(issue).length;
  useEffect(() => {
    if (quiz === initial) return;
    save(store(key, quiz));
  }, [quiz, initial]);
  const empty = qs.length === 1 && !qs[0].text && !qs[0].options.some(Boolean);
  function change(part: Partial<Question>) {
    set({
      ...quiz,
      questions: qs.map((q, i) => (i === editing ? { ...q, ...part } : q)),
    });
  }
  function focus(i: number) {
    edit(i);
    requestAnimationFrame(() => {
      const el = document.getElementById("edit" + i);
      el?.scrollIntoView({ block: "start" });
      el?.focus({ preventScroll: true });
    });
  }
  function deleteQuestion(i: number) {
    if (!confirm("Delete this question?")) return;
    set({
      ...quiz,
      questions:
        qs.length === 1 ? [blank(seconds)] : qs.filter((_, j) => j !== i),
    });
    if (editing === i || qs.length === 1) edit(Math.max(0, i - 1));
    else if (editing > i) edit(editing - 1);
  }
  function insert(q: Question) {
    const items = [...qs];
    items.splice(editing + 1, 0, q);
    set({ ...quiz, questions: items });
    focus(editing + 1);
  }
  function move(i: number, j: number) {
    const items = [...qs];
    [items[i], items[j]] = [items[j], items[i]];
    set({ ...quiz, questions: items });
    focus(j);
  }
  async function addFile(f: File) {
    work(true);
    fail("");
    say("Reading the file…");
    try {
      const items = timed(await readFile(f), seconds);
      const before = empty ? [] : qs;
      if (before.length + items.length > maxQuestions)
        throw Error("This quiz would exceed 60 questions. Try a smaller file.");
      set({
        ...quiz,
        title: title || f.name.replace(/\.[^.]+$/, "").slice(0, 100),
        questions: before.concat(items),
      });
      say(
        "Imported " +
          items.length +
          " questions. Review each answer before starting.",
      );
      const i = items.findIndex(issue);
      edit(i === -1 ? -1 : before.length + i);
    } catch (e) {
      say("");
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  async function start() {
    fail("");
    say("");
    if (!title.trim()) {
      fail("Enter a quiz title first.");
      document.getElementById("title")?.focus();
      return;
    }
    if (settingsError) {
      document
        .getElementById(
          invalidTimer
            ? "seconds"
            : minPoints < 0 || !Number.isSafeInteger(minPoints)
              ? "minPoints"
              : "maxPoints",
        )
        ?.focus();
      return;
    }
    if (bad) {
      focus(qs.findIndex(issue));
      fail("Please finish the highlighted questions.");
      return;
    }
    work(true);
    try {
      const data = await request("", quiz);
      openRoom({ ...data, host: true, title });
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  function exportFile() {
    download(title || "GoQuiz", [
      ["Question", "A", "B", "C", "D", "Correct", "Seconds", "Explanation"],
      ...qs.map((q) => [
        q.text,
        ...Array.from(letters, (_, i) => q.options[i] || ""),
        q.key === "all" ? "*" : letters[q.key] || "",
        q.seconds,
        q.note,
      ]),
    ]);
  }
  return (
    <main className="page editor">
      <div className="row spread">
        <h1>Host a quiz</h1>
        <button
          className="plain"
          onClick={() => {
            if (confirm("Clear the current draft and start a new quiz?")) {
              set(fresh());
              edit(0);
              fail("");
              say("");
            }
          }}
        >
          New quiz
        </button>
      </div>
      <p>
        {saved
          ? "Draft saved on this device for 48 hours."
          : "Storage unavailable. Download a copy to keep your quiz."}
      </p>
      <fieldset disabled={busy}>
        <div className="card column">
          <label htmlFor="title">Quiz title</label>
          <input
            id="title"
            value={title}
            maxLength={100}
            onChange={(e) => set({ ...quiz, title: e.target.value })}
            placeholder="Friday trivia"
          />
          <fieldset className="quizRules" aria-describedby="rules-hint">
            <legend>For every question</legend>
            <div className="ruleFields">
              <label>
                Seconds per question
                <input
                  id="seconds"
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={300}
                  value={seconds || ""}
                  onChange={(e) =>
                    set({
                      ...quiz,
                      questions: timed(qs, Number(e.target.value)),
                    })
                  }
                />
              </label>
              {(["minPoints", "maxPoints"] as const).map((field) => {
                const isMin = field === "minPoints";
                const value = isMin ? minPoints : maxPoints;
                return (
                  <label key={field}>
                    {isMin ? "Minimum points" : "Maximum points"}
                    <input
                      id={field}
                      type="number"
                      inputMode="numeric"
                      min={isMin ? 0 : 1}
                      value={value === -1 ? "" : value}
                      onChange={(e) => changePoints(field, e.target.value)}
                    />
                  </label>
                );
              })}
            </div>
            {settingsError ? (
              <p id="rules-hint" className="error" role="alert">
                {settingsError}
              </p>
            ) : (
              <p id="rules-hint" className="hint">
                These settings also apply to imported questions.{" "}
                {minPoints === maxPoints
                  ? `Each correct answer earns ${maxPoints} points, regardless of speed.`
                  : `Faster correct answers earn more. Halfway through the timer, a correct answer earns ${points(seconds * 500, seconds, quiz.settings)} points.`}
              </p>
            )}
          </fieldset>
          <div className="row">
            <button onClick={() => file.current?.click()}>
              <Upload />
              Import questions
            </button>
            <button
              className="plain"
              onClick={async () => {
                try {
                  const r = await fetch("/example.csv");
                  if (!r.ok) throw Error();
                  await addFile(
                    new File([await r.blob()], "Practice quiz.csv"),
                  );
                } catch {
                  fail("Could not load the practice quiz.");
                }
              }}
            >
              <Play />
              Add practice quiz
            </button>
            <input
              ref={file}
              hidden
              type="file"
              accept=".doc,.docx,.xlsx,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) addFile(f);
                e.target.value = "";
              }}
            />
          </div>
          <details>
            <summary>Word, CSV and Excel file formats</summary>
            <p>
              Import up to 60 questions from a DOC, DOCX, CSV or XLSX file under
              5 MB. New questions go after your existing ones. Files are read on
              this device.
            </p>
            <a href="/example.csv" download>
              Download a spreadsheet template
            </a>
            <p>
              For a trial question, enter * in the template’s Correct column.
            </p>
            <p>
              You can also upload the AhaSlides Excel template. Use two to four
              choices and enter the number of the correct answer. You can leave
              unused rows in place.
            </p>
            <p>In Word use a separate line for each option. For example</p>
            <pre>
              1. Which planet is known as the Red Planet?{"\n"}A) Venus{"\n"}B)
              Mars{"\n"}C) Earth{"\n"}Answer: B
            </pre>
          </details>
          {msg && <p role="status">{msg}</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="row spread section">
          <h2>
            {qs.length} question{qs.length === 1 ? "" : "s"}
          </h2>
          <button
            disabled={qs.length >= maxQuestions}
            onClick={() => {
              const trial: Question = {
                ...blank(seconds),
                text: "Which fruit would you pick?",
                options: ["Apple", "Banana", "Mango", "Orange"],
                key: "all",
              };
              set({ ...quiz, questions: empty ? [trial] : [trial, ...qs] });
              focus(0);
            }}
          >
            <Plus /> Add trial question
          </button>
          {bad > 0 && !empty && <strong>{bad} to finish</strong>}
          {qs.length > 5 && !bad && (
            <button className="primary" onClick={start}>
              Open lobby <ArrowRight />
            </button>
          )}
        </div>
        {qs.map((q, i) => {
          const problem = issue(q);
          return (
            <article className="card edit" key={i}>
              <div className="questionHeader">
                <button
                  className="summary"
                  id={"edit" + i}
                  aria-expanded={editing === i}
                  onClick={() => edit(i === editing ? -1 : i)}
                >
                  <span>
                    {i + 1}. {q.key === "all" && "Trial · "}
                    {editing === i ? "Edit question" : q.text || "New question"}
                  </span>
                  {problem ? (
                    <span className="flag">Incomplete</span>
                  ) : (
                    <CheckCircle2 aria-label="Ready" />
                  )}
                  <ChevronDown />
                </button>
                {editing !== i && (
                  <button
                    type="button"
                    className="icon danger"
                    aria-label={`Delete question ${i + 1}`}
                    title="Delete question"
                    onClick={() => deleteQuestion(i)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
              {editing === i && (
                <div className="column">
                  <label>
                    Question
                    <textarea
                      value={q.text}
                      rows={2}
                      placeholder="Type your question"
                      onChange={(e) => change({ text: e.target.value })}
                    />
                  </label>
                  <fieldset className="column">
                    <legend>Answers</legend>
                    <label className="radio">
                      <input
                        type="checkbox"
                        checked={q.key === "all"}
                        onChange={(e) =>
                          change({ key: e.target.checked ? "all" : -1 })
                        }
                      />
                      Trial question
                    </label>
                    <p className="hint">
                      {q.key === "all"
                        ? "Every answer is correct. This question is for practice and won’t count toward results."
                        : "Select the circle next to the correct answer."}
                    </p>
                    {q.options.map((o, j) => (
                      <div className="optionEdit" key={j}>
                        {q.key === "all" ? (
                          <span className="radio">
                            <CheckCircle2 aria-label="Correct" /> {letters[j]}
                          </span>
                        ) : (
                          <label className="radio">
                            <input
                              type="radio"
                              name="answer"
                              aria-label={"Mark " + letters[j] + " correct"}
                              checked={q.key === j}
                              onChange={() => change({ key: j })}
                            />
                            {letters[j]}
                          </label>
                        )}
                        <input
                          aria-label={"Answer " + letters[j]}
                          placeholder={"Answer " + letters[j]}
                          value={o}
                          onChange={(e) =>
                            change({
                              options: q.options.map((v, n) =>
                                n === j ? e.target.value : v,
                              ),
                            })
                          }
                        />
                        {q.options.length > 2 && (
                          <button
                            className="icon"
                            aria-label={"Remove answer " + letters[j]}
                            onClick={() =>
                              change({
                                key:
                                  q.key === "all"
                                    ? "all"
                                    : q.key === j
                                      ? -1
                                      : q.key > j
                                        ? q.key - 1
                                        : q.key,
                                options: q.options.filter((_, n) => n !== j),
                              })
                            }
                          >
                            <X />
                          </button>
                        )}
                      </div>
                    ))}
                    {q.options.length < 4 && (
                      <button
                        className="plain"
                        onClick={() => change({ options: [...q.options, ""] })}
                      >
                        <Plus />
                        Add answer
                      </button>
                    )}
                  </fieldset>
                  <label>
                    Explanation (optional)
                    <input
                      value={q.note}
                      onChange={(e) => change({ note: e.target.value })}
                    />
                  </label>
                  {problem && !empty && <p className="error">{problem}</p>}
                  <div className="row">
                    <button
                      disabled={i === 0}
                      aria-label="Move question up"
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      disabled={i === qs.length - 1}
                      aria-label="Move question down"
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown />
                    </button>
                    <button
                      disabled={qs.length >= maxQuestions}
                      onClick={() => insert(structuredClone(q))}
                    >
                      <Copy />
                      Duplicate
                    </button>
                    <button
                      className="plain danger"
                      onClick={() => deleteQuestion(i)}
                    >
                      <Trash2 />
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
        <div className="row section">
          <button
            disabled={qs.length >= maxQuestions}
            onClick={() => {
              set({ ...quiz, questions: [...qs, blank(seconds)] });
              focus(qs.length);
            }}
          >
            <Plus />
            Add question
          </button>
          <button className="plain" onClick={exportFile}>
            <Download />
            Save CSV
          </button>
        </div>
        <button className="primary wide" onClick={start}>
          Open lobby <ArrowRight />
        </button>
        {error && <p className="error">{error}</p>}
        <p className="hint">
          Players can join in the lobby. You decide when to start.
        </p>
      </fieldset>
    </main>
  );
}
