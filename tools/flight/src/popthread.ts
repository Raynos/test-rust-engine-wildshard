// One thread that compares pairs of pictures for the pop finder.
import { parentPort } from "node:worker_threads";
import { PATCH, residual, type Hints, type Ready } from "./pops.ts";

let hints: Hints | undefined;
parentPort!.on("message", ({ id, a, b }: { id: number; a: Ready; b: Ready }) => {
  const n = Math.floor(b.width / PATCH) * Math.floor(b.height / PATCH);
  if (hints?.w.length !== n) hints = { w: new Float32Array(n), level: new Uint8Array(n) };
  parentPort!.postMessage({ id, row: residual(a, b, undefined, hints) });
});
