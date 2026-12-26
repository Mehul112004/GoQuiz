import { lifetime } from "./shared";
export const api = "/api/rooms";
export async function request(path: string, body?: object) {
  const r = await fetch(
    api + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await r.json().catch(() => null);
  if (!r.ok || !data)
    throw Error(
      data?.error ||
        "Could not reach the quiz. Check your connection and try again.",
    );
  return data;
}
export type Ticket = {
  token: string;
  expires: number;
  code: string;
  host: boolean;
  title: string;
};
export function load<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const { data, expires } = JSON.parse(raw);
    if (expires > Date.now()) return data;
    localStorage.removeItem(key);
  } catch {}
}
export function cleanExpired() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("goquiz:")) load(key);
    for (const key of Object.keys(sessionStorage)) {
      if (
        /^(host|play)\/[0-9]{6}$/.test(key) &&
        !load(sessionStorage.getItem(key) || "")
      )
        sessionStorage.removeItem(key);
    }
  } catch {}
}
export function store(
  key: string,
  data: unknown,
  expires = Date.now() + lifetime,
) {
  try {
    localStorage.setItem(key, JSON.stringify({ data, expires }));
    return true;
  } catch {
    return false;
  }
}
export function recent() {
  const keys: string[] = [];
  try {
    keys.push(
      ...Object.keys(localStorage).filter((k) =>
        k.startsWith("goquiz:ticket:"),
      ),
    );
  } catch {}
  return keys
    .map((k) => load<Ticket>(k))
    .filter((t): t is Ticket => !!t)
    .sort((a, b) => b.expires - a.expires);
}
export function openRoom(t: Ticket) {
  const key = "goquiz:ticket:" + t.token;
  store(key, t, t.expires);
  // Only the public code and role appear in a URL. Separate tabs can play different roles.
  const page = (t.host ? "host/" : "play/") + t.code;
  try {
    sessionStorage.setItem(page, key);
  } catch {}
  active.ticket = t;
  go(page);
}
export const active: { ticket?: Ticket } = {};
export function getTicket(page: string) {
  const [role, code] = page.split("/");
  const matches = (t?: Ticket) =>
    t &&
    t.code === code &&
    t.host === (role === "host") &&
    t.expires > Date.now();
  if (matches(active.ticket)) return active.ticket;
  try {
    const t = load<Ticket>(sessionStorage.getItem(page) || "");
    if (matches(t)) return t;
  } catch {}
  return recent().find(matches);
}
export function go(path = "") {
  location.hash = "/" + path;
}
export function download(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((c) => {
          const text = String(c);
          return (
            '"' +
            (/^\s*[=+@-]/.test(text) ? "'" : "") +
            text.replace(/"/g, '""') +
            '"'
          );
        })
        .join(","),
    )
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = filename + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
