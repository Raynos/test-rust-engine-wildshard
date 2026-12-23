// One thread that compares pictures for the pop finder.
import { parentPort } from "node:worker_threads";
import { jumpAt } from "./hidden.ts";
import { PATCH, residual, type Hints, type Ready } from "./pops.ts";

let hints: Hints | undefined;
type Job = { id: number } & ({ a: Ready; b: Ready } | { frames: Ready[]; j: number; patches: number[]; at?: (Float32Array | undefined)[] });
parentPort!.on("message", (job: Job) => {
  if ("frames" in job) return parentPort!.postMessage({ id: job.id, result: jumpAt(job.frames, job.j, job.patches, job.at) });
  const n = Math.floor(job.b.width / PATCH) * Math.floor(job.b.height / PATCH);
  if (hints?.w.length !== n) hints = { w: new Float32Array(n), level: new Uint8Array(n) };
  parentPort!.postMessage({ id: job.id, result: residual(job.a, job.b, undefined, hints) });
});
