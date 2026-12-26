import { parse } from "./import";
self.onmessage = async (e: MessageEvent<File>) => {
  try {
    self.postMessage({
      items: await parse(
        e.data.name,
        new Uint8Array(await e.data.arrayBuffer()),
      ),
    });
  } catch (err) {
    self.postMessage({
      error: err instanceof Error ? err.message : "Could not read the file.",
    });
  }
};
