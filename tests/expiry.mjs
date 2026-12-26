import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { setTimeout as wait } from "node:timers/promises";

// Accelerate only the isolated in-memory test bundle. Never change the source or deployed clock.
const { outputFiles } = await build({
  bundle: true,
  platform: "browser",
  format: "esm",
  external: ["cloudflare:workers"],
  write: false,
  entryPoints: ["worker/index.ts"],
  plugins: [
    {
      name: "short-room",
      setup(b) {
        b.onLoad({ filter: /shared\.ts$/ }, ({ path }) => ({
          loader: "ts",
          contents: readFileSync(path, "utf8").replace(
            /export const lifetime\s*=\s*[^\n;]+/,
            "export const lifetime=1500",
          ),
        }));
      },
    },
  ],
});
const mf = new Miniflare(
  convertV4MiniflareOptions({
    workers: [
      {
        name: "goquiz",
        modules: true,
        script: outputFiles[0].text,
        compatibilityDate: "2026-06-01",
        durableObjects: { ROOMS: { className: "QuizRoom", useSQLite: true } },
      },
    ],
    cf: false,
  }),
);
try {
  const base = "http://localhost/api/rooms";
  const req = await mf.dispatchFetch(base, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Expiry check",
      questions: [
        { text: "Test", options: ["Yes", "No"], key: 0, seconds: 20, note: "" },
      ],
    }),
  });
  const { code, expires } = await req.json();
  assert(code && expires - Date.now() <= 1500);
  const url = base + "/" + code;
  assert.equal((await mf.dispatchFetch(url)).status, 200);
  await wait(2300);
  assert.equal((await mf.dispatchFetch(url)).status, 404);
  const rooms = await mf.getDurableObjectNamespace("ROOMS");
  const stub = rooms.get(rooms.idFromName(code));
  // Creation on the same key succeeds only after the old room is actually gone.
  const replacement = await stub.create({ title: "Fresh", questions: [] });
  assert(replacement?.token);
  console.log("Expired room denied access and its ID was released.");
} finally {
  await mf.dispose();
}
