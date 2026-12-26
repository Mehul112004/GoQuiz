import { blank, letters, maxQuestions, type Question } from "./shared";
import * as CFB from "cfb";
import * as XLSX from "@e965/xlsx";
import mammoth from "mammoth";

function check(items: Question[]) {
  if (!items.length) throw Error("No questions found. Try the sample format.");
  if (items.length > maxQuestions)
    throw Error(
      "Split your quiz into files of up to " + maxQuestions + " questions.",
    );
  return items;
}
function answer(q: Question, s: string) {
  const key = s.trim().replace(/[.)]$/, "").toUpperCase();
  if (/^[A-D]$/.test(key)) return letters.indexOf(key);
  if (/^[1-4]$/.test(key) && !q.options.includes(key)) return +key - 1;
  return key ? q.options.findIndex((o) => o.toUpperCase() === key) : -1;
}
// AhaSlides includes instructions, a header and 100 numbered question slots.
// Bound the sheet read separately from the number of populated questions.
const maxSheetRows = 120;

function ahaSlides(rows: string[][]) {
  const headers = rows.slice(0, 10).map((row) =>
    row.map((cell) =>
      cell
        .split(/\s+[-–—]\s+/)[0]
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ""),
    ),
  );
  const start = headers.findIndex((row) =>
    ["question", "answer1", "answer2", "correctanswers"].every((name) =>
      row.includes(name),
    ),
  );
  if (start < 0) return;
  const header = headers[start];
  const text = header.indexOf("question");
  const key = header.indexOf("correctanswers");
  const seconds = header.indexOf("timelimitsec");
  const columns = Array.from({ length: 8 }, (_, i) =>
    header.indexOf("answer" + (i + 1)),
  );
  const items: Question[] = [];
  for (const row of rows.slice(start + 1)) {
    const filled = columns
      .map((col, i) => ({ number: String(i + 1), value: row[col] }))
      .filter((option) => option.value);
    if (!row[text] && !filled.length && !row[key]) continue;
    const label = "Question " + (items.length + 1);
    if (filled.length > letters.length)
      throw Error(label + " has too many choices. Keep up to four answers.");
    if (row[key]?.includes(","))
      throw Error(label + " has multiple correct answers. Choose just one.");

    // The key is the original Answer column number, even for numeric choices.
    const q = blank();
    q.text = row[text] || "";
    q.options = filled.map((option) => option.value);
    while (q.options.length < 2) q.options.push("");
    q.key = filled.findIndex((option) => option.number === row[key]);
    if (row[seconds]) q.seconds = Number(row[seconds]);
    items.push(q);
  }
  return check(items);
}
export function table(rows: string[][]) {
  const slides = ahaSlides(rows);
  if (slides) return slides;
  const titles =
    rows.shift()?.map((x) => x.toLowerCase().replace(/[^a-z0-9]/g, "")) || [];
  const find = (...keys: string[]) => titles.findIndex((t) => keys.includes(t));
  const text = find("question", "text", "prompt", "questiontext");
  const options = Array.from(letters, (c, i) =>
    find(
      c.toLowerCase(),
      "option" + c.toLowerCase(),
      "answer" + c.toLowerCase(),
      "option" + (i + 1),
      "answer" + (i + 1),
    ),
  );
  const key = find(
    "correct",
    "correctoption",
    "answer",
    "key",
    "correctanswer",
    "answerkey",
  );
  const seconds = find("seconds", "time", "timer", "timelimit", "timeseconds"),
    note = find("note", "explanation");
  if (text < 0 || options[0] < 0 || options[1] < 0)
    throw Error(
      "Use the spreadsheet headings Question, A, B, C, D, Correct and Seconds.",
    );
  return check(
    rows
      .filter((row) => row.some(Boolean))
      .map((row) => {
        const q = {
          ...blank(),
          text: row[text] || "",
          note: row[note] || "",
          options: options.map((i) => row[i] || ""),
          seconds: row[seconds] ? Number(row[seconds]) : 20,
        };
        while (q.options.length > 2 && !q.options.at(-1)) q.options.pop();
        q.key = row[key]?.trim() === "*" ? "all" : answer(q, row[key] || "");
        return q;
      }),
  );
}
export function word(text: string) {
  const lines = text
    .split(/[\r\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (lines[0]?.includes("\t"))
    return table(lines.map((line) => line.split("\t").map((x) => x.trim())));
  const items: Question[] = [];
  let q: Question | undefined;
  let problem = false;
  for (const line of lines) {
    const opt = line.match(/^([A-D])[).:\-]\s*(.+)/i),
      correct = line.match(
        /^(?:correct(?: answer)?|answer|key)\s*[:\-]\s*(.+)/i,
      );
    const exp = line.match(/^(?:note|explanation)\s*:\s*(.+)/i),
      time = line.match(/^(?:seconds|time)\s*:\s*(.+)/i);
    if (q && opt) {
      const i = letters.indexOf(opt[1].toUpperCase());
      if (q.options[i]) problem = true;
      q.options[i] = opt[2].trim();
    } else if (q && correct) {
      if (q.key !== -1) problem = true;
      q.key = answer(q, correct[1]);
    } else if (q && exp) q.note = exp[1];
    else if (q && time) q.seconds = parseInt(time[1]);
    else {
      q = {
        ...blank(),
        text: line.replace(/^(?:Q(?:uestion)?\s*)?\d+[).:\-]\s*/i, ""),
      };
      items.push(q);
    }
  }
  if (problem)
    throw Error(
      "Repeated answer or option found. Check your document for duplicate lines.",
    );
  for (const item of items)
    while (item.options.length > 2 && !item.options.at(-1)) item.options.pop();
  return check(items);
}
// Word 97–2003 main story, from the binary file's CLX piece table.
export function legacy(bytes: Uint8Array) {
  const file = CFB.read(bytes, { type: "array" });
  function stream(name: string) {
    const data = CFB.find(file, name)?.content;
    if (!data) throw Error("Use a Word 97–2003 or DOCX document.");
    return Uint8Array.from(data);
  }
  const doc = stream("WordDocument"),
    fib = new DataView(doc.buffer);
  const flags = fib.getUint16(10, true);
  if (flags & 256 || fib.getUint16(2, true) < 193)
    throw Error("Save this document as an unprotected DOCX file.");
  const t = stream(flags & 512 ? "1Table" : "0Table"),
    view = new DataView(t.buffer);
  let pos = fib.getUint32(418, true);
  while (t[pos] === 1) pos += 3 + view.getUint16(pos + 1, true);
  if (t[pos] !== 2) throw Error("Could not read this DOC. Try saving as DOCX.");
  const pieces = (view.getUint32(pos + 1, true) - 4) / 12;
  if (!Number.isInteger(pieces) || pieces > 50000)
    throw Error("Check this Word document.");
  pos += 5;
  let text = "";
  const end = fib.getUint32(76, true);
  for (let i = 0; i < pieces; i++) {
    const start = view.getUint32(pos + 4 * i, true);
    if (start >= end) break;
    const chars = Math.min(end, view.getUint32(pos + 4 * i + 4, true)) - start;
    const offset = view.getUint32(pos + (pieces + 1) * 4 + i * 8 + 2, true);
    const compressed = !!(offset & 0x40000000);
    const at = (offset & 0x3fffffff) / (compressed ? 2 : 1);
    text += new TextDecoder(compressed ? "windows-1252" : "utf-16le").decode(
      doc.subarray(at, at + chars * (compressed ? 1 : 2)),
    );
    if (text.length > 500000) throw Error("This file contains too much text.");
  }
  return text
    .replace(/\x07\x07/g, "\n")
    .replace(/\x07/g, "\t")
    .replace(/\x0b/g, "\n");
}
export async function parse(name: string, bytes: Uint8Array) {
  if (/\.doc$/i.test(name)) return word(legacy(bytes));
  if (/\.docx$/i.test(name)) {
    const doc = { arrayBuffer: Uint8Array.from(bytes).buffer, buffer: bytes };
    const result = await mammoth.convertToHtml(doc, {
      convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
    });
    // Keep only text. Never insert document HTML into the page.
    return word(
      result.value
        .replace(/<\/p>\s*<\/td>/g, "\t")
        .replace(/<\/(?:tr|p|li)>|<br\s*\/?>/g, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"'),
    );
  }
  if (!/\.(csv|xlsx)$/i.test(name))
    throw Error("Choose a DOC, DOCX, CSV or XLSX file.");
  const csv = /\.csv$/i.test(name);
  const book = XLSX.read(csv ? new TextDecoder().decode(bytes) : bytes, {
    type: csv ? "string" : "array",
    raw: true,
    sheetRows: maxSheetRows + 1,
    sheets: 0,
  });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (
    !sheet ||
    !sheet["!ref"] ||
    XLSX.utils.decode_range(sheet["!ref"]).e.c > 100
  )
    throw Error("Use a small table in the first sheet.");
  if (
    XLSX.utils.decode_range(sheet["!fullref"] || sheet["!ref"]).e.r >=
    maxSheetRows
  )
    throw Error(
      "Use up to 60 questions and remove extra rows below the template.",
    );
  if (Object.values(sheet).some((c) => c?.f))
    throw Error("Replace formulas with plain values before importing.");
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  });
  return table(rows.map((r) => r.map((s) => String(s).trim())));
}
